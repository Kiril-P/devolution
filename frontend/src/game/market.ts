// The market over time (docs/game-design-v3.md §6.3, §8): popularity curves, macro
// events, seasons, trends, saturation and rivals. Pure functions of the day.

import type { Content, Curve, Feature, Genre, MarketEvent, Rival, Save, Topic } from "./model";
import { signed } from "./rng";
import { isAvailable, monthIndex, monthOfYear, yearAt } from "./rules";

const CURVE_YEARS = [2000, 2005, 2010, 2015, 2020, 2025];

export function curveAt(curve: Curve, year: number): number {
  if (year <= CURVE_YEARS[0]) return curve[0];
  for (let i = 1; i < CURVE_YEARS.length; i++) {
    if (year <= CURVE_YEARS[i]) {
      const t = (year - CURVE_YEARS[i - 1]) / (CURVE_YEARS[i] - CURVE_YEARS[i - 1]);
      return curve[i - 1] + (curve[i] - curve[i - 1]) * t;
    }
  }
  return curve[curve.length - 1];
}

/** Linear between [year, value] points; 0 before the first. Flat after the last. */
export function pointsAt(points: [number, number][], year: number): number {
  if (points.length === 0 || year < points[0][0]) return 0;
  for (let i = 1; i < points.length; i++) {
    const [y0, v0] = points[i - 1];
    const [y1, v1] = points[i];
    if (year <= y1) return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
  }
  return points[points.length - 1][1];
}

/**
 * A platform's reach this year. Unlocked before its release year (the studio level gates it,
 * not the date), it reaches as many people as at release: early adopters.
 */
export function platformReach(c: Content, id: string, year: number, genre?: string): number {
  const p = c.platforms.find((x) => x.id === id);
  if (!p || (p.until != null && year >= p.until)) return 0;
  const at = Math.max(year, p.year, p.reach[0]?.[0] ?? year);
  return pointsAt(p.reach, at) * (genre ? (p.boost[genre] ?? 1) : 1);
}

export const activeEvents = (c: Content, year: number): MarketEvent[] =>
  c.events.filter((e) => year >= e.start && year < e.end);

export function eventMults(c: Content, year: number, genre?: string, topic?: string) {
  let contracts = 1;
  let revenue = 1;
  let demand = 1;
  for (const e of activeEvents(c, year)) {
    contracts *= e.contracts;
    revenue *= e.revenue;
    if (genre) demand *= e.genres[genre] ?? 1;
    if (topic) demand *= e.topics[topic] ?? 1;
  }
  return { contracts, revenue, demand };
}

export const seasonal = (g: Genre | undefined, t: Topic | undefined, month: number) =>
  (g?.seasonal[String(month)] ?? 0) + (t?.seasonal[String(month)] ?? 0);

/** How much the market wants this genre right now: popularity × events × season. */
export function genreHeat(c: Content, g: Genre, day: number): number {
  const year = yearAt(c, day);
  return (
    curveAt(g.popularity, year) *
    eventMults(c, year, g.id).demand *
    (1 + seasonal(g, undefined, monthOfYear(c, day)))
  );
}

export function topicHeat(c: Content, t: Topic, day: number): number {
  const year = yearAt(c, day);
  return (
    curveAt(t.popularity, year) *
    eventMults(c, year, undefined, t.id).demand *
    (1 + seasonal(undefined, t, monthOfYear(c, day)))
  );
}

/**
 * The 2 hottest genres and topics this month (any that exist this year, owned or not).
 * Measured on the 1st, so the ranking only changes when the month does.
 */
