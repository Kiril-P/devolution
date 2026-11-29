// Custom apps (docs/game-design-v3.md §6): cost, bugs, appeal, review and the revenue
// curve. Pure functions; tycoon.ts applies them to the save.

import type {
  AppSpec,
  Breakdown,
  Content,
  Feature,
  Model,
  PublishedApp,
  Save,
  Tier,
} from "./model";
import {
  competition,
  curveAt,
  eventMults,
  platformReach,
  seasonal,
  shareVs,
  trendFactor,
} from "./market";
import { hash, roll, signed } from "./rng";
import {
  effects,
  isAvailable,
  levelOf,
  monthIndex,
  monthOfYear,
  rateAt,
  studioCapacity,
  systemLevel,
  teamBugRate,
  yearAt,
} from "./rules";

export const SIZES: Tier[] = ["small", "medium", "large"];
export const MODELS: Model[] = ["paid", "subscription", "ads"];

export function baseLoc(c: Content, size: Tier, day: number): number {
  const years = yearAt(c, day) - c.balance.start_year;
  return c.balance.apps[size].loc * Math.pow(c.balance.app_loc_growth, years);
}

/**
 * The base size of an app started now: the size for its year, or `target_seconds` of the
 * whole studio's output if that's more. Apps grow with the studio like contracts do, so
 * a big team's app takes real time and earns like one (revenue follows the code). Bugs
 * don't grow with it. Fixed on the project when it starts (`Project.base_loc`).
 */
export function appBase(c: Content, save: Save, size: Tier, day = save.day): number {
  const target = c.balance.apps[size].target_seconds ?? 0;
  return Math.max(baseLoc(c, size, day), studioCapacity(c, save) * target);
}

/**
 * Total LOC: base, plus every platform after the first, plus every feature. The priciest
 * platform counts as the first, so the order you pick platforms in doesn't matter.
 */
export function appLoc(
  c: Content,
  save: Save,
  spec: AppSpec,
  day = save.day,
  base = appBase(c, save, spec.size, day),
): number {
  const cap = effects(c, save).platformLoc;
  const extras = spec.platforms.map((id) =>
    Math.min(cap, c.platforms.find((p) => p.id === id)?.loc ?? 0.35),
  );
  const platforms = extras.length > 1 ? extras.reduce((s, x) => s + x, 0) - Math.max(...extras) : 0;
  return Math.round(base * (1 + platforms + featureLoc(c, spec.features)));
}

/**
 * What a line of feature code earns, as a multiple of a line of the base app. Above 1, so
 * a Neutral, Good or Great feature pays back more than the code it adds, with fit (`FIT`)
 * on top. A Bad-fit feature's code earns nothing. Mirrored in saves.py.
 */
export const FEATURE_PAYBACK = 1.25;

/** The features' code as a share of the base app (0.06 = +6% code). */
export const featureLoc = (c: Content, features: string[]) =>
  features.reduce((s, id) => s + (c.features.find((f) => f.id === id)?.loc ?? 0), 0);

/** The share of revenue one feature's code adds to this genre and topic: 0 for a Bad fit. */
export function featurePayback(c: Content, featureId: string, genre: string, topic: string) {
  const fit = fitOf(c, featureId, genre, topic);
  if (!fit || fit === "bad") return 0;
  return FEATURE_PAYBACK * (c.features.find((f) => f.id === featureId)?.loc ?? 0);
}

/** Lifetime revenue from the code itself: 1 for the base app, plus what the features add. */
export const codeValue = (c: Content, spec: Pick<AppSpec, "features" | "genre" | "topic">) =>
  1 + spec.features.reduce((s, id) => s + featurePayback(c, id, spec.genre, spec.topic), 0);

/** Bugs before the team and DevOps multipliers, as a [low, high] range. */
export function rawBugRange(c: Content, spec: AppSpec): [number, number] {
  const sz = c.balance.apps[spec.size];
  const extra =
    sz.platform_bugs * Math.max(0, spec.platforms.length - 1) +
    spec.features.reduce((s, id) => s + (c.features.find((f) => f.id === id)?.bugs ?? 0), 0);
  return [sz.bugs[0] + extra, sz.bugs[1] + extra];
}

