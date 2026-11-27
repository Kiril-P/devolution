import type { AppConfig } from "../config";
import { normalizeSave, readSave, writeSave, type PersistResult, type TycoonApi } from "./api";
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
        return await this.newerBackup(server);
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
   * page's request can be dropped). If this browser's backup of the same game is
   * further along, offer it to the server; keep it if the server accepts it.
   */
  private async newerBackup(server: Save): Promise<Save> {
    const backup = readSave(BACKUP_KEY, this.content);
    if (!backup || backup.id !== server.id || backup.day <= server.day) return server;
    const r = await this.persist(backup);
    return r.ok ? backup : r.reason === "offline" ? server : r.save;
  }

  async persist(save: Save): Promise<PersistResult> {
    writeSave(BACKUP_KEY, save);
    try {
      // Started from the local backup while the server was down: learn the revision first.
      if (this.revision === 0) await this.learnRevision(save.id);
      return await this.put(save, true);
    } catch {
      return {
        ok: false,
        reason: "offline",
        message: "Can't reach the server. Saving locally for now.",
      };
    }
  }

  private async put(save: Save, retry: boolean): Promise<PersistResult> {
    this.lastSent = save;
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

  private lastSent: Save | null = null;
  private sentEarlier: Save[] = [];

  /** Whether `stored` is one of the saves this tab sent (compared on what always changes). */
  private sentBefore(stored: Save): boolean {
    const same = (a: Save) =>
      a.day === stored.day &&
      a.serial === stored.serial &&
      a.cash === stored.cash &&
      a.xp === stored.xp;
    return [this.lastSent, ...this.sentEarlier].some((s) => s !== null && same(s));
  }

  private async learnRevision(id: string) {
    const body = await this.request(`${this.config.progressionUrl}/saves/${id}`);
    this.revision = Number(body.revision ?? 0);
  }

  persistNow(save: Save) {
    writeSave(BACKUP_KEY, save);
    this.sentEarlier = [...this.sentEarlier.slice(-4), save];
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
    for (const k of [ID_KEY, BACKUP_KEY])
      try {
        localStorage.removeItem(k);
      } catch {
        // ignore
      }
  }

  /** The local backup, if the server is unreachable at start-up. */
  backup(content: Content): Save | null {
    return readSave(BACKUP_KEY, content);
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
