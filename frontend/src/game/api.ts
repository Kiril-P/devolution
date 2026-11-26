import { DEFAULT_CATALOG } from "./defaults";
import * as eco from "./economy";
import type { Catalog, GameState } from "./types";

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

/**
 * Runs the spec rules in the browser, so the screen is playable before the services
 * exist. Same interface as HttpGameApi (http.ts), which talks to the real services.
 */
export class LocalGameApi implements GameApi {
  readonly kind = "local";
  private game: eco.GameModel;

  constructor(
    private readonly catalog: Catalog = DEFAULT_CATALOG,
    private readonly now: () => number = Date.now,
  ) {
    this.game = readSaved() ?? eco.newGame(crypto.randomUUID(), this.now());
  }

  async getCatalog() {
    return { catalog: this.catalog, offline: false };
  }
  async load(): Promise<GameState> {
    // Like GET /games/{id}: the state plus what this settle covered (spec §6).
    const [settled, away] = eco.settleWithAway(this.game, this.now());
    this.game = settled;
    save(this.game);
    return { ...eco.toGameState(this.game), away };
  }
  async code(clicks: number) {
    return this.run((g) => eco.writeCode(g, clicks));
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

  reset() {
    this.game = eco.newGame(crypto.randomUUID(), this.now());
    save(this.game);
  }

  private run(action: (g: eco.GameModel) => eco.GameModel): GameState {
    const settled = eco.settle(this.game, this.now());
    try {
      this.game = action(settled);
    } catch (e) {
      this.game = settled;
      save(this.game);
      if (e instanceof eco.GameRuleError) throw new ApiError(e.code, e.message, e.status);
      throw e;
    }
    save(this.game);
    return eco.toGameState(this.game);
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