export function bugMultiplier(c: Content, save: Save): number {
  return teamBugRate(c, save) * effects(c, save).bugMult;
}

export function appBugs(c: Content, save: Save, spec: AppSpec, projectId: string): number {
  const [lo, hi] = rawBugRange(c, spec);
  const raw = roll(lo, hi, save.seed, "app-bugs", projectId);
  return Math.max(1, Math.round(raw * bugMultiplier(c, save)));
}

/** Why this spec can't be started, or null. */
export function specProblem(c: Content, save: Save, spec: AppSpec): string | null {
  const sz = c.balance.apps[spec.size];
  if (!sz) return "Pick a size.";
  if (levelOf(c, save.xp) < sz.level)
    return `${cap(spec.size)} apps need studio level ${sz.level}.`;
  if (!isAvailable(c, save, "genre", spec.genre)) return "Pick a genre you own.";
  if (!isAvailable(c, save, "topic", spec.topic)) return "Pick a topic you own.";
  if (spec.platforms.length === 0) return "Pick at least one platform.";
  if (new Set(spec.platforms).size !== spec.platforms.length) return "A platform is listed twice.";
  for (const id of spec.platforms) {
    if (!isAvailable(c, save, "platform", id)) return "Pick platforms you own.";
    const p = c.platforms.find((x) => x.id === id)!;
    if (p.genres.length > 0 && !p.genres.includes(spec.genre))
      return `${p.name} doesn't take that genre.`;
  }
  if (spec.features.length > sz.slots) return `${cap(spec.size)} apps fit ${sz.slots} features.`;
  if (new Set(spec.features).size !== spec.features.length) return "A feature is listed twice.";
  for (const id of spec.features)
    if (!isAvailable(c, save, "feature", id)) return "Pick features you own.";
  if (!MODELS.includes(spec.model)) return "Pick a business model.";
  if (spec.sequel_of) {
    const orig = save.apps.find((a) => a.id === spec.sequel_of);
    if (!orig) return "That app doesn't exist.";
    if (orig.spec.genre !== spec.genre || orig.spec.topic !== spec.topic)
      return "A sequel keeps the genre and topic.";
    const need = systemLevel(c, "sequels");
    if (levelOf(c, save.xp) < need) return `Sequels need studio level ${need}.`;
  }
  return null;
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Appeal a feature adds, by fit. Great and Good pay back more than the code they add
 * (+3-18%); a neutral feature adds nothing, and the wizard says so. Mirrored in saves.py.
 */
export const FIT = { great: 0.12, good: 0.06, neutral: 0, bad: -0.08 } as const;
export type Fit = keyof typeof FIT;

export function fitOf(c: Content, featureId: string, genre: string, topic: string): Fit | null {
  const f = c.features.find((x) => x.id === featureId);
  if (!f) return null;
  if (f.great.includes(genre) || f.great_topics.includes(topic)) return "great";
  if (f.bad.includes(genre)) return "bad";
  if (f.good === "all" || f.good.includes(genre)) return "good";
  return "neutral";
}

/** One feature's appeal for this genre and topic. */
export function featureFit(c: Content, featureId: string, genre: string, topic: string): number {
  const fit = fitOf(c, featureId, genre, topic);
  return fit ? FIT[fit] : 0;
}

export function modelFit(c: Content, spec: AppSpec, year: number): number {
  const g = c.genres.find((x) => x.id === spec.genre);
  const t = c.topics.find((x) => x.id === spec.topic);
  let f = g?.models[spec.model] ?? 1;
  if (spec.model === "subscription") f *= year < 2008 ? 0.75 : year >= 2012 ? 1.1 : 1;
  if (spec.model === "ads") f *= (t?.ads_penalty ? 0.65 : 1) * (year < 2004 ? 0.85 : 1);
  return f;
}

export function synergyOf(c: Content, genre: string, topic: string): number {
  return c.genres.find((g) => g.id === genre)?.synergy[topic] ?? 1;
}

/** Whether the player knows this pair's synergy: published it, or researched the genre. */
export const synergyKnown = (save: Save, genre: string, topic: string) =>
  save.researched.includes(genre) || save.known_pairs.includes(`${genre}:${topic}`);

/** Must-have features this app leaves out: each costs `missing_expected` (design §6.5). */
export function missingMustHaves(c: Content, spec: AppSpec, year: number): Feature[] {
  return c.features.filter(
    (f) =>
      f.expected_from !== null &&
      year >= f.expected_from &&
      (f.expected_genres.length === 0 || f.expected_genres.includes(spec.genre)) &&
      !spec.features.includes(f.id),
  );
}

export function reachOf(c: Content, spec: AppSpec, year: number): number {
  return spec.platforms.reduce((s, id) => s + platformReach(c, id, year, spec.genre), 0);
}

export interface Quote {
  /** Sales multiplier from rivals and your own apps in the same genre, at launch. */
  competition: number;
  loc: number;
  /** Lifetime multiplier from the features' code (`codeValue`): 1 with no features. */
  code: number;
  bugRange: [number, number];
  breakdown: Breakdown;
  appeal: number;
  review: number;
  reach: number;
  lifetime: number;
  lifespanDays: [number, number];
}

/**
 * Everything the publish screen shows, for `openBugs` bugs left at launch. `base` is the
 * app's base size: a project's `base_loc`, or by default what an app started now gets.
 */
export function quote(
  c: Content,
  save: Save,
  spec: AppSpec,
  openBugs = 0,
  day = save.day,
  base = appBase(c, save, spec.size, day),
): Quote {
  const b = c.balance;
  const year = yearAt(c, day);
  const g = c.genres.find((x) => x.id === spec.genre);
  const t = c.topics.find((x) => x.id === spec.topic);
  const e = effects(c, save);
  const mobileMissing =
    Boolean(g?.mobile) &&
    year >= b.mobile_from &&
    !spec.platforms.some((id) => c.platforms.find((p) => p.id === id)?.mobile);
  const expected = Math.pow(b.missing_expected, missingMustHaves(c, spec, year).length);
  let sequel = 1;
  if (spec.sequel_of) {
    const orig = save.apps.find((a) => a.id === spec.sequel_of);
    if (orig) {
      if (orig.review >= 7) sequel *= b.sequel_bonus;
      if (day - orig.launch_day < b.sequel_rush_months * b.days_per_month)
        sequel *= b.sequel_rush_penalty;
    }
  }
  const breakdown: Breakdown = {
    synergy: synergyOf(c, spec.genre, spec.topic),
    features: 1 + spec.features.reduce((s, id) => s + featureFit(c, id, spec.genre, spec.topic), 0),
    model: modelFit(c, spec, year),
    popularity:
      (g ? curveAt(g.popularity, year) : 1) *
      (t ? curveAt(t.popularity, year) : 1) *
      eventMults(c, year, spec.genre, spec.topic).demand,
    trend: trendFactor(c, save, spec.genre, spec.topic, spec.features, day),
    bugs: Math.max(b.bug_sales_floor, Math.pow(b.bug_sales, openBugs)),
    mobile: mobileMissing ? b.mobile_penalty : 1,
    expected,
    sequel,
    reach: reachOf(c, spec, year),
  };
  const studio = save.achievements.includes("killer-app") ? 1.05 : 1;
  const appeal =
    breakdown.synergy *
    breakdown.features *
    breakdown.model *
    breakdown.popularity *
    breakdown.trend *
    breakdown.bugs *
    breakdown.mobile *
    breakdown.expected *
    breakdown.sequel *
    studio;
  const review = reviewOf(c, appeal, openBugs);
  const sz = b.apps[spec.size];
  const code = codeValue(c, spec);
  const lifetime =
    base *
    code *
    rateAt(c, day) *
    sz.roi *
    appeal *
    breakdown.reach *
    modelLifetime(c, spec.model) *
    e.revenueMult;
  const stretch =
    (1 + 0.25 * Math.min(1, Math.max(0, (review - 5) / 5))) *
    Math.max(0.5, 1 - b.bug_lifespan * openBugs) *
    e.lifespanMult;
  const [m0, m1] = sz.lifespan_months;
  return {
    competition:
      competition(c, spec.genre, spec.topic, review, year, year) *
      cannibalization(c, save, { id: null, spec, review, launch_day: day }, day),
    loc: appLoc(c, save, spec, day, base),
    code,
    bugRange: rawBugRange(c, spec).map((n) =>
      Math.max(1, Math.round(n * bugMultiplier(c, save))),
    ) as [number, number],
    breakdown,
    appeal,
    review,
    reach: breakdown.reach,
    lifetime,
    lifespanDays: [m0 * b.days_per_month * stretch, m1 * b.days_per_month * stretch],
  };
}

export function reviewOf(c: Content, appeal: number, openBugs: number): number {
  const r = 5 + 2.5 * Math.log2(Math.max(1e-6, appeal)) - c.balance.bug_review * openBugs;
  return Math.round(Math.min(10, Math.max(1, r)) * 10) / 10;
}

/** The app as published: lifespan rolled within the quote's range. */
export function publish(
  c: Content,
  save: Save,
  id: string,
  name: string,
  spec: AppSpec,
  openBugs: number,
  base = baseLoc(c, spec.size, save.day),
): PublishedApp {
  const q = quote(c, save, spec, openBugs, save.day, base);
  const [lo, hi] = q.lifespanDays;
  return {
    id,
    name,
    spec,
    launch_day: save.day,
    lifespan_days: lo + (hi - lo) * hash(save.seed, "lifespan", id),
    lifetime: q.lifetime,
    base_loc: base,
    appeal: q.appeal,
    review: q.review,
    open_bugs: openBugs,
    earned: 0,
    rate: 0,
    breakdown: q.breakdown,
    rivals_seen: [],
  };
}

// ---------------------------------------------------------------- revenue curve

/**
 * Paid sales after launch week fall as exp(-u / PAID_TAU) over the lifespan fraction u: at
 * 0.07 a paid app has earned 76% of its after-launch revenue by a tenth of its life and 99%
 * by a third (playtest 2026-11-28: "lower revenue much faster").
 */
export const PAID_TAU = 0.07;
const PAID_NORM = 1 - Math.exp(-1 / PAID_TAU);

/** Lifetime revenue of this model against the same app sold another way (`paid_lifetime`). */
export const modelLifetime = (c: Content, model: Model): number =>
  model === "paid" ? (c.balance.paid_lifetime ?? 1) : 1;

/** Share of the after-launch revenue earned by lifespan fraction u (0..1). */
export function curveShare(model: Model, u: number, start = 0.3): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  if (model === "paid") return (1 - Math.exp(-u / PAID_TAU)) / PAID_NORM;
  const area = 0.125 * (1 + start) + 0.6;
  let a: number;
  if (u <= 0.25) a = start * u + ((1 - start) * u * u) / 0.5;
  else if (u <= 0.7) a = 0.125 * (1 + start) + (u - 0.25);
  else a = 0.125 * (1 + start) + 0.45 + (u - 0.7) - ((u - 0.7) * (u - 0.7)) / 0.6;
  return a / area;
}

