import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type GameApi } from "./api";
import type { Catalog, GameState } from "./types";

const FLUSH_MS = 2_000; // spec §8: clicks are grouped and sent every 2 s
const TICK_MS = 100;

export interface DisplayValues {
  loc: number;
  cash: number;
  /** Seconds until payroll bounces, counting down locally. */
  payrollIn: number | null;
}

/**
 * What the counters are computed from: the last state the server sent, when it arrived,
 * and the clicks it hasn't confirmed yet. Changes only on events, never on the clock.
 */
export interface LiveSource {
  received: Received | null;
  unconfirmed: number;
}

export interface Game {
  catalog: Catalog | null;
  state: GameState | null;
  /** Pass to useDisplay() in the components that show live numbers. */
  live: LiveSource;
  notice: string | null;
  busy: boolean;
  writeCode(): void;
  /** Purchases resolve to true when the server accepted them. */
  hire(tierId: string): Promise<boolean>;
  layOff(tierId: string): Promise<boolean>;
  buyUpgrade(upgradeId: string): Promise<boolean>;
  expand(stage: number): Promise<boolean>;
  /** Forget clicks not sent yet, before starting over. */
  discardClicks(): void;
}

interface Received {
  state: GameState;
  at: number; // performance.now() when it arrived
}

/** The counters at time `now`: settled locally between server updates. */
export function displayAt(live: LiveSource, now: number): DisplayValues {
  const { received, unconfirmed } = live;
  if (!received) return { loc: 0, cash: 0, payrollIn: null };
  const s = received.state;
  const elapsed = Math.max(0, (now - received.at) / 1000);
  const clickLoc = unconfirmed * s.loc_per_click;
  const runsOut = s.payroll_runs_out_in;
  const cash = runsOut !== null && elapsed >= runsOut ? 0 : s.cash + s.cash_per_second * elapsed;
  return {
    loc: s.loc + s.loc_per_second * elapsed + clickLoc,
    cash: Math.max(0, cash) + clickLoc * s.billing_rate,
    payrollIn: runsOut === null ? null : Math.max(0, runsOut - elapsed),
  };
}

/**
 * Live counters for one component. Only the components that call this re-render on the
 * 100 ms clock; the rest of the app (and the scene) re-render only when the state changes.
 */
export function useDisplay(live: LiveSource): DisplayValues {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(performance.now()), TICK_MS);
    return () => window.clearInterval(id);
  }, []);
  return displayAt(live, now);
}

export function useGame(api: GameApi): Game {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [received, setReceived] = useState<Received | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Clicks the server hasn't confirmed yet (unsent or in flight) still count on screen.
  const [unconfirmed, setUnconfirmed] = useState(0);
  const unsentRef = useRef(0);
  // Every request goes through one queue, so responses arrive in the order they were sent
  // and a purchase always waits for the clicks before it (spec §8).
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const lastTimeRef = useRef("");

  const enqueue = useCallback(<T>(call: () => Promise<T>): Promise<T> => {
    const next = queueRef.current.then(call, call);
    queueRef.current = next.catch(() => undefined);
    return next;
  }, []);

  const accept = useCallback((state: GameState) => {
    // Never let an older response overwrite a newer one.
    if (state.server_time < lastTimeRef.current) return;
    lastTimeRef.current = state.server_time;
    setReceived({ state, at: performance.now() });
  }, []);

  const report = useCallback((e: unknown) => {
    setNotice(e instanceof ApiError ? e.message : "Couldn't reach the server. Trying again soon.");
  }, []);

  const flush = useCallback(
    () =>
      enqueue(async () => {
        const n = unsentRef.current;
        if (n === 0) return;
        unsentRef.current = 0;
        try {
          accept(await api.code(n));
          setUnconfirmed((c) => Math.max(0, c - n));
        } catch (e) {
          report(e);
          if (e instanceof ApiError && e.status < 500) {
            // The server refused these clicks; sending them again won't help.
            setUnconfirmed((c) => Math.max(0, c - n));
          } else {
            // Network or server error: keep them for the next flush.
            unsentRef.current += n;
          }
        }
      }),
    [api, accept, enqueue, report],
  );

  // Load once.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [c, s] = await Promise.all([api.getCatalog(), api.load()]);
        if (cancelled) return;
        setCatalog(c);
        accept(s);
      } catch (e) {
        if (!cancelled) report(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, accept, report]);

  // The 2 s click flush.
  useEffect(() => {
    const flusher = window.setInterval(() => void flush(), FLUSH_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(flusher);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [flush]);

  // When payroll runs out, ask the server for the quiet-quitting rates.
  useEffect(() => {
    const t = received?.state.payroll_runs_out_in;
    if (t == null) return;
    const id = window.setTimeout(
      () => void enqueue(() => api.load()).then(accept, report),
      t * 1000 + 50,
    );
    return () => window.clearTimeout(id);
  }, [received, api, accept, enqueue, report]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3_500);
    return () => window.clearTimeout(id);
  }, [notice]);

  const live = useMemo<LiveSource>(() => ({ received, unconfirmed }), [received, unconfirmed]);

  const writeCode = useCallback(() => {
    unsentRef.current += 1;
    setUnconfirmed((c) => c + 1);
    if (unsentRef.current >= 60) void flush();
  }, [flush]);

  const act = useCallback(
    async (call: () => Promise<GameState>): Promise<boolean> => {
      setBusy(true);
      try {
        await flush(); // spec §8: send clicks before any purchase
        accept(await enqueue(call));
        return true;
      } catch (e) {
        report(e);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [flush, accept, enqueue, report],
  );

  // The actions below read the latest state through a ref, so they stay the same functions
  // across renders and memoised children don't re-render on every update.
  const stateRef = useRef<GameState | null>(null);
  useEffect(() => {
    stateRef.current = received?.state ?? null;
  }, [received]);
  const owned = useCallback(
    (tierId: string) => stateRef.current?.staff.find((s) => s.tier_id === tierId)?.quantity ?? 0,
    [],
  );
  const hire = useCallback((id: string) => act(() => api.hire(id, owned(id))), [act, api, owned]);
  const layOff = useCallback(
    (id: string) => act(() => api.layOff(id, owned(id))),
    [act, api, owned],
  );
  const buyUpgrade = useCallback((id: string) => act(() => api.buyUpgrade(id)), [act, api]);
  const expand = useCallback((stage: number) => act(() => api.expand(stage)), [act, api]);
  const discardClicks = useCallback(() => {
    unsentRef.current = 0;
    setUnconfirmed(0);
  }, []);

  return {
    catalog,
    state: received?.state ?? null,
    live,
    notice,
    busy,
    writeCode,
    hire,
    layOff,
    buyUpgrade,
    expand,
    discardClicks,
  };
}
