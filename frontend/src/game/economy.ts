// A TypeScript copy of the game rules in docs/spec.md §4.
// The progression service owns the real rules (app/domain/economy.py). The UI uses this
// copy for displayed prices and for the local engine that runs before the backend exists.
// If the two disagree, the spec decides.

import type {
  AwaySummary,
  Catalog,
  GameState,
  StaffRow,
  Tier,
  Upgrade,
  UpgradeEffect,
} from "./types";

export const BASE_LOC_PER_CLICK = 1;
export const BASE_BILLING_RATE = 0.5;
export const BASE_REMOTE_EFFICIENCY = 0.5;
export const QUIET_QUITTING_FACTOR = 0.2;
export const OFFLINE_CAP_SECONDS = 8 * 3600;
export const MAX_CLICKS_PER_REQUEST = 60;

/** Snapshot of a tier taken at its latest hire (§4.7). */
export interface OwnedTier {
  name: string;
  quantity: number;
  lps: number;
  wage: number;
  home_stage: number;
  global_mult: number;
}

/** Snapshot of an upgrade taken at purchase (§4.7). */
export interface OwnedUpgrade {
  name: string;
  effect: UpgradeEffect;
  target_tier: string | null;
  value: number;
}

/** The rows the progression DB keeps for one game (§7). */
export interface GameModel {
  id: string;
  stage: number;
  loc: number;
  cash: number;
  total_loc_earned: number;
  total_cash_earned: number;
  last_settled_at: number; // ms since epoch
  tiers: Record<string, OwnedTier>;
  upgrades: Record<string, OwnedUpgrade>;
}

export interface TierRate {
  tier_id: string;
  supervised: boolean;
  out: number; // LoC/s at full effort
  wage: number; // $/s
}

export interface Rates {
  loc_per_click: number;
  billing_rate: number;
  remote_efficiency: number;
  global_mult: number;
  wage_mult: number;
  tiers: TierRate[];
  wages: number;
  lps_full: number;
  lps_quiet: number;
  net_full: number;
}

export function newGame(id: string, now: number): GameModel {
  return {
    id,
    stage: 1,
    loc: 0,
    cash: 0,
    total_loc_earned: 0,
    total_cash_earned: 0,
    last_settled_at: now,
    tiers: {},
    upgrades: {},
  };
}

/**
 * Next unit's price: ceil(round(base_cost · cost_growth ^ owned, 6)). The round drops float
 * noise, so 100 · 1.1 = 110.00000000000001 costs $110, not $111 (spec §4.5).
 */
export function hirePrice(tier: Pick<Tier, "base_cost" | "cost_growth">, owned: number): number {
  // A price too big for a float is Infinity, so the hire is insufficient_cash (both copies).
  return Math.ceil(Number((tier.base_cost * grow(tier.cost_growth, owned)).toFixed(6)));
}

/** base ^ n by repeated multiplication, like the Python copy: Math.pow and Python's ** can
    differ in the last bit, which changes prices above ~1e9 (spec §4.5). */
function grow(base: number, n: number): number {
  let p = 1;
  for (let i = 0; i < n; i++) p *= base;
  return p;
}

/** Ascending by id, the order the Python copy uses, so sums add up bit for bit. */
const byId = <T>([a]: [string, T], [b]: [string, T]) => (a < b ? -1 : a > b ? 1 : 0);

/** `owned` is the quantity the browser saw; if it's out of date, a retry or double click
    would buy twice (spec §4.5). */
function checkOwned(seen: number | undefined, owned: number) {
  if (seen !== undefined && seen !== owned)
    throw new GameRuleError("stale_quantity", "That changed in the meantime. Try again.");
}

