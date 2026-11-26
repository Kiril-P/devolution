import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type GameApi } from "./api";
import {
  connectionState,
  isUnreachable,
  retryDelay,
  shouldResendClicks,
  type Connection,
} from "./connection";
import type { AwaySummary, Catalog, GameState } from "./types";
import { shouldShowAway } from "./away";

const FLUSH_MS = 2_000; // spec §8: clicks are grouped and sent every 2 s
const TICK_MS = 100;
const CATALOG_RETRY_MS = 30_000;

export interface DisplayValues {
  loc: number;
  cash: number;
  /** Seconds until payroll bounces, counting down locally. */
  payrollIn: number | null;
  /** Contracts mode: LoC written into the active job so far, and seconds left on it. */
  jobProgress: number | null;
  jobDueIn: number | null;
  /** Seconds of Pizza Friday left. */
  pizzaIn: number | null;
  /** Every running job's live progress and seconds left, by job id. */
  jobs: Record<string, { progress: number; dueIn: number }>;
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
  /** Catalog couldn't be reached: the catalog shown is a cache and buying is paused. */
  catalogOffline: boolean;
  /** Whether progression answers (spec §8 cold start). */
  connection: Connection;
  /** Try to reach progression now instead of waiting for the next retry. */
  retry(): void;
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
  acceptContract(offerId: string, pitch?: number): Promise<boolean>;
  walkAway(offerId: string): Promise<boolean>;
  dropContract(jobId?: string): Promise<boolean>;
  claimEvent(eventId: string, part?: number): Promise<boolean>;
  focusJob(jobId: string): Promise<boolean>;
  reviewJob(jobId: string, spotted: number, missed: number): Promise<boolean>;
  setAutopilot(on: boolean): Promise<boolean>;
  /** Forget clicks not sent yet, before starting over. */
  discardClicks(): void;
  /** What happened while the player was away, from the first load's settle (spec §8). */
  away: AwaySummary | null;
  dismissAway(): void;
}

interface Received {
  state: GameState;
  at: number; // performance.now() when it arrived
}

