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

export interface Game {
  catalog: Catalog | null;
  state: GameState | null;
  display: DisplayValues;
  notice: string | null;
  busy: boolean;
  writeCode(): void;
  hire(tierId: string): void;
  layOff(tierId: string): void;
  buyUpgrade(upgradeId: string): void;
  expand(stage: number): void;
}

interface Received {
  state: GameState;
  at: number; // performance.now() when it arrived
}

export function useGame(api: GameApi): Game {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [received, setReceived] = useState<Received | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => performance.now());
  // Clicks the server hasn't confirmed yet (unsent or in flight) still count on screen.
  const [unconfirmed, setUnconfirmed] = useState(0);
  const unsentRef = useRef(0);

  const accept = useCallback((state: GameState) => {
    setReceived({ state, at: performance.now() });
  }, []);

  const report = useCallback((e: unknown) => {
    setNotice(e instanceof ApiError ? e.message : "Something broke. Trying again soon.");
  }, []);

  const flush = useCallback(async () => {
    const n = unsentRef.current;
    if (n === 0) return;
    unsentRef.current = 0;
    try {
      accept(await api.code(n));
    } catch (e) {
      report(e);
    } finally {
      setUnconfirmed((c) => Math.max(0, c - n));
    }
  }, [api, accept, report]);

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

  // Clock for the animated counters, and the 2 s click flush.
  useEffect(() => {
    const tick = window.setInterval(() => setNow(performance.now()), TICK_MS);
    const flusher = window.setInterval(() => void flush(), FLUSH_MS);
    const onHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onHide);
    return () => {
      window.clearInterval(tick);
      window.clearInterval(flusher);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onHide);
    };
  }, [flush]);

  // When payroll runs out, ask the server for the quiet-quitting rates.
  useEffect(() => {
    const t = received?.state.payroll_runs_out_in;
    if (t == null) return;
    const id = window.setTimeout(() => void api.load().then(accept, report), t * 1000 + 50);
    return () => window.clearTimeout(id);
  }, [received, api, accept, report]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 3_500);
    return () => window.clearTimeout(id);
  }, [notice]);

  const display = useMemo<DisplayValues>(() => {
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
  }, [received, now, unconfirmed]);

  const writeCode = useCallback(() => {
    unsentRef.current += 1;
    setUnconfirmed((c) => c + 1);
    if (unsentRef.current >= 60) void flush();
  }, [flush]);

  const act = useCallback(
    async (call: () => Promise<GameState>) => {
      setBusy(true);
      try {
        await flush(); // spec §8: send clicks before any purchase
        accept(await call());
      } catch (e) {
        report(e);
      } finally {
        setBusy(false);
      }
    },
    [flush, accept, report],
  );

  return {
    catalog,
    state: received?.state ?? null,
    display,
    notice,
    busy,
    writeCode,
    hire: (id) => void act(() => api.hire(id)),
    layOff: (id) => void act(() => api.layOff(id)),
    buyUpgrade: (id) => void act(() => api.buyUpgrade(id)),
    expand: (stage) => void act(() => api.expand(stage)),
  };
}
