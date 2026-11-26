import { DEFAULT_CATALOG } from "./defaults";
import * as eco from "./economy";
import * as studio from "./studio";
import type { AwaySummary, Catalog, GameState } from "./types";

/** The catalog, and whether it came from a cache because catalog couldn't be reached. */
export interface CatalogLoad {
  catalog: Catalog;
  offline: boolean;
}

/** What the game screen needs from the backend (spec §5, §6). */
export interface GameApi {
  readonly kind: "local" | "http";
  /** Never rejects: falls back to the last cached catalog (spec §8) with `offline: true`. */
  getCatalog(): Promise<CatalogLoad>;
  load(): Promise<GameState>;
  code(clicks: number): Promise<GameState>;
  /** `owned` is the quantity the browser saw (spec §6: 409 stale_quantity otherwise). */
  hire(tierId: string, owned?: number): Promise<GameState>;
  layOff(tierId: string, owned?: number): Promise<GameState>;
  buyUpgrade(upgradeId: string): Promise<GameState>;
  expand(stage: number): Promise<GameState>;
  /** Contracts mode only (local engine). `pitch` multiplies the payout (1 = list price). */
  acceptContract(offerId: string, pitch?: number): Promise<GameState>;
  /** The pitch asked too much: the client leaves. */
  walkAway(offerId: string): Promise<GameState>;
  dropContract(jobId?: string): Promise<GameState>;
  /** Click a random event while it's in the room; `part` is the bug squashed in an outage. */
  claimEvent(eventId: string, part?: number): Promise<GameState>;
  /** Send your clicks to this job. */
  focusJob(jobId: string): Promise<GameState>;
  /** The code review minigame's result for a job. */
  reviewJob(jobId: string, spotted: number, missed: number): Promise<GameState>;
  /** Let the team pick its own jobs (unlocks after a few deliveries). */
  setAutopilot(on: boolean): Promise<GameState>;
  /** Forget this browser's game; the next load() starts a new one. */
  reset(): void;
}

/**
 * A refused or failed request. `status` is the HTTP status, or 0 when the server
 * couldn't be reached at all (network error, timeout, CORS).
 */
export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

const STORAGE_KEY = "devolution.localGame.v1";

export type Rules = "classic" | "contracts";

/**
 * Runs the spec rules in the browser, so the screen is playable before the services
 * exist. Same interface as HttpGameApi (http.ts), which talks to the real services.
 * "contracts" is the Release 2 prototype (studio.ts): cash only from delivered jobs.
 */
export class LocalGameApi implements GameApi {
  readonly kind = "local";
  private game: studio.StudioGame;

  constructor(
    private readonly catalog: Catalog = DEFAULT_CATALOG,
    private readonly now: () => number = Date.now,
    readonly rules: Rules = "classic",
  ) {
    const saved = readSaved();
    const t = this.now();
    this.game = saved
      ? studio.asStudioGame(saved, t)
      : studio.newStudioGame(crypto.randomUUID(), t);
  }

  private get contracts() {
    return this.rules === "contracts";
  }

