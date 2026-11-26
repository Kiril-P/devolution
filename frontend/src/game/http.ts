import type { AppConfig } from "../config";
import { ApiError, type CatalogLoad, type GameApi } from "./api";
import { DEFAULT_CATALOG } from "./defaults";
import type { ApiErrorBody, Catalog, GameState } from "./types";

const GAME_ID_KEY = "devolution.gameId.v1";
const CATALOG_KEY = "devolution.catalog.v1";
const TIMEOUT_MS = 10_000;

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * Talks to the two services (spec §5, §6). Same interface as LocalGameApi, so the game
 * screen doesn't know which one it has.
 *
 * - The game id lives in localStorage; a 404 on load starts a new game.
 * - The last good `GET /catalog` is cached in localStorage for display only (spec §8).
 * - Every failure becomes an ApiError; status 0 means the server couldn't be reached.
 */
export class HttpGameApi implements GameApi {
  readonly kind = "http";
  private loading: Promise<GameState> | null = null;

  constructor(
    private readonly config: Pick<AppConfig, "progressionUrl" | "catalogUrl"> &
      Partial<Pick<AppConfig, "rules">>,
    private readonly fetchFn: Fetch = (url, init) => fetch(url, init),
  ) {}

  async getCatalog(): Promise<CatalogLoad> {
    try {
      const catalog = await this.request<Catalog>(`${this.config.catalogUrl}/catalog`);
      write(CATALOG_KEY, JSON.stringify(catalog));
      return { catalog, offline: false };
    } catch {
      // Display only: buying still goes through progression, which asks catalog itself.
      return { catalog: readCachedCatalog() ?? DEFAULT_CATALOG, offline: true };
    }
  }

  load(): Promise<GameState> {
    // React runs the first load twice in development; don't create two games.
    this.loading ??= this.loadOrCreate().finally(() => (this.loading = null));
    return this.loading;
  }

  code(clicks: number) {
    return this.post("code", { clicks });
  }
  hire(tierId: string, owned = 0) {
    return this.post("hires", { tier_id: tierId, owned });
  }
  layOff(tierId: string, owned = 0) {
    return this.post("layoffs", { tier_id: tierId, owned });
  }
  buyUpgrade(upgradeId: string) {
    return this.post("upgrades", { upgrade_id: upgradeId });
  }
  expand(stage: number) {
    return this.post("expansions", { stage });
  }

  // Contracts (spec §6, §10). A game plays them when it was created with rules
  // "contracts"; a classic game answers 409 wrong_rules and the Jobs window stays hidden.
  acceptContract(offerId: string, pitch = 1) {
    return this.post("contracts", { offer_id: offerId, pitch });
  }
  walkAway(offerId: string) {
    return this.post("walkaways", { offer_id: offerId });
  }
  dropContract(jobId?: string) {
    return this.post("drops", jobId ? { job_id: jobId } : {});
  }
  claimEvent(eventId: string, part?: number) {
    return this.post(
      `events/${encodeURIComponent(eventId)}/claims`,
      part === undefined ? {} : { part },
    );
  }
  focusJob(jobId: string) {
    return this.post("focus", { job_id: jobId });
  }
  reviewJob(jobId: string, spotted: number, missed: number) {
    return this.post("reviews", { job_id: jobId, spotted, missed });
  }
  setAutopilot(on: boolean) {
    return this.post("autopilot", { on }, "PUT");
  }

  reset() {
    remove(GAME_ID_KEY);
  }

  private async loadOrCreate(): Promise<GameState> {
    const id = read(GAME_ID_KEY);
    if (id) {
      try {
        return await this.request<GameState>(this.gameUrl(id));
      } catch (e) {
        // The game is gone (for example the database was reset): start a new one.
        if (!(e instanceof ApiError && e.code === "game_not_found")) throw e;
      }
    }
    // The rules are chosen once, when the game is made; a remembered game keeps its own.
    // Same default as config.ts.
    const rules = this.config.rules ?? "contracts";
    const created = await this.request<GameState>(
      `${this.config.progressionUrl}/games`,
      "POST",
      rules === "contracts" ? { rules } : undefined,
    );
    write(GAME_ID_KEY, created.id);
    return created;
  }

  private async post(action: string, body: object, method = "POST"): Promise<GameState> {
    const id = read(GAME_ID_KEY);
    if (!id) throw new ApiError("game_not_found", "No game loaded yet.", 404);
    return this.request<GameState>(`${this.gameUrl(id)}/${action}`, method, body);
  }

  private gameUrl(id: string) {
    return `${this.config.progressionUrl}/games/${encodeURIComponent(id)}`;
  }

  private async request<T>(url: string, method = "GET", body?: object): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchFn(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ApiError("unreachable", "Couldn't reach the server.", 0);
    }
    const data: unknown = await res.json().catch(() => undefined);
    if (res.ok) {
      // A 200 that isn't JSON is a proxy or a wrong URL, not our service.
      if (data === undefined) throw new ApiError("bad_response", "Unexpected answer.", 502);
      return data as T;
    }
    if (isErrorBody(data)) throw new ApiError(data.error, data.message, res.status);
    throw new ApiError(
      "http_error",
      res.status >= 500 ? "The server is having a moment." : `Request failed (${res.status}).`,
      res.status,
    );
  }
}

function isErrorBody(v: unknown): v is ApiErrorBody {
  if (typeof v !== "object" || v === null) return false;
  const b = v as Record<string, unknown>;
  return typeof b.error === "string" && typeof b.message === "string";
}

function readCachedCatalog(): Catalog | null {
  try {
    const raw = read(CATALOG_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<Catalog>;
    return Array.isArray(c.stages) && Array.isArray(c.tiers) && Array.isArray(c.upgrades)
      ? (c as Catalog)
      : null;
  } catch {
    return null;
  }
}

// Storage can throw (private mode, full); the game then just doesn't remember.
function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* see above */
  }
}
function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    /* see above */
  }
}
