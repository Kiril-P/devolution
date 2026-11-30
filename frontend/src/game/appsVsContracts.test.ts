// Apps against contracts (playtest 2026-11-27: "contracts are way better"). For the same
// code, what does a contract pay now and what does an app earn over its life? A fixed
// studio per year that owns everything released, the default content and the engine's
// own quote(); no randomness beyond the content's.

import { describe, expect, it } from "vitest";
import { MODELS, SIZES, featureFit, featurePayback, quote, specProblem } from "./apps";
import { DEFAULT_CONTENT as C } from "./content";
import { eventMults, mustHaves } from "./market";
import type { AppSpec, Genre, Save, Tier } from "./model";
import { dayOfYear, isAvailable, rateAt, studioCapacity } from "./rules";
import { newGame } from "./tycoon";

function studio(year: number): Save {
  const s = newGame("sim", 7, C);
  s.day = dayOfYear(C, year) + 15;
  s.xp = 1e9;
  for (const [kind, list] of [
    ["genre", C.genres],
    ["topic", C.topics],
    ["platform", C.platforms],
    ["feature", C.features],
  ] as const)
    for (const d of list) if (d.year <= year) s.unlocked.push(`${kind}:${d.id}`);
  return s;
}

/** The obvious platform: Windows, or the first phone platform for a mobile genre after 2010. */
function platformFor(s: Save, g: Genre, year: number): string {
  const phone = C.platforms.find((p) => p.mobile && isAvailable(C, s, "platform", p.id));
  return g.mobile && year >= C.balance.mobile_from && phone ? phone.id : "windows";
}

/** App lifetime revenue per LOC, as a multiple of a same-tier contract's pay per LOC. */
function vsContract(s: Save, spec: AppSpec, year: number): number {
  const q = quote(C, s, spec);
  const contract =
    rateAt(C, s.day) * C.balance.contracts[spec.size].premium * eventMults(C, year).contracts;
  return (q.lifetime * q.competition) / q.loc / contract;
}

/**
 * Every genre × topic × model the studio owns, three ways: plain (no features), labelled
 * (the features whose revenue % beats their code %, as the wizard shows them), and the best
 * labelled one.
 */
function survey(year: number, size: Tier) {
  const s = studio(year);
  const plain: number[] = [];
  const labelled: number[] = [];
  for (const g of C.genres.filter((x) => isAvailable(C, s, "genre", x.id)))
    for (const t of C.topics.filter((x) => isAvailable(C, s, "topic", x.id)))
      for (const model of MODELS) {
        const base: AppSpec = {
          size,
          genre: g.id,
          topic: t.id,
          platforms: [platformFor(s, g, year)],
          features: [],
          model,
          sequel_of: null,
        };
        if (specProblem(C, s, base)) continue;
        // What the wizard shows: the revenue a feature adds (its code's payback plus its
        // fit) against the code it costs.
        const features = C.features
          .filter((f) => isAvailable(C, s, "feature", f.id))
          .map((f) => ({
            id: f.id,
            gain: featureFit(C, f.id, g.id, t.id) + featurePayback(C, f.id, g.id, t.id) - f.loc,
          }))
          .filter((f) => f.gain > 0)
          .sort((a, b) => b.gain - a.gain)
          .slice(0, C.balance.apps[size].slots)
          .map((f) => f.id);
        plain.push(vsContract(s, base, year));
        labelled.push(vsContract(s, { ...base, features }, year));
      }
  const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
  return { plain: median(plain), labelled: median(labelled), best: Math.max(...labelled) };
}

const YEARS = [2000, 2003, 2008, 2015, 2022];

describe("apps against contracts, per LOC of work", () => {
  const rows: string[] = [];
  for (const year of YEARS)
    for (const size of SIZES)
      it(`${year} ${size}`, () => {
        const r = survey(year, size);
        rows.push(
          `${year} ${size}: plain ${r.plain.toFixed(2)}x, labelled ${r.labelled.toFixed(2)}x, best ${r.best.toFixed(2)}x`,
        );
        // Must-have penalties make an unplanned app less valuable, especially in the early market.
        expect(r.plain).toBeGreaterThan(0.35);
        expect(r.plain).toBeLessThan(1.5);
        // Picking the features whose sales beat their code pays more, despite the must-have
        // penalty, and comes close to breaking even with the contract in the early bust…
        expect(r.labelled).toBeGreaterThan(r.plain);
        expect(r.labelled).toBeGreaterThan(0.6);
        // …and a well-designed app clearly beats it, without making contracts pointless.
        // Features that aren't a Bad fit pay back their code (FEATURE_PAYBACK), so a full large app on a trend
        // tops out near 10x.
        expect(r.best).toBeGreaterThan(2);
        expect(r.best).toBeLessThan(12);
      });
  it("prints the table (vitest --reporter=verbose shows it)", () => {
    console.log(rows.join("\n"));
  });
});