/** The counters at time `now`: settled locally between server updates. */
export function displayAt(live: LiveSource, now: number): DisplayValues {
  const { received, unconfirmed } = live;
  if (!received)
    return {
      loc: 0,
      cash: 0,
      payrollIn: null,
      jobProgress: null,
      jobDueIn: null,
      pizzaIn: null,
      jobs: {},
    };
  const s = received.state;
  const elapsed = Math.max(0, (now - received.at) / 1000);
  const clickLoc = unconfirmed * s.loc_per_click;
  const runsOut = s.payroll_runs_out_in;
  const cash = runsOut !== null && elapsed >= runsOut ? 0 : s.cash + s.cash_per_second * elapsed;
  // The team's output is split over the running jobs; unconfirmed clicks go to the focused one.
  const running = s.studio?.jobs ?? [];
  const jobs: DisplayValues["jobs"] = {};
  for (const j of running) {
    const team = (s.loc_per_second / running.length) * elapsed;
    jobs[j.id] = {
      progress: Math.min(j.size, j.progress + team + (j.focused ? clickLoc : 0)),
      dueIn: j.due_in - elapsed,
    };
  }
  const job = s.studio?.job ?? null;
  return {
    loc: s.loc + s.loc_per_second * elapsed + clickLoc,
    // In contracts mode a click is code, not money.
    cash: Math.max(0, cash) + (s.studio ? 0 : clickLoc * s.billing_rate),
    payrollIn: runsOut === null ? null : Math.max(0, runsOut - elapsed),
    jobProgress: job ? (jobs[job.id]?.progress ?? job.progress) : null,
    jobDueIn: job ? job.due_in - elapsed : null,
    jobs,
    pizzaIn: s.studio?.pizza_in != null ? Math.max(0, s.studio.pizza_in - elapsed) : null,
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
  const [catalogOffline, setCatalogOffline] = useState(false);
  // Failed progression requests in a row; 0 once one succeeds.
  const [failures, setFailures] = useState(0);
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
    setFailures(0);
  }, []);

  const report = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.code === "catalog_unavailable") {
      setCatalogOffline(true);
      setNotice("Catalog offline. Hiring, upgrades and building are paused.");
    } else if (isUnreachable(e)) {
      // The connection banner says it; a toast on every retry would only nag.
      setFailures((f) => f + 1);
    } else {
      setNotice(e instanceof ApiError ? e.message : "Something went wrong.");
    }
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
          if (shouldResendClicks(e)) {
            // A 503 means the server never applied them: keep them for the next flush.
            unsentRef.current += n;
          } else {
            // Refused, or lost on the way and maybe applied: never send them twice.
            setUnconfirmed((c) => Math.max(0, c - n));
          }
        }
      }),
    [api, accept, enqueue, report],
  );

  // Only the first successful load after the page opens can show "While you were away";
  // retries and reconnects don't show it again (spec §8).
  const [away, setAway] = useState<AwaySummary | null>(null);
  const firstLoadRef = useRef(true);
  const loadGame = useCallback(
    () =>
      void enqueue(() => api.load()).then((state) => {
        if (firstLoadRef.current) {
          firstLoadRef.current = false;
          if (state.away && shouldShowAway(state.away)) setAway(state.away);
        }
        accept(state);
      }, report),
    [api, enqueue, accept, report],
  );
  const dismissAway = useCallback(() => setAway(null), []);

  const loadCatalog = useCallback(async () => {
    const { catalog: c, offline } = await api.getCatalog();
    // Keep a live catalog rather than replace it with a cache from a failed retry.
    setCatalog((old) => (offline && old ? old : c));
    setCatalogOffline(offline);
  }, [api]);

  // Load once. The game and the catalog load separately, so either can be down.
  useEffect(() => {
    void loadCatalog();
    loadGame();
  }, [loadCatalog, loadGame]);

  // Progression unreachable: retry with backoff until it answers (spec §8).
  useEffect(() => {
    if (failures === 0) return;
    const id = window.setTimeout(loadGame, retryDelay(failures));
    return () => window.clearTimeout(id);
  }, [failures, loadGame]);

  // Catalog unreachable: try again every 30 s, buying comes back when it answers.
  useEffect(() => {
    if (!catalogOffline) return;
    const id = window.setInterval(() => void loadCatalog(), CATALOG_RETRY_MS);
    return () => window.clearInterval(id);
  }, [catalogOffline, loadCatalog]);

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

  // When payroll runs out, ask the server for the quiet-quitting rates. In contracts mode,
  // also reload whenever a job ships, a deadline passes or an event comes or goes.
  useEffect(() => {
    const s = received?.state;
    const times = [s?.payroll_runs_out_in, s?.studio?.next_change_in].filter(
      (x): x is number => typeof x === "number",
    );
    if (times.length === 0) return;
    const t = Math.min(...times);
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
  const acceptContract = useCallback(
    (id: string, pitch?: number) => act(() => api.acceptContract(id, pitch)),
    [act, api],
  );
  const walkAway = useCallback((id: string) => act(() => api.walkAway(id)), [act, api]);
  const dropContract = useCallback(
    (jobId?: string) => act(() => api.dropContract(jobId)),
    [act, api],
  );
  const claimEvent = useCallback(
    (id: string, part?: number) => act(() => api.claimEvent(id, part)),
    [act, api],
  );
  const focusJob = useCallback((id: string) => act(() => api.focusJob(id)), [act, api]);
  const reviewJob = useCallback(
    (id: string, spotted: number, missed: number) => act(() => api.reviewJob(id, spotted, missed)),
    [act, api],
  );
  const setAutopilot = useCallback((on: boolean) => act(() => api.setAutopilot(on)), [act, api]);
  const discardClicks = useCallback(() => {
    unsentRef.current = 0;
    setUnconfirmed(0);
  }, []);

  return {
    catalog,
    catalogOffline,
    connection: connectionState(failures, received !== null),
    retry: loadGame,
    state: received?.state ?? null,
    live,
    notice,
    busy,
    writeCode,
    hire,
    layOff,
    buyUpgrade,
    expand,
    acceptContract,
    walkAway,
    dropContract,
    claimEvent,
    focusJob,
    reviewJob,
    setAutopilot,
    discardClicks,
    away,
    dismissAway,
  };
}
