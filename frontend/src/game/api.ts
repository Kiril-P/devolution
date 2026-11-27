import { DEFAULT_CONTENT } from "./content";
import type { Content, Save } from "./model";
import { DEFAULT_PRIORITY, PRIORITIES, newGame } from "./tycoon";

// Where the game's definitions come from and where its save goes. The rules always run
// in the browser (tycoon.ts); the local engine keeps the save in localStorage, the http
// engine (http.ts) stores it in progression, which checks every save it gets.

export interface ContentLoad {
  content: Content;
  /** Catalog couldn't be reached: these are the cached or bundled definitions. */
  offline: boolean;
}

export type PersistResult =
  | { ok: true }
  /** The server refused this save: continue from its copy. */
  | { ok: false; reason: "rejected" | "stale"; save: Save; message: string }
  /** Couldn't reach the server; the save is kept locally and sent again later. */
  | { ok: false; reason: "offline"; message: string };

export interface TycoonApi {
  readonly kind: "local" | "http";
  /** How often (ms) the hook should persist while the game changes. */
  readonly persistEvery: number;
  loadContent(): Promise<ContentLoad>;
  load(content: Content): Promise<Save>;
  persist(save: Save): Promise<PersistResult>;
  /** Persist without waiting, when the page is being closed. */
  persistNow(save: Save): void;
  /** Forget this browser's game; the next load() starts a new one. */
  reset(): void;
}

export const LOCAL_KEY = "devolution.v3.save";

export class LocalTycoonApi implements TycoonApi {
  readonly kind = "local";
  readonly persistEvery = 2000;
  /** Another tab wrote the save since this one last did: this tab's copy is stale. */
  private newer: string | null = null;
  private closed = false;

  constructor(private readonly content: Content = DEFAULT_CONTENT) {
    // Fires only in the other tabs of this browser.
    if (typeof window !== "undefined")
      window.addEventListener("storage", (e) => {
        if (e.key === LOCAL_KEY && e.newValue) this.newer = e.newValue;
      });
  }

  async loadContent() {
    return { content: this.content, offline: false };
  }

  async load(content: Content) {
    this.newer = null;
    return readSave(LOCAL_KEY, content) ?? newGame(crypto.randomUUID(), randomSeed(), content);
  }

  async persist(save: Save): Promise<PersistResult> {
    if (this.closed) return { ok: true };
    const newer = this.takeNewer();
    if (newer)
      return {
        ok: false,
        reason: "stale",
        save: newer,
        message: "This game was played in another tab. Loaded the newer save.",
      };
    writeSave(LOCAL_KEY, save);
    return { ok: true };
  }

  persistNow(save: Save) {
    // A stale tab must not overwrite the other tab's progress on its way out.
    if (this.closed || this.newer) return;
    writeSave(LOCAL_KEY, save);
  }

  private takeNewer(): Save | null {
    const raw = this.newer;
    this.newer = null;
    if (!raw) return null;
    try {
      return normalizeSave(JSON.parse(raw), this.content);
    } catch {
      return null;
    }
  }

  reset() {
    this.closed = true;
    try {
      localStorage.removeItem(LOCAL_KEY);
    } catch {
      // Storage blocked: a reload starts fresh anyway.
    }
  }
}

export function randomSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

export function readSave(key: string, content: Content): Save | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeSave(JSON.parse(raw), content) : null;
  } catch {
    return null;
  }
}

export function writeSave(key: string, save: Save) {
  try {
    localStorage.setItem(key, JSON.stringify(save));
  } catch {
    // Private mode or full storage: the game still works, it just won't survive a reload.
  }
}

/**
 * A save from storage or the server, or null when it isn't a v3 save. Fields added in
 * later builds are filled from a new game, so old saves keep loading.
 */
export function normalizeSave(raw: unknown, content: Content): Save | null {
  if (typeof raw !== "object" || raw === null) return null;
  const v = raw as Record<string, unknown>;
  if (v.version !== 3 || typeof v.id !== "string" || typeof v.seed !== "number") return null;
  for (const k of ["day", "cash", "bank", "xp", "office"])
    if (typeof v[k] !== "number" || !Number.isFinite(v[k])) return null;
  const base = newGame(v.id, v.seed, content);
  const save = {
    ...base,
    ...(v as Partial<Save>),
    stats: { ...base.stats, ...((v.stats as object) ?? {}) },
  } as Save;
  // Before priorities, clicks went to one focused project: it becomes High, the rest Normal.
  if (Array.isArray(save.projects))
    save.projects = save.projects.map((p) =>
      typeof p.priority === "number"
        ? p
        : { ...p, priority: p.id === save.focus ? PRIORITIES.length - 1 : DEFAULT_PRIORITY },
    );
  save.focus = null;
  return save;
}
