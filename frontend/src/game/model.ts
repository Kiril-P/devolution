// The shapes of the v3 game (docs/game-design-v3.md): definitions (Content, served by
// catalog) and one player's save (Save, stored by progression). Both are plain JSON, so
// the browser, catalog and progression's validator read exactly the same data.

// ---------------------------------------------------------------- definitions

export type Tier = "small" | "medium" | "large";
export type Model = "paid" | "subscription" | "ads";
export type UpgradeCategory = "rnd" | "training" | "devops" | "office";
/** The parts of the game that open with the studio level (Balance.system_levels). */
export type GameSystem = "rnd" | "market" | "devops" | "training" | "sequels";
export type UpgradeEffect =
  | "click_add"
  | "click_mult"
  | "click_team"
  | "role_mult"
  | "team_mult"
  | "bug_mult"
  | "revenue_mult"
  | "lifespan_mult"
  | "autofix_unlock"
  | "autofix_mult"
  | "slot_add"
  | "platform_loc";

/** Every tuning number that is not part of one definition. Catalog serves it as one row. */
export interface Balance {
  start_cash: number;
  start_year: number;
  /** Real seconds per in-game day. */
  seconds_per_day: number;
  days_per_month: number;
  click_loc: number;
  /** Clicks per second assumed when contracts size themselves to the studio. */
  assumed_clicks: number;
  /** $ per LOC in the start year, and its yearly growth. */
  rate: number;
  rate_growth: number;
  hire_growth: number;
  strike_factor: number;
  board_size: number;
  board_size_big: number;
  offer_every_days: number;
  offer_life_days: number;
  late_pay: number;
  bug_pay_penalty: number;
  bug_pay_floor: number;
  bug_sales: number;
  bug_sales_floor: number;
  bug_review: number;
  bug_lifespan: number;
  quiz_seconds: number;
  quiz_lock_seconds: number;
  autofix_floor: number;
  /** Output share of someone with no desk in the office (works from home). */
  remote_output: number;
  devops_bug_floor: number;
  app_loc_growth: number;
  /** Share of a paid app's lifetime revenue that comes in launch week. */
  paid_launch_share: number;
  /**
   * A paid app's lifetime revenue against the same app sold another way: a big launch that
   * fades fast, but less in total (playtest 2026-11-28: "Paid Upfront is too OP"). Missing in
   * content from before catalog migration 0011 (a cached copy): read as 1.
   */
  paid_lifetime?: number;
  noise: number;
  trend_bonus: number;
  trend_both_bonus: number;
  saturated: number;
  saturation_launches: number;
  missing_expected: number;
  mobile_penalty: number;
  /** Mobile-first genres need a mobile platform from this year. */
  mobile_from: number;
  sequel_bonus: number;
  sequel_rush_penalty: number;
  sequel_rush_months: number;
  /** Subscription and ad sequels start at this share of peak users (new apps: 0.3). */
  sequel_start_users: number;
  research_cost: number;
  /** XP needed for level L is xp_base × (L − 1) ^ xp_power. */
  xp_base: number;
  xp_power: number;
  max_level: number;
  rnd_discount_per_level: number;
  /**
   * Studio level at which each part of the game opens (docs/game-design-v3.md §6.8).
   * Apps open at `apps.small.level`; contracts, Team and office upgrades are open from the start.
   */
  system_levels: Record<GameSystem, number>;
  /** What the studio is called at each level, from level 1; later levels keep the last one. */
  level_titles: string[];
  contracts: Record<
    Tier,
    {
      target_seconds: number;
      floor_loc: number;
      premium: number;
      bugs: [number, number];
      xp: number;
      level: number;
    }
  >;
  apps: Record<
    Tier,
    {
      loc: number;
      slots: number;
      bugs: [number, number];
      platform_bugs: number;
      lifespan_months: [number, number];
      roi: number;
      level: number;
      xp: number;
      /**
       * Real seconds of the whole studio's output (`studioCapacity`) the base app takes at
       * least, so apps grow with the studio like contracts do (playtest 2026-11-28: "I
       * developed apps way too fast but they didn't earn a lot"). Missing in content from
       * before catalog migration 0012 (a cached copy): read as 0, the fixed size.
       */
      target_seconds?: number;
    }
  >;
}

