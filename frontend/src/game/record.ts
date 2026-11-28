// The track record in the Stats window: where the money came from, which apps and which
// genres and topics earned it, and how those choices look in today's market. Pure functions
// of the save and the content; nothing here is stored.

import { genreHeat, isDeclining, isSaturated, topicHeat, trending } from "./market";
import type { Breakdown, Content, Genre, Model, PublishedApp, Save, Topic } from "./model";

/** Labels of the appeal factors an app is published with (1 = neutral). */
export const BREAKDOWN: [keyof Breakdown, string][] = [
  ["synergy", "Genre × topic"],
  ["features", "Features"],
  ["model", "Business model"],
  ["popularity", "Market demand"],
  ["trend", "Trends"],
  ["bugs", "Bugs at launch"],
  ["mobile", "Mobile"],
  ["expected", "Must-have features"],
  ["sequel", "Sequel"],
];

/** How a genre or topic you sold in looks this month. */
export type Now = "hot" | "crowded" | "cooling" | "steady";

/** Below this share of its heat at your launches, a genre or topic counts as cooling. */
export const COOLING = 0.85;

export interface Income {
  contracts: number;
  paid: number;
  subscription: number;
  ads: number;
  total: number;
  contractsDone: number;
  /** Average pay per delivered contract; 0 before the first. */
  avgContract: number;
}

export interface BestApp {
  id: string;
  name: string;
  genre: string;
  topic: string;
  model: Model;
  review: number;
  earned: number;
  /** The (at most 2) appeal factors furthest above ×1, biggest first. */
  why: { label: string; mult: number }[];
}

export interface Group {
  id: string;
  name: string;
  apps: number;
  earned: number;
  avgReview: number;
  /** Average heat at your launches, and this month's (1 = average). */
  heatThen: number;
  heatNow: number;
  now: Now;
}

export interface TrackRecord {
  income: Income;
  bestApps: BestApp[];
  byGenre: Group[];
  byTopic: Group[];
  bestCombo: { genre: string; topic: string; apps: number; earned: number } | null;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const earnedBy = (apps: PublishedApp[], model: Model) =>
  sum(apps.filter((a) => a.spec.model === model).map((a) => a.earned));

export function income(save: Save): Income {
  const paid = earnedBy(save.apps, "paid");
  const subscription = earnedBy(save.apps, "subscription");
  const ads = earnedBy(save.apps, "ads");
  // stats.earned is contract pay plus app income; the achievement reward goes to cash only.
  const contracts = Math.max(0, save.stats.earned - paid - subscription - ads);
  const done = save.stats.contracts_done;
  return {
    contracts,
    paid,
    subscription,
    ads,
    total: contracts + paid + subscription + ads,
    contractsDone: done,
    avgContract: done > 0 ? contracts / done : 0,
  };
}

/** The appeal factors that helped an app most. */
export function whyItWorked(app: PublishedApp, n = 2): { label: string; mult: number }[] {
  return BREAKDOWN.map(([k, label]) => ({ label, mult: app.breakdown[k] }))
    .filter((f) => f.mult > 1.005)
    .sort((a, b) => b.mult - a.mult)
    .slice(0, n);
}

function groups<T extends Genre | Topic>(
  save: Save,
  items: T[],
  key: (a: PublishedApp) => string,
  heat: (x: T, day: number) => number,
  now: (x: T, then: number, heatNow: number) => Now,
): Group[] {
  const ids = [...new Set(save.apps.map(key))];
  return ids
    .map((id) => {
      const apps = save.apps.filter((a) => key(a) === id);
      const item = items.find((x) => x.id === id);
      // Catalog may have deleted it since: keep the money, skip the market.
      const heatThen = item ? sum(apps.map((a) => heat(item, a.launch_day))) / apps.length : 1;
      const heatNow = item ? heat(item, save.day) : 1;
      return {
        id,
        name: item?.name ?? id,
        apps: apps.length,
        earned: sum(apps.map((a) => a.earned)),
        avgReview: sum(apps.map((a) => a.review)) / apps.length,
        heatThen,
        heatNow,
        now: item ? now(item, heatThen, heatNow) : ("steady" as Now),
      };
    })
    .sort((a, b) => b.earned - a.earned || a.id.localeCompare(b.id));
}

export function trackRecord(c: Content, save: Save): TrackRecord {
  const hot = trending(c, save);
  const cooling = (then: number, now: number) => now < then * COOLING;

  const byGenre = groups(
    save,
    c.genres,
    (a) => a.spec.genre,
    (g, day) => genreHeat(c, g, day),
    (g, then, now) => {
      if (isSaturated(c, save, g.id)) return "crowded";
      if (hot.genres.includes(g.id)) return "hot";
      if (cooling(then, now) || isDeclining(c, g, save.day)) return "cooling";
      return "steady";
    },
  );
  const byTopic = groups(
    save,
    c.topics,
    (a) => a.spec.topic,
    (t, day) => topicHeat(c, t, day),
    (t, then, now) => {
      if (hot.topics.includes(t.id)) return "hot";
      if (cooling(then, now)) return "cooling";
      return "steady";
    },
  );

  const combos = new Map<string, { genre: string; topic: string; apps: number; earned: number }>();
  for (const a of save.apps) {
    const k = `${a.spec.genre}|${a.spec.topic}`;
    const x = combos.get(k) ?? { genre: a.spec.genre, topic: a.spec.topic, apps: 0, earned: 0 };
    x.apps++;
    x.earned += a.earned;
    combos.set(k, x);
  }
  const bestCombo = [...combos.values()].sort((a, b) => b.earned - a.earned)[0] ?? null;

  const bestApps = [...save.apps]
    .sort((a, b) => b.earned - a.earned || a.id.localeCompare(b.id))
    .slice(0, 3)
    .map((a) => ({
      id: a.id,
      name: a.name,
      genre: a.spec.genre,
      topic: a.spec.topic,
      model: a.spec.model,
      review: a.review,
      earned: a.earned,
      why: whyItWorked(a),
    }));

  return { income: income(save), bestApps, byGenre, byTopic, bestCombo };
}
