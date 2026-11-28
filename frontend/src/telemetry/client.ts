// Playtest telemetry from the browser (POST /telemetry/client on progression): what a
// save can't show. Sessions with active, idle and hidden time, windows opened, tutorial
// steps, uncaught errors and failed saves. The server works out everything else (levels,
// purchases, projects...) from the saves themselves.
//
// It is a no-op until start() (the http engine only), batches events, sends every
// FLUSH_MS and when the tab hides, and never throws into the game. Each batch names the
// build of this bundle, so a tab still running an older one shows up in the data.

export type ClientEventType =
  | "session_start"
  | "session_ping"
  | "session_end"
  | "window_opened"
  | "tutorial_step"
  | "client_error"
  | "save_problem";

type Value = string | number | boolean | null;
type Data = Record<string, Value>;

interface Queued {
  type: ClientEventType;
  at: number;
  data: Data;
}

/** Input in the last IDLE_AFTER_MS makes a second "active"; open but untouched is idle. */
export const IDLE_AFTER_MS = 30_000;
const TICK_MS = 5_000;
const PING_MS = 60_000;
const FLUSH_MS = 30_000;
const MAX_BATCH = 50;
const MAX_QUEUE = 200;
const MAX_ERRORS = 20;

/** The build id the server allows: the deployed commit's short SHA, or "dev". */
const BUILD_PATTERN = /^[A-Za-z0-9._-]{1,40}$/;

/** This bundle's build: VITE_BUILD at build time (CD sets the short git SHA), else "dev". */
export function buildId(raw: unknown): string {
  return typeof raw === "string" && BUILD_PATTERN.test(raw) ? raw : "dev";
}

export interface TelemetryOptions {
  url: string;
  build?: string;
  fetcher?: typeof fetch;
  now?: () => number;
  visible?: () => boolean;
}