/** The part of lifetime revenue that belongs to launch week (paid apps only). */
export const launchLump = (c: Content, app: PublishedApp) =>
  app.spec.model === "paid" ? app.lifetime * c.balance.paid_launch_share : 0;

/** What launch week actually pays: the lump, shared with whoever is already on the market. */
export function launchPay(c: Content, save: Save, app: PublishedApp): number {
  const year = yearAt(c, app.launch_day);
  return (
    launchLump(c, app) *
    competition(c, app.spec.genre, app.spec.topic, app.review, year, year) *
    cannibalization(c, save, app, app.launch_day)
  );
}

/**
 * Your own apps in the same genre, launched within a year of this one and still on sale,
 * take its users the way a rival does (half in another topic). They only ever take: a
 * player's users moving between their own apps aren't new users.
 */
export function cannibalization(
  c: Content,
  save: Save,
  app: { id: string | null; spec: AppSpec; review: number; launch_day: number },
  day: number,
): number {
  const year = c.balance.days_per_month * 12;
  let f = 1;
  for (const o of save.apps) {
    if (o.id === app.id || o.spec.genre !== app.spec.genre) continue;
    if (o.launch_day > day || day >= o.launch_day + o.lifespan_days) continue;
    if (Math.abs(o.launch_day - app.launch_day) > year) continue;
    const direct = Math.min(1, Math.max(0.3, 2 * shareVs(app.review, o.review)));
    f *= o.spec.topic === app.spec.topic ? direct : 1 + (direct - 1) / 2;
  }
  return f;
}