/** §4.3: every rate is derived from the game's own rows. */
export function rates(game: GameModel): Rates {
  const ups = Object.entries(game.upgrades)
    .sort(byId)
    .map(([, u]) => u);
  const sum = (effect: UpgradeEffect) =>
    ups.filter((u) => u.effect === effect).reduce((acc, u) => acc + u.value, 0);
  const prod = (effect: UpgradeEffect, matches: (u: OwnedUpgrade) => boolean = () => true) =>
    ups.filter((u) => u.effect === effect && matches(u)).reduce((acc, u) => acc * u.value, 1);

  const loc_per_click = (BASE_LOC_PER_CLICK + sum("click_add")) * prod("click_mult");
  const billing_rate = BASE_BILLING_RATE * prod("billing_mult");
  const remote_efficiency = Math.min(1, BASE_REMOTE_EFFICIENCY + sum("remote_add"));

  const owned = Object.entries(game.tiers)
    .filter(([, t]) => t.quantity > 0)
    .sort(byId);
  const global_mult = owned.reduce((acc, [, t]) => acc * grow(t.global_mult, t.quantity), 1);

  const tiers: TierRate[] = owned.map(([tier_id, t]) => {
    const supervised = game.stage >= t.home_stage;
    const eff = supervised ? 1 : remote_efficiency;
    const tierMult = prod("tier_mult", (u) => u.target_tier === null || u.target_tier === tier_id);
    return {
      tier_id,
      supervised,
      out: t.quantity * t.lps * eff * tierMult * global_mult,
      wage: t.quantity * t.wage,
    };
  });

  const wage_mult = prod("wage_mult");
  const wages = wage_mult * tiers.reduce((acc, t) => acc + t.wage, 0);
  const lps_full = tiers.reduce((acc, t) => acc + t.out, 0);
  const lps_quiet = tiers.reduce(
    (acc, t) => acc + t.out * (game.tiers[t.tier_id].wage > 0 ? QUIET_QUITTING_FACTOR : 1),
    0,
  );
  return {
    loc_per_click,
    billing_rate,
    remote_efficiency,
    global_mult,
    wage_mult,
    tiers,
    wages,
    lps_full,
    lps_quiet,
    net_full: lps_full * billing_rate - wages,
  };
}

export function isQuietQuitting(game: GameModel, r: Rates = rates(game)): boolean {
  return game.cash <= 0 && r.net_full < 0;
}

/** §4.4: bring the game up to `now`. Exact, because rates are constant between actions. */
export function settle(game: GameModel, now: number): GameModel {
  return settleWithAway(game, now)[0];
}

/** settle(), plus what it covered: the `away` summary of GET /games/{id} (spec §6). */
export function settleWithAway(game: GameModel, now: number): [GameModel, AwaySummary] {
  const r = rates(game);
  const elapsed = Math.max((now - game.last_settled_at) / 1000, 0);
  const e = Math.min(elapsed, OFFLINE_CAP_SECONDS);
  let dLoc: number;
  let cash: number;
  let ranOutAfter: number | null = null;
  if (r.net_full >= 0 || game.cash + r.net_full * e >= 0) {
    dLoc = r.lps_full * e;
    cash = game.cash + r.net_full * e;
  } else {
    const t0 = Math.max(game.cash, 0) / -r.net_full;
    dLoc = r.lps_full * t0 + r.lps_quiet * (e - t0);
    cash = 0;
    if (game.cash > 0) ranOutAfter = t0;
  }
  const after: GameModel = {
    ...game,
    loc: game.loc + dLoc,
    cash,
    total_loc_earned: game.total_loc_earned + dLoc,
    total_cash_earned: game.total_cash_earned + dLoc * r.billing_rate,
    last_settled_at: Math.max(now, game.last_settled_at), // never backwards (spec §4.4)
  };
  const billed = dLoc * r.billing_rate;
  const cashChange = cash - game.cash;
  const started = !isQuietQuitting(game, r) && isQuietQuitting(after, r);
  // Cash hit exactly 0 at the end of the stretch (the first branch above).
  if (started && ranOutAfter === null) ranOutAfter = e;
  return [
    after,
    {
      elapsed_seconds: elapsed,
      seconds: e,
      capped: elapsed > OFFLINE_CAP_SECONDS,
      loc: dLoc,
      cash_billed: billed,
      wages_paid: Math.max(0, billed - cashChange),
      cash_change: cashChange,
      quiet_quitting_started: started,
      payroll_ran_out_after: ranOutAfter,
    },
  ];
}

export class GameRuleError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 409,
  ) {
    super(message);
  }
}

/** Write code: `clicks` clamped to 0..60. Call after settle(). */
export function writeCode(game: GameModel, clicks: number): GameModel {
  const n = Math.min(Math.max(Math.floor(clicks), 0), MAX_CLICKS_PER_REQUEST);
  const r = rates(game);
  const dLoc = n * r.loc_per_click;
  const dCash = dLoc * r.billing_rate;
  return {
    ...game,
    loc: game.loc + dLoc,
    total_loc_earned: game.total_loc_earned + dLoc,
    cash: game.cash + dCash,
    total_cash_earned: game.total_cash_earned + dCash,
  };
}