// Playtest 2026-11-28: "I got stuck before moving to the Orbital HQ … I developed apps way
// too fast but they didn't earn a lot." Contracts grow with the team; apps were a fixed size,
// so a big studio's app was done in seconds and earned next to a contract's pay.
describe("apps against contracts, per launch at a grown studio", () => {
  // Teams like the balance bot's in those years (all in the office, no upgrades).
  const TEAMS: Record<number, Record<string, number>> = {
    2005: { "senior-dev": 13, "dev-farm": 10, "scrum-team": 26, "ai-copilot": 27 },
    2010: { "scrum-team": 26, "ai-copilot": 30, "agent-swarm": 23, "quantum-farm": 19 },
    2020: { "agent-swarm": 40, "quantum-farm": 60, alien: 30, singularity: 10 },
  };
  const grown = (c: typeof C, year: number): Save => ({
    ...studio(year),
    office: Math.max(...c.offices.map((o) => o.number)),
    staff: TEAMS[year],
  });
  /** Median over plain specs: an app's lifetime against a same-tier contract's pay. */
  function perLaunch(c: typeof C, year: number, size: Tier) {
    const s = grown(c, year);
    const capacity = studioCapacity(c, s);
    const tier = c.balance.contracts[size];
    const contract =
      capacity *
      tier.target_seconds *
      rateAt(c, s.day) *
      tier.premium *
      eventMults(c, year).contracts;
    const ratios: number[] = [];
    let seconds = 0;
    for (const g of c.genres.filter((x) => isAvailable(c, s, "genre", x.id)))
      for (const model of MODELS) {
        const spec: AppSpec = {
          size,
          genre: g.id,
          topic: c.topics[0].id,
          platforms: [platformFor(s, g, year)],
          features: [],
          model,
          sequel_of: null,
        };
        if (specProblem(c, s, spec)) continue;
        const q = quote(c, s, spec);
        ratios.push((q.lifetime * q.competition) / contract);
        seconds = Math.max(seconds, q.loc / capacity);
      }
    ratios.sort((a, b) => a - b);
    return { median: ratios[ratios.length >> 1], seconds };
  }

  for (const year of [2005, 2010, 2020])
    for (const size of SIZES)
      it(`${year} ${size}: an app is worth about a same-size contract and takes real time`, () => {
        const r = perLaunch(C, year, size);
        // Must-have penalties lower the plain-app floor; features that pay back their code add more.
        expect(r.median).toBeGreaterThan(0.4);
        expect(r.median).toBeLessThan(4);
        expect(r.seconds).toBeGreaterThanOrEqual(C.balance.apps[size].target_seconds! * 0.999);
        // With the old fixed sizes the same app earned a few percent of the contract.
        const fixed = {
          ...C,
          balance: {
            ...C.balance,
            apps: Object.fromEntries(
              SIZES.map((t) => [t, { ...C.balance.apps[t], target_seconds: undefined }]),
            ) as typeof C.balance.apps,
          },
        };
        expect(perLaunch(fixed, year, size).median).toBeLessThan(0.2);
      });
});

describe("must-haves", () => {
  it("only lists features already out, at most two years before they're expected", () => {
    for (let year = 2000; year <= 2030; year++) {
      const s = studio(year);
      for (const m of mustHaves(C, s)) {
        expect(m.feature.year).toBeLessThanOrEqual(year + 1e-9);
        expect(m.feature.expected_from! - year).toBeLessThanOrEqual(2);
        expect(m.now).toBe(year >= m.feature.expected_from!);
      }
    }
    expect(mustHaves(C, studio(2000)).map((m) => m.feature.id)).toEqual(["user-accounts"]);
    expect(mustHaves(C, studio(2012)).map((m) => m.feature.id)).toContain("cloud-sync");
    expect(C.features.filter((f) => f.expected_from !== null)).toHaveLength(10);
  });

  it("leaves out a genre's must-have while the player owns none of its genres", () => {
    const s = studio(2015);
    s.unlocked = s.unlocked.filter((k) => !k.startsWith("genre:"));
    // Starting genres stay owned; hide every genre two-factor is expected in.
    const c = {
      ...C,
      genres: C.genres.map((g) =>
        ["accounting", "project-manager", "spreadsheet"].includes(g.id)
          ? { ...g, start: false }
          : g,
      ),
    };
    expect(mustHaves(c, s).map((m) => m.feature.id)).toContain("cloud-sync");
    expect(mustHaves(c, s).map((m) => m.feature.id)).not.toContain("two-factor");
    expect(mustHaves(C, s).map((m) => m.feature.id)).toContain("two-factor");
  });

  it("every must-have is released before it's expected", () => {
    for (const f of C.features.filter((x) => x.expected_from !== null))
      expect(f.expected_from! - f.year).toBeGreaterThanOrEqual(2);
  });
});