/** The share of launch reach still on sale: retired platforms (Windows Phone) lose theirs. */
export function liveReach(c: Content, app: PublishedApp, day: number): number {
  const launch = yearAt(c, app.launch_day);
  const now = yearAt(c, day);
  let all = 0;
  let live = 0;
  for (const id of app.spec.platforms) {
    const r = platformReach(c, id, launch, app.spec.genre);
    all += r;
    const p = c.platforms.find((x) => x.id === id);
    if (p && (p.until === null || now < p.until)) live += r;
  }
  return all > 0 ? live / all : 1;
}

/** Seasons and noise for this app this month (1 = normal). */
export function swing(c: Content, save: Save, app: PublishedApp, day: number): number {
  const g = c.genres.find((x) => x.id === app.spec.genre);
  const t = c.topics.find((x) => x.id === app.spec.topic);
  return (
    1 +
    seasonal(g, t, monthOfYear(c, day)) +
    c.balance.noise * signed(save.seed, "swing", app.id, monthIndex(c, day))
  );
}

/** Revenue this app earns between two days (after launch). */
export function earnedBetween(
  c: Content,
  save: Save,
  app: PublishedApp,
  d0: number,
  d1: number,
): number {
  const u0 = (d0 - app.launch_day) / app.lifespan_days;
  const u1 = (d1 - app.launch_day) / app.lifespan_days;
  if (u0 >= 1 || u1 <= 0) return 0;
  const start = app.spec.sequel_of ? c.balance.sequel_start_users : 0.3;
  const rest = app.lifetime - launchLump(c, app);
  const share =
    curveShare(app.spec.model, u1, start) - curveShare(app.spec.model, Math.max(0, u0), start);
  // Market conditions at the middle of the interval, so how time is split into ticks
  // doesn't change what an app earns.
  const mid = (d0 + d1) / 2;
  const year = yearAt(c, mid);
  const launchYear = yearAt(c, app.launch_day);
  return (
    rest *
    share *
    swing(c, save, app, mid) *
    competition(c, app.spec.genre, app.spec.topic, app.review, launchYear, year) *
    cannibalization(c, save, app, mid) *
    liveReach(c, app, mid) *
    eventMults(c, year).revenue
  );
}

export type AppStatus = "launch" | "growing" | "peak" | "declining" | "sunset";

/** The player's apps on the go: in development, plus released and still selling (not sunset). */
export function appsGoing(save: Save): number {
  const building = save.projects.filter((p) => p.kind === "app").length;
  const selling = save.apps.filter((a) => appStatus(a, save.day) !== "sunset").length;
  return building + selling;
}

export function appStatus(app: PublishedApp, day: number): AppStatus {
  const u = (day - app.launch_day) / app.lifespan_days;
  if (u >= 1) return "sunset";
  if (u < 0.05) return "launch";
  if (u < 0.25) return app.spec.model === "paid" ? "declining" : "growing";
  if (u < 0.7) return app.spec.model === "paid" ? "declining" : "peak";
  return "declining";
}
