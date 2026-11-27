import type { AppConfig } from "../config";
import { normalizeSave, type PersistResult, type TycoonApi } from "./api";
import { DEFAULT_CONTENT } from "./content";
import type { Content, Save } from "./model";

// The http engine: definitions from catalog (GET /content), the save in progression
// (POST/GET/PUT /saves). Progression validates every PUT against the last stored save
// and answers 422 rejected_save (or 409 stale_revision) with its own copy.

const ID_KEY = "devolution.v3.gameId";
const BACKUP_KEY = "devolution.v3.backup";
const CONTENT_KEY = "devolution.v3.content";
const TIMEOUT_MS = 8000;

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly body: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export class HttpTycoonApi implements TycoonApi {
  readonly kind = "http";
  readonly persistEvery = 10_000;
  private revision = 0;
  private content: Content = DEFAULT_CONTENT;
  /** Set by reset(): nothing is written any more, so a reload can't bring the game back. */
  private closed = false;
  /** The last saves this tab sent (regular and on hiding), to recognise its own 409s. */
  private sent: Save[] = [];

  constructor(
    private readonly config: Pick<AppConfig, "progressionUrl" | "catalogUrl">,
    private readonly fetcher: typeof fetch = (...a) => fetch(...a),
  ) {}

  async loadContent() {
    try {
      const content = (await this.request(
        `${this.config.catalogUrl}/content`,
      )) as unknown as Content;
      if (!content?.balance || !Array.isArray(content.roles)) throw new Error("bad content");
      store(CONTENT_KEY, JSON.stringify(content));
      this.content = content;
      return { content, offline: false };
    } catch {
      const cached = read(CONTENT_KEY);
      this.content = cached ? (JSON.parse(cached) as Content) : DEFAULT_CONTENT;
      return { content: this.content, offline: true };
    }
  }

  async load(content: Content): Promise<Save> {
    this.content = content;
    const id = read(ID_KEY);
    if (id) {
      try {
        const server = this.accept(await this.request(`${this.config.progressionUrl}/saves/${id}`));
        return await this.unsentBackup(server);
      } catch (e) {
        if (!(e instanceof HttpError && e.status === 404)) throw e;
      }
    }
    const created = await this.request(`${this.config.progressionUrl}/saves`, { method: "POST" });
    const save = this.accept(created);
    store(ID_KEY, save.id);
    return save;
  }

  /**
   * The last save before the page closed may never have reached the server (a closing
   * page's request can be dropped). The backup records the revision it was built on: if
   * that is still the server's revision and the backup differs, it holds unsent play
   * (even with the calendar paused), so send it on that same revision. If another tab
   * saved since, the server's revision moved on and the backup is stale.
   */
  private async unsentBackup(server: Save): Promise<Save> {
    const backup = readBackup(this.content);
    if (!backup || backup.save.id !== server.id || backup.revision !== this.revision) return server;
    if (JSON.stringify(backup.save) === JSON.stringify(server)) return server;
    const r = await this.persist(backup.save);
    // Offline: keep playing from the backup; it goes to the server with the next save.
    return r.ok || r.reason === "offline" ? backup.save : r.save;
  }

  async persist(save: Save): Promise<PersistResult> {
    if (this.closed) return { ok: true };
    writeBackup(this.revision, save);
    try {
      // No revision known (a backup from an older build): learn it first.
      if (this.revision === 0) await this.learnRevision(save.id);
      return await this.put(save, true);
    } catch (e) {
      // Too big for the server (a huge portfolio): it stays in this browser's backup.
      const tooBig = e instanceof HttpError && e.status === 413;
      return {
        ok: false,
        reason: "offline",
        message: tooBig
          ? "This save is too big for the server. It's kept in this browser."
          : "Can't reach the server. Saving locally for now.",
      };
    }
  }

  private async put(save: Save, retry: boolean): Promise<PersistResult> {
    this.remember(save);
    try {
      const res = await this.request(`${this.config.progressionUrl}/saves/${save.id}`, {
        method: "PUT",
        body: JSON.stringify({ revision: this.revision, save }),
      });
      this.revision = Number(res.revision);
      return { ok: true };
    } catch (e) {
      if (!(e instanceof HttpError && (e.status === 409 || e.status === 422) && e.body.save))
        throw e;
      const stored = normalizeSave(e.body.save, this.content);
      const revision = Number(e.body.revision ?? 0);
      // A 409 for a save this tab sent itself (the request on hiding the page, or one
      // that timed out but still landed) isn't another tab: catch up and send again.
      if (e.status === 409 && retry && stored && this.sentBefore(stored)) {
        this.revision = revision;
        return this.put(save, false);
      }
      const back = this.accept(e.body);
      const problems = Array.isArray(e.body.problems) ? e.body.problems.join(" ") : "";
      return {
        ok: false,
        reason: e.status === 409 ? "stale" : "rejected",
        save: back,
        message:
          e.status === 409
            ? "This game was saved from another tab. Loaded the newer save."
            : `The server refused that save and rolled back. ${problems}`.trim(),
      };
    }
  }

  private remember(save: Save) {
    this.sent = [...this.sent.slice(-7), save];
  }

  /** Whether `stored` is one of the saves this tab sent (compared on what always changes). */
  private sentBefore(stored: Save): boolean {
    const same = (a: Save) =>
      a.day === stored.day &&
      a.serial === stored.serial &&
      a.cash === stored.cash &&
      a.xp === stored.xp &&
      a.bank === stored.bank;
    return this.sent.some(same);
  }

  private async learnRevision(id: string) {
    const body = await this.request(`${this.config.progressionUrl}/saves/${id}`);
    this.revision = Number(body.revision ?? 0);
  }

  persistNow(save: Save) {
    if (this.closed) return;
    writeBackup(this.revision, save);
    this.remember(save);
    const body = JSON.stringify({ revision: this.revision, save });
    try {
      void this.fetcher(`${this.config.progressionUrl}/saves/${save.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body,
        // Browsers drop keepalive bodies over 64 KiB; a big late-game save goes as a
        // normal request (fine when the tab is only hidden) and the backup covers a close.
        keepalive: body.length < 60_000,
      }).catch(() => undefined);
    } catch {
      // The page is closing; the backup above is what's left.
    }
  }

  reset() {
    this.closed = true;
    for (const k of [ID_KEY, BACKUP_KEY])
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
  }

  /**
   * The local backup, if the server is unreachable at start-up. Later saves go out on the
   * revision the backup was built on, so the server can tell if another tab saved since.
   */
  backup(content: Content): Save | null {
    const b = readBackup(content);
    if (!b) return null;
    this.revision = b.revision;
    return b.save;
  }

  private accept(body: Record<string, unknown>): Save {
    const save = normalizeSave(body.save, this.content);
    if (!save)
      throw new HttpError(500, "bad_save", "The server sent a save this build can't read.");
    this.revision = Number(body.revision ?? 0);
    return save;
  }

  private async request(url: string, init: RequestInit = {}): Promise<Record<string, unknown>> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await this.fetcher(url, {
        ...init,
        headers: init.body ? { "Content-Type": "application/json" } : undefined,
        signal: ctrl.signal,
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok)
        throw new HttpError(
          res.status,
          String(body.error ?? "http_error"),
          String(body.message ?? res.statusText),
          body,
        );
      return body;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** The backup: the latest save and the server revision it builds on. */
function writeBackup(revision: number, save: Save) {
  store(BACKUP_KEY, JSON.stringify({ revision, save }));
}

function readBackup(content: Content): { revision: number; save: Save } | null {
  try {
    const raw = JSON.parse(read(BACKUP_KEY) ?? "null") as { revision?: unknown; save?: unknown };
    const save = normalizeSave(raw?.save, content);
    return save && typeof raw.revision === "number" ? { revision: raw.revision, save } : null;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}
