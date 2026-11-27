import { describe, expect, it } from "vitest";
import { publish } from "./apps";
import { DEFAULT_CONTENT as C } from "./content";
import { genreHeat, trending } from "./market";
import type { AppSpec, Breakdown, PublishedApp, Save } from "./model";
import { COOLING, income, trackRecord, whyItWorked } from "./record";
import * as T from "./tycoon";

const spec = (over: Partial<AppSpec> = {}): AppSpec => ({
  size: "small",
  genre: "word-processor",
  topic: "education",
  platforms: ["windows"],
  features: [],
  model: "paid",
  sequel_of: null,
  ...over,
});

const NEUTRAL: Breakdown = {
  synergy: 1,
  features: 1,
  model: 1,
  popularity: 1,
  trend: 1,
  bugs: 1,
  mobile: 1,
  expected: 1,
  sequel: 1,
  reach: 1,
};

let n = 0;
function app(
  save: Save,
  over: Partial<AppSpec>,
  earned: number,
  extra: Partial<PublishedApp> = {},
) {
  return { ...publish(C, save, `a${n++}`, `App ${n}`, spec(over), 0), earned, ...extra };
}

function withApps(
  apps: (s: Save) => PublishedApp[],
  earnedExtra: number,
  over: Partial<Save> = {},
) {
  const s = { ...T.newGame("g1", 7, C), ...over };
  s.apps = apps(s);
  const fromApps = s.apps.reduce((t, a) => t + a.earned, 0);
  s.stats = { ...s.stats, earned: fromApps + earnedExtra };
  return s;
}

describe("income", () => {
  it("is all zero on a new game", () => {
    const i = income(T.newGame("g1", 1, C));
    expect(i).toEqual({
      contracts: 0,
      paid: 0,
      subscription: 0,
      ads: 0,
      total: 0,
      contractsDone: 0,
      avgContract: 0,
    });
  });

  it("splits lifetime earnings into contracts and each app model", () => {
    const s = withApps(
      (s) => [
        app(s, { model: "paid" }, 1000),
        app(s, { model: "paid" }, 500),
        app(s, { model: "subscription" }, 300),
        app(s, { model: "ads" }, 200),
      ],
      4000,
    );
    s.stats.contracts_done = 4;
    const i = income(s);
    expect(i.paid).toBe(1500);
    expect(i.subscription).toBe(300);
    expect(i.ads).toBe(200);
    expect(i.contracts).toBe(4000);
    expect(i.total).toBe(s.stats.earned);
    expect(i.avgContract).toBe(1000);
  });

  it("never shows negative contract income", () => {
    const s = withApps((s) => [app(s, {}, 900)], -900);
    expect(income(s).contracts).toBe(0);
  });
});

describe("whyItWorked", () => {
  it("names the two factors furthest above ×1, biggest first", () => {
    const s = T.newGame("g1", 1, C);
    const a = app(s, {}, 0);
    a.breakdown = {
      ...NEUTRAL,
      synergy: 1.1,
      features: 1.3,
      trend: 1.2,
      model: 0.9,
      sequel: 1,
    };
    expect(whyItWorked(a)).toEqual([
      { label: "Features", mult: 1.3 },
      { label: "Trends", mult: 1.2 },
    ]);
  });

  it("is empty when nothing helped", () => {
    const a = app(T.newGame("g1", 1, C), {}, 0);
    a.breakdown = { ...NEUTRAL, features: 0.9 };
    expect(whyItWorked(a)).toEqual([]);
  });
});

describe("trackRecord", () => {
  it("is empty before the first app", () => {
    const r = trackRecord(C, T.newGame("g1", 1, C));
    expect(r.bestApps).toEqual([]);
    expect(r.byGenre).toEqual([]);
    expect(r.byTopic).toEqual([]);
    expect(r.bestCombo).toBeNull();
  });

  it("ranks the best apps and groups by genre, topic and combo", () => {
    const s = withApps(
      (s) => [
        app(s, { genre: "word-processor", topic: "education" }, 100),
        app(s, { genre: "spreadsheet", topic: "finance" }, 900, { review: 8 }),
        app(s, { genre: "spreadsheet", topic: "education" }, 300, { review: 6 }),
        app(s, { genre: "word-processor", topic: "finance" }, 50),
      ],
      0,
    );
    const r = trackRecord(C, s);
    expect(r.bestApps.map((a) => a.earned)).toEqual([900, 300, 100]);
    expect(r.byGenre.map((g) => [g.id, g.apps, g.earned])).toEqual([
      ["spreadsheet", 2, 1200],
      ["word-processor", 2, 150],
    ]);
    expect(r.byGenre[0].name).toBe("Spreadsheet");
    expect(r.byGenre[0].avgReview).toBe(7);
    expect(r.byTopic.map((t) => t.id)).toEqual(["finance", "education"]);
    expect(r.bestCombo).toEqual({ genre: "spreadsheet", topic: "finance", apps: 1, earned: 900 });
  });

  it("marks a genre that is trending this month as hot", () => {
    const s = T.newGame("g1", 7, C);
    const top = trending(C, s).genres[0];
    const r = trackRecord(
      C,
      withApps((x) => [app(x, { genre: top }, 10)], 0),
    );
    expect(r.byGenre[0].now).toBe("hot");
  });

  it("marks a genre that has lost heat since your launches as cooling", () => {
    // Find a genre, outside this month's top two, whose heat fell well below its 2000 level.
    const day = 360 * 15;
    const later = { ...T.newGame("g1", 7, C), day };
    const hot = trending(C, later).genres;
    const g = C.genres.find(
      (x) => !hot.includes(x.id) && genreHeat(C, x, day) < genreHeat(C, x, 0) * COOLING,
    );
    expect(g).toBeDefined(); // word processors fade by 2015 in the default content
    const s = withApps((x) => [{ ...app(x, { genre: g!.id }, 10), launch_day: 0 }], 0, { day });
    const r = trackRecord(C, s).byGenre[0];
    expect(r.heatNow).toBeLessThan(r.heatThen);
    expect(r.now).toBe("cooling");
  });

  it("keeps the money of a genre the catalog deleted", () => {
    const s = withApps((x) => [app(x, {}, 40)], 0);
    s.apps[0] = { ...s.apps[0], spec: { ...s.apps[0].spec, genre: "gone" } };
    const g = trackRecord(C, s).byGenre[0];
    expect(g).toMatchObject({ id: "gone", name: "gone", earned: 40, now: "steady" });
  });
});