  async getCatalog() {
    return { catalog: this.catalog, offline: false };
  }
  async load(): Promise<GameState> {
    return this.run((g) => g, true);
  }
  async code(clicks: number) {
    return this.run((g, t) =>
      this.contracts ? studio.writeCodeStudio(g, clicks, t) : eco.writeCode(g, clicks),
    );
  }
  async hire(tierId: string, owned?: number) {
    return this.run((g) =>
      eco.hire(g, this.find(this.catalog.tiers, tierId, "tier_not_found"), owned),
    );
  }
  async layOff(tierId: string, owned?: number) {
    return this.run((g) => eco.layOff(g, tierId, owned));
  }
  async buyUpgrade(upgradeId: string) {
    return this.run((g) =>
      eco.buyUpgrade(g, this.find(this.catalog.upgrades, upgradeId, "upgrade_not_found")),
    );
  }
  async expand(stage: number) {
    return this.run((g) => eco.expand(g, this.catalog, stage));
  }
  async acceptContract(offerId: string, pitch = 1) {
    return this.run((g, t) =>
      studio.acceptOffer(studio.seen(this.studioOnly(g), t), offerId, pitch, t),
    );
  }
  async walkAway(offerId: string) {
    return this.run((g, t) => studio.walkAway(studio.seen(this.studioOnly(g), t), offerId, t));
  }
  async dropContract(jobId?: string) {
    return this.run((g, t) => studio.dropJob(studio.seen(this.studioOnly(g), t), t, jobId));
  }
  async claimEvent(eventId: string, part?: number) {
    return this.run((g, t) =>
      studio.claimEvent(studio.seen(this.studioOnly(g), t), eventId, t, part),
    );
  }
  async focusJob(jobId: string) {
    return this.run((g, t) => studio.focusJob(studio.seen(this.studioOnly(g), t), jobId));
  }
  async reviewJob(jobId: string, spotted: number, missed: number) {
    return this.run((g, t) =>
      studio.reviewJob(studio.seen(this.studioOnly(g), t), jobId, spotted, missed),
    );
  }

  async setAutopilot(on: boolean) {
    return this.run((g, t) => studio.setAutopilot(studio.seen(this.studioOnly(g), t), on, t));
  }

  reset() {
    this.game = studio.newStudioGame(crypto.randomUUID(), this.now());
    save(this.game);
  }

  private studioOnly(g: studio.StudioGame) {
    if (!this.contracts)
      throw new ApiError("not_supported", "Contracts are off in this build.", 501);
    return g;
  }

  /** `withAway`: like GET /games/{id}, add what the settle covered (classic rules, spec §6). */
  private run(
    action: (g: studio.StudioGame, now: number) => eco.GameModel,
    withAway = false,
  ): GameState {
    const t = this.now();
    // Both modes keep the studio part in the save, so switching rules never loses it.
    let away: AwaySummary | undefined;
    let settled: studio.StudioGame;
    if (this.contracts) {
      settled = studio.settleStudio(this.game, t);
    } else {
      const [g, a] = eco.settleWithAway(this.game, t);
      settled = { ...g, studio: this.game.studio };
      away = a;
    }
    try {
      this.game = action(settled, t) as studio.StudioGame;
    } catch (e) {
      this.game = settled;
      save(this.game);
      if (e instanceof eco.GameRuleError) throw new ApiError(e.code, e.message, e.status);
      throw e;
    }
    save(this.game);
    if (this.contracts) return studio.toStudioState(this.game);
    const state = eco.toGameState(this.game);
    return withAway && away ? { ...state, away } : state;
  }

  private find<T extends { id: string }>(items: T[], id: string, code: string): T {
    const found = items.find((i) => i.id === id);
    if (!found) throw new ApiError(code, "That doesn't exist any more.", 404);
    return found;
  }
}

function readSaved(): eco.GameModel | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const saved: unknown = JSON.parse(raw);
    // A save from an older build is dropped rather than crashing the game later.
    return isGameModel(saved) ? saved : null;
  } catch {
    return null;
  }
}

function isGameModel(v: unknown): v is eco.GameModel {
  if (typeof v !== "object" || v === null) return false;
  const g = v as Record<string, unknown>;
  const numbers = [
    "stage",
    "loc",
    "cash",
    "total_loc_earned",
    "total_cash_earned",
    "last_settled_at",
  ];
  return (
    typeof g.id === "string" &&
    numbers.every((k) => typeof g[k] === "number" && Number.isFinite(g[k])) &&
    isRecordOf(g.tiers, "quantity") &&
    isRecordOf(g.upgrades, "value")
  );
}

function isRecordOf(v: unknown, field: string): boolean {
  if (typeof v !== "object" || v === null) return false;
  return Object.values(v).every(
    (row) =>
      typeof row === "object" &&
      row !== null &&
      typeof (row as Record<string, unknown>)[field] === "number",
  );
}

function save(game: eco.GameModel) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(game));
  } catch {
    // Private mode or full storage: the game still works, it just won't survive a reload.
  }
}