export function hire(game: GameModel, tier: Tier, seen?: number): GameModel {
  const owned = game.tiers[tier.id]?.quantity ?? 0;
  checkOwned(seen, owned);
  if (game.stage < tier.unlock_stage)
    throw new GameRuleError("stage_locked", `${tier.name} needs a bigger office.`);
  if (tier.max_quantity !== null && owned >= tier.max_quantity)
    throw new GameRuleError("max_quantity_reached", `There is only one ${tier.name}.`);
  const price = hirePrice(tier, owned);
  if (game.cash < price) throw new GameRuleError("insufficient_cash", "Not enough cash.");
  return {
    ...game,
    cash: game.cash - price,
    tiers: {
      ...game.tiers,
      [tier.id]: {
        name: tier.name,
        quantity: owned + 1,
        lps: tier.lps,
        wage: tier.wage,
        home_stage: tier.home_stage,
        global_mult: tier.global_mult,
      },
    },
  };
}

export function layOff(game: GameModel, tierId: string, seen?: number): GameModel {
  const t = game.tiers[tierId];
  checkOwned(seen, t?.quantity ?? 0);
  if (!t || t.quantity < 1) throw new GameRuleError("not_owned", "Nobody to lay off.");
  return { ...game, tiers: { ...game.tiers, [tierId]: { ...t, quantity: t.quantity - 1 } } };
}

export function buyUpgrade(game: GameModel, upgrade: Upgrade): GameModel {
  if (game.upgrades[upgrade.id]) throw new GameRuleError("already_owned", "Already bought.");
  if (game.stage < upgrade.required_stage)
    throw new GameRuleError("stage_locked", `${upgrade.name} needs a bigger office.`);
  if (game.loc < upgrade.cost_loc) throw new GameRuleError("insufficient_loc", "Not enough LoC.");
  return {
    ...game,
    loc: game.loc - upgrade.cost_loc,
    upgrades: {
      ...game.upgrades,
      [upgrade.id]: {
        name: upgrade.name,
        effect: upgrade.effect,
        target_tier: upgrade.target_tier,
        value: upgrade.value,
      },
    },
  };
}

export function expand(game: GameModel, catalog: Catalog, stage: number): GameModel {
  if (stage !== game.stage + 1)
    throw new GameRuleError(
      "stale_stage",
      stage <= game.stage ? "That stage was already built." : "Build the stages in order.",
    );
  const next = catalog.stages.find((s) => s.number === stage);
  if (!next) throw new GameRuleError("stage_not_found", "Nothing left to build.", 404);
  if (game.cash < next.cost) throw new GameRuleError("insufficient_cash", "Not enough cash.");
  return { ...game, cash: game.cash - next.cost, stage };
}

/** The GameState JSON progression returns (§6), from a settled game. */
export function toGameState(game: GameModel): GameState {
  const r = rates(game);
  const quiet = isQuietQuitting(game, r);
  // Owned tiers with quantity > 0, sorted by tier_id (spec §6); the UI sorts by catalog order.
  const staff: StaffRow[] = Object.entries(game.tiers)
    .filter(([, t]) => t.quantity > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([tier_id, t]) => {
      const tr = r.tiers.find((x) => x.tier_id === tier_id)!;
      const quietFactor = quiet && t.wage > 0 ? QUIET_QUITTING_FACTOR : 1;
      return {
        tier_id,
        name: t.name,
        quantity: t.quantity,
        supervised: tr.supervised,
        loc_per_second: tr.out * quietFactor,
        wages_per_second: tr.wage * r.wage_mult,
      };
    });
  return {
    id: game.id,
    stage: game.stage,
    loc: game.loc,
    cash: game.cash,
    total_loc_earned: game.total_loc_earned,
    total_cash_earned: game.total_cash_earned,
    loc_per_click: r.loc_per_click,
    loc_per_second: quiet ? r.lps_quiet : r.lps_full,
    cash_per_second: quiet ? 0 : r.net_full,
    billing_rate: r.billing_rate,
    wages_per_second: r.wages,
    remote_efficiency: r.remote_efficiency,
    quiet_quitting: quiet,
    payroll_runs_out_in: !quiet && r.net_full < 0 ? game.cash / -r.net_full : null,
    staff,
    upgrades: Object.keys(game.upgrades),
    server_time: new Date(game.last_settled_at).toISOString(),
  };
}