export interface Role {
  id: string;
  name: string;
  description: string;
  order: number;
  hire: number;
  salary: number;
  lps: number;
  /** Multiplies a project's bug count (LOC-weighted over the team). */
  bug_rate: number;
  /** Seconds this role needs per bug once QA Automation is on; null = never fixes bugs. */
  fix_seconds: number | null;
  year: number;
  level: number;
  /** An upgrade that must be owned before hiring. */
  requires: string | null;
  max: number | null;
  /** The first one adds a project slot. */
  extra_slot: boolean;
  /** Sprite set used in the room (frontend/src/assets/tiers/<art>). */
  art: string | null;
}

export interface Office {
  id: string;
  number: number;
  name: string;
  description: string;
  cost: number;
  year: number;
  level: number;
  /** People who work in the office at full output. */
  desks: number;
  /** People who can work from home on top of the desks, at `remote_output`. */
  remote: number;
  slots: number;
}

export interface Upgrade {
  id: string;
  name: string;
  description: string;
  category: UpgradeCategory;
  order: number;
  cost: number;
  year: number;
  level: number;
  requires: string | null;
  /** Training: owning this many of `target` unlocks it. */
  role_count: number | null;
  effect: UpgradeEffect;
  target: string | null;
  value: number;
  /** Room prop it shows (frontend/src/assets/props/props.json), if any. */
  prop: string | null;
}

/** Something the player can unlock with R&D: a genre, topic, platform or feature. */
interface Unlockable {
  id: string;
  name: string;
  description: string;
  order: number;
  /** Unlocked from the start. */
  start: boolean;
  cost: number;
  year: number;
  /** Studio level needed to buy it with R&D (start items: 1). */
  level: number;
}

/** Popularity at 2000, 2005, 2010, 2015, 2020, 2025 (interpolated, flat afterwards). */
export type Curve = [number, number, number, number, number, number];

export interface Genre extends Unlockable {
  popularity: Curve;
  /** Fit of each model; 1 = neutral. */
  models: Record<Model, number>;
  /** Synergy with every topic id; 1 = neutral. */
  synergy: Record<string, number>;
  /** Sells badly without a mobile platform after mobile_from. */
  mobile: boolean;
  /** Month of the year (1-12) → sales bonus, e.g. {"12": 0.4}. */
  seasonal: Record<string, number>;
}

export interface Topic extends Unlockable {
  popularity: Curve;
  /** Ads perform poorly on sensitive topics. */
  ads_penalty: boolean;
  seasonal: Record<string, number>;
}

export interface Platform extends Unlockable {
  until: number | null;
  /** Extra LOC when this is not the app's only platform, as a share of base LOC. */
  loc: number;
  /** [year, reach] points, interpolated; 0 outside them. */
  reach: [number, number][];
  /** Only these genres may ship here (empty = any). */
  genres: string[];
  /** Genre id → reach multiplier on this platform. */
  boost: Record<string, number>;
  mobile: boolean;
}

export interface Feature extends Unlockable {
  /** LOC added, as a share of the app's base LOC. */
  loc: number;
  bugs: number;
  great: string[];
  good: string[] | "all";
  bad: string[];
  great_topics: string[];
  /** From this year, apps without it lose `missing_expected` (genres: empty = all). */
  expected_from: number | null;
  expected_genres: string[];
  /** Trending feature years (extra appeal while the trend lasts). */
  trend: [number, number] | null;
}

export interface ContractTemplate {
  id: string;
  tier: Tier;
  title: string;
  client: string;
  year: number;
  until: number | null;
  /** The tutorial job: never in the random pool. */
  scripted: boolean;
}

export interface Rival {
  id: string;
  name: string;
  parody: string;
  /** Launch date as a year fraction (2004 + 1/12 ≈ February 2004). */
  date: number;
  genre: string;
  topic: string;
  quality: number;
}

export interface MarketEvent {
  id: string;
  name: string;
  text: string;
  start: number;
  end: number;
  contracts: number;
  revenue: number;
  genres: Record<string, number>;
  topics: Record<string, number>;
}

export type ChallengeKind = "fix" | "safe" | "output";

export interface Challenge {
  id: string;
  kind: ChallengeKind;
  /** Era the snippet belongs to (earliest year it is drawn). */
  year: number;
  until: number | null;
  language: string;
  prompt: string;
  code: string;
  options: [string, string, string];
  answer: 0 | 1 | 2;
  explain: string;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  order: number;
}