export function trending(c: Content, save: Save, day = save.day) {
  const month = monthIndex(c, day);
  day = month * c.balance.days_per_month;
  const year = yearAt(c, day);
  const top = <T extends { id: string; year: number }>(items: T[], heat: (x: T) => number) =>
    items
      .filter((x) => x.year <= year)
      .map((x) => ({
        id: x.id,
        score: heat(x) * (1 + 0.25 * signed(save.seed, "trend", x.id, month)),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((x) => x.id);
  return {
    genres: top(c.genres, (g) => genreHeat(c, g, day)),
    topics: top(c.topics, (t) => topicHeat(c, t, day)),
  };
}

/** Rivals launched in the last 12 months plus your own apps, in this genre. */
export function launchesIn(c: Content, save: Save, genre: string, day = save.day): number {
  const year = yearAt(c, day);
  const rivals = c.rivals.filter(
    (r) => r.genre === genre && r.date <= year && r.date > year - 1,
  ).length;
  const yours = save.apps.filter(
    (a) => a.spec.genre === genre && a.launch_day <= day && yearAt(c, a.launch_day) > year - 1,
  ).length;
  return rivals + yours;
}

export const isSaturated = (c: Content, save: Save, genre: string, day = save.day) =>
  launchesIn(c, save, genre, day) >= c.balance.saturation_launches;

export function isDeclining(c: Content, g: Genre, day: number): boolean {
  const year = yearAt(c, day);
  const now = curveAt(g.popularity, year);
  const one = curveAt(g.popularity, year - 1);
  const two = curveAt(g.popularity, year - 2);
  return now < one - 1e-9 && one < two - 1e-9;
}

/** The trend part of appeal: hot genre/topic, crowded genre, trending features. */
export function trendFactor(
  c: Content,
  save: Save,
  genre: string,
  topic: string,
  features: string[],
  day = save.day,
): number {
  const t = trending(c, save, day);
  const g = t.genres.includes(genre);
  const tp = t.topics.includes(topic);
  let f = g && tp ? c.balance.trend_both_bonus : g || tp ? c.balance.trend_bonus : 1;
  if (isSaturated(c, save, genre, day)) f *= c.balance.saturated;
  const year = yearAt(c, day);
  for (const id of features) {
    const tr = c.features.find((x) => x.id === id)?.trend;
    if (tr && year >= tr[0] && year < tr[1]) f *= 1.1;
  }
  return f;
}

/** A rival competes with an app of the same genre launched within a year of it. */
export function rivalsFor(c: Content, genre: string, launchYear: number, year: number): Rival[] {
  return c.rivals.filter(
    (r) => r.genre === genre && r.date <= year && Math.abs(r.date - launchYear) <= 1,
  );
}

/** Your share of the segment against one rival: quality³ / (quality³ + rival³). */
export const shareVs = (review: number, rival: number) => review ** 3 / (review ** 3 + rival ** 3);

/**
 * Sales multiplier from the rivals live against this app: an equal rival leaves you
 * where you were (1.0), a better app takes their users (up to 1.3), a worse one loses
 * its own (down to 0.3). Same genre but another topic counts half.
 */
export function competition(
  c: Content,
  genre: string,
  topic: string,
  review: number,
  launchYear: number,
  year: number,
): number {
  let f = 1;
  for (const r of rivalsFor(c, genre, launchYear, year)) {
    const direct = Math.min(1.3, Math.max(0.3, 2 * shareVs(review, r.quality)));
    f *= r.topic === topic ? direct : 1 + (direct - 1) / 2;
  }
  return f;
}

/** How many years ahead the market panel announces a coming must-have feature. */
export const MUST_HAVE_NOTICE_YEARS = 2;

export interface MustHave {
  feature: Feature;
  /** In force now (apps without it lose `missing_expected`), or still coming. */
  now: boolean;
  owned: boolean;
}

/**
 * The must-haves worth telling the player about: features that are already out (so they
 * can be bought in R&D), expected now or within MUST_HAVE_NOTICE_YEARS, for every app or
 * for a genre the player owns. In force first, then by date.
 */
export function mustHaves(c: Content, save: Save, day = save.day): MustHave[] {
  const year = yearAt(c, day);
  return c.features
    .filter(
      (f) =>
        f.expected_from !== null &&
        year >= f.year &&
        year >= f.expected_from - MUST_HAVE_NOTICE_YEARS &&
        (f.expected_genres.length === 0 ||
          f.expected_genres.some((g) => isAvailable(c, save, "genre", g))),
    )
    .sort((a, b) => a.expected_from! - b.expected_from!)
    .map((f) => ({
      feature: f,
      now: year >= f.expected_from!,
      owned: isAvailable(c, save, "feature", f.id),
    }));
}