function newSessionId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export class Telemetry {
  readonly session = newSessionId();
  private saveId: string | null = null;
  private queue: Queued[] = [];
  private lastInput: number;
  private lastTick: number;
  private since = { active: 0, idle: 0, hidden: 0 };
  private total = { active: 0, idle: 0, hidden: 0 };
  private errors = new Set<string>();
  private timers: number[] = [];
  private undo: (() => void)[] = [];
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;
  private readonly visible: () => boolean;
  private readonly build: string;

  constructor(private readonly opts: TelemetryOptions) {
    this.fetcher = opts.fetcher ?? ((...a) => fetch(...a));
    this.now = opts.now ?? (() => Date.now());
    this.visible = opts.visible ?? (() => document.visibilityState !== "hidden");
    this.build = buildId(opts.build ?? import.meta.env.VITE_BUILD);
    this.lastInput = this.now();
    this.lastTick = this.now();
  }

  get started(): boolean {
    return this.saveId !== null;
  }

  /** Begin the session for this save: listeners, timers and a session_start. */
  start(saveId: string): void {
    if (this.saveId === saveId) return;
    if (this.saveId) this.stop();
    this.saveId = saveId;
    this.lastInput = this.lastTick = this.now();
    this.track("session_start", {
      w: window.innerWidth,
      h: window.innerHeight,
      touch: "ontouchstart" in window,
    });
    const input = () => (this.lastInput = this.now());
    const onError = (e: ErrorEvent) =>
      this.error(e.message || String(e.error), e.filename ? `${e.filename}:${e.lineno}` : "");
    const onRejection = (e: PromiseRejectionEvent) =>
      this.error(e.reason instanceof Error ? e.reason.message : String(e.reason), "promise");
    const onHide = () => {
      if (document.visibilityState === "hidden") this.flush(true);
    };
    const onPageHide = () => this.end();
    const listen = <K extends keyof WindowEventMap>(
      type: K,
      fn: (e: WindowEventMap[K]) => void,
    ) => {
      window.addEventListener(type, fn, { capture: true, passive: true });
      this.undo.push(() => window.removeEventListener(type, fn, { capture: true }));
    };
    listen("pointerdown", input);
    listen("keydown", input);
    listen("wheel", input);
    listen("error", onError);
    listen("unhandledrejection", onRejection);
    listen("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onHide);
    this.undo.push(() => document.removeEventListener("visibilitychange", onHide));
    this.timers.push(
      window.setInterval(() => this.tick(), TICK_MS),
      window.setInterval(() => this.ping(), PING_MS),
      window.setInterval(() => this.flush(), FLUSH_MS),
    );
  }

  stop(): void {
    this.timers.forEach((t) => window.clearInterval(t));
    this.undo.forEach((f) => f());
    this.timers = [];
    this.undo = [];
    this.saveId = null;
  }

  track(type: ClientEventType, data: Data = {}): void {
    if (!this.saveId) return;
    if (this.queue.length >= MAX_QUEUE) this.queue.shift();
    this.queue.push({ type, at: this.now(), data });
  }

  /** Count the seconds since the last tick as active, idle or hidden. */
  tick(): void {
    const now = this.now();
    const seconds = Math.max(0, (now - this.lastTick) / 1000);
    this.lastTick = now;
    const kind = !this.visible()
      ? "hidden"
      : now - this.lastInput < IDLE_AFTER_MS
        ? "active"
        : "idle";
    this.since[kind] += seconds;
    this.total[kind] += seconds;
  }

  /** The seconds active, idle and hidden since the last ping. */
  ping(): void {
    this.tick();
    const round = (o: typeof this.since) => ({
      active: Math.round(o.active),
      idle: Math.round(o.idle),
      hidden: Math.round(o.hidden),
    });
    this.track("session_ping", round(this.since));
    this.since = { active: 0, idle: 0, hidden: 0 };
  }

  /** The tab is going away: totals for the whole session, sent at once. */
  end(): void {
    if (!this.saveId) return;
    this.tick();
    this.track("session_end", {
      active: Math.round(this.total.active),
      idle: Math.round(this.total.idle),
      hidden: Math.round(this.total.hidden),
    });
    this.flush(true);
  }

  private error(message: string, where: string): void {
    const key = `${message}@${where}`;
    if (this.errors.has(key) || this.errors.size >= MAX_ERRORS) return;
    this.errors.add(key);
    this.track("client_error", { message: message.slice(0, 200), where: where.slice(0, 200) });
  }

  /** Send what's queued (MAX_BATCH per request). `closing` uses a keepalive request. */
  flush(closing = false): void {
    if (!this.saveId) return;
    while (this.queue.length) {
      const batch = this.queue.splice(0, MAX_BATCH);
      const now = this.now();
      const body = JSON.stringify({
        save_id: this.saveId,
        session: this.session,
        build: this.build,
        events: batch.map((e) => ({
          type: e.type,
          ms_ago: Math.max(0, Math.round(now - e.at)),
          data: e.data,
        })),
      });
      try {
        void this.fetcher(`${this.opts.url}/telemetry/client`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
          keepalive: closing && body.length < 60_000,
        })
          .then((res) => {
            // A network failure or a busy database: try again with the next flush.
            if (res.status >= 500) this.requeue(batch);
          })
          .catch(() => this.requeue(batch));
      } catch {
        // The page is closing.
      }
      if (!closing) break; // one batch per regular flush is plenty
    }
  }

  private requeue(batch: Queued[]): void {
    this.queue = [...batch, ...this.queue].slice(-MAX_QUEUE);
  }
}

/** Does nothing: the local engine, tests, or before the save is known. */
let current: Telemetry | null = null;

export function setTelemetry(t: Telemetry | null): void {
  current?.stop();
  current = t;
}

/** Record a browser event, if telemetry is on. Never throws. */
export function track(type: ClientEventType, data: Data = {}): void {
  try {
    current?.track(type, data);
  } catch {
    // never let telemetry break the game
  }
}