export interface Content {
  balance: Balance;
  roles: Role[];
  offices: Office[];
  upgrades: Upgrade[];
  genres: Genre[];
  topics: Topic[];
  platforms: Platform[];
  features: Feature[];
  contracts: ContractTemplate[];
  rivals: Rival[];
  events: MarketEvent[];
  challenges: Challenge[];
  achievements: Achievement[];
}

// ---------------------------------------------------------------- one player's save

export interface AppSpec {
  size: Tier;
  genre: string;
  topic: string;
  platforms: string[];
  features: string[];
  model: Model;
  /** Id of the published app this is a sequel of. */
  sequel_of: string | null;
}

export interface Offer {
  id: string;
  template: string;
  tier: Tier;
  title: string;
  client: string;
  loc: number;
  bugs: number;
  payout: number;
  offered_day: number;
  expires_day: number;
  deadline_days: number;
}

export interface Project {
  id: string;
  kind: "contract" | "app";
  name: string;
  loc: number;
  done: number;
  bugs: number;
  fixed: number;
  start_day: number;
  /** No manual fix attempt on this project until this day (after a wrong answer). */
  locked_until: number;
  /** 0 Pause, 1 Low, 2 Normal, 3 High: this project's weight in the split of new code. */
  priority: number;
  contract: { offer: Offer; deadline_day: number } | null;
  app: AppSpec | null;
  /** An app's base size in LOC, fixed when it starts (apps.ts `appBase`). Not in older saves. */
  base_loc?: number;
}

/** The numbers fixed at publish, shown in the app's breakdown. */
export interface Breakdown {
  synergy: number;
  features: number;
  model: number;
  popularity: number;
  trend: number;
  bugs: number;
  mobile: number;
  expected: number;
  sequel: number;
  reach: number;
}

export interface PublishedApp {
  id: string;
  name: string;
  spec: AppSpec;
  launch_day: number;
  lifespan_days: number;
  /** Lifetime revenue before market swings and competition. */
  lifetime: number;
  /** The base size its revenue was worked out from (its project's `base_loc`). Not in older saves. */
  base_loc?: number;
  appeal: number;
  review: number;
  open_bugs: number;
  earned: number;
  /** Income per day at the last tick (for the portfolio). */
  rate: number;
  breakdown: Breakdown;
  /** Rivals already announced against this app (for headlines). */
  rivals_seen: string[];
}

export interface News {
  day: number;
  tone: "good" | "bad" | "info" | "great";
  text: string;
}

export interface Stats {
  clicks: number;
  loc_written: number;
  earned: number;
  contracts_done: number;
  apps_shipped: number;
  bugs_by_hand: number;
  bugs_auto: number;
  clean_ships: number;
  subscription_earned: number;
  ads_earned: number;
  best_review: number;
  rivals_beaten: number;
  quiz_streak: number;
}

export interface Save {
  version: 3;
  id: string;
  seed: number;
  /** In-game days since 1 January of balance.start_year (fractional). */
  day: number;
  paused: boolean;
  cash: number;
  /** Lines of code banked while no project needed them. */
  bank: number;
  xp: number;
  office: number;
  staff: Record<string, number>;
  upgrades: string[];
  /** "genre:<id>", "topic:<id>", "platform:<id>", "feature:<id>" bought with R&D. */
  unlocked: string[];
  /** Genres whose synergy row is known. */
  researched: string[];
  /** "genre:topic" pairs the player has published (their synergy is known). */
  known_pairs: string[];
  offers: Offer[];
  next_offer_day: number;
  projects: Project[];
  /** Unused since per-project priority; kept (always null) because saves carry the key. */
  focus: string | null;
  apps: PublishedApp[];
  achievements: string[];
  /** Months already paid (payroll runs when the month index passes this). */
  paid_month: number;
  strike: boolean;
  /**
   * Bug duty (Team window): the share of every role that fixes bugs instead of writing code
   * while bugs are open, one of BUG_DUTY_LEVELS (rules.ts). 0 in saves from before it.
   */
  bug_duty: number;
  /** Seconds banked toward the next bug fix by the team (QA Automation and bug duty). */
  autofix: number;
  /** Next id number for offers, projects and apps. */
  serial: number;
  /** The scripted first contract was offered. */
  tutorial_offered: boolean;
  /** Ids of rivals and events already announced. */
  announced: string[];
  news: News[];
  stats: Stats;
}
