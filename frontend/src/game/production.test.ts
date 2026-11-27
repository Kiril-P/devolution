import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT as C } from "./content";
import type { Save } from "./model";
import { clickRate, production, secondsPerMonth } from "./production";
import { rateAt, teamLps } from "./rules";
import * as T from "./tycoon";

// LOC/s of one person in a role, from the default content.
const lps = (id: string) => C.roles.find((r) => r.id === id)!.lps;

// In the Coworking Space (10 desks), so everyone in these tests sits at a desk.
const team = (staff: Record<string, number>, over: Partial<Save> = {}): Save => ({
  ...T.newGame("g1", 42, C),
  office: 3,
  staff,
  ...over,
});

describe("production", () => {
  it("is empty for a founder on their own", () => {
    const p = production(C, team({}));
    expect(p.roles).toEqual([]);
    expect(p.teamLps).toBe(0);
    expect(p.bugs.teamRate).toBe(1);
    expect(p.money.salariesPerMonth).toBe(0);
    expect(p.founder.locPerClick).toBe(C.balance.click_loc);
    expect(p.founder.lps).toBe(0);
  });

  it("splits output per role, in role order, and matches the engine's team LOC/s", () => {
    const s = team({ "junior-dev": 2, intern: 3 });
    const p = production(C, s);
    expect(p.roles.map((r) => r.id)).toEqual(["intern", "junior-dev"]);
    const [intern, junior] = p.roles;
    const total = 3 * lps("intern") + 2 * lps("junior-dev");
    expect(intern.lps).toBe(3 * lps("intern"));
    expect(junior.lpsEach).toBe(lps("junior-dev"));
    expect(junior.lps).toBe(2 * lps("junior-dev"));
    expect(p.teamLps).toBe(total);
    expect(p.teamLps).toBeCloseTo(teamLps(C, s));
    expect(intern.share).toBeCloseTo((3 * lps("intern")) / total);
    expect(junior.share).toBeCloseTo((2 * lps("junior-dev")) / total);
  });

  it("counts people without a desk at remote output, like the engine", () => {
    // The basement has no desks: everyone works from home.
    const s = team({ "junior-dev": 2, intern: 3 }, { office: 1 });
    const p = production(C, s);
    expect(p.roles.map((r) => r.remote)).toEqual([3, 2]);
    expect(p.teamLps).toBeCloseTo(
      (3 * lps("intern") + 2 * lps("junior-dev")) * C.balance.remote_output,
    );
    expect(p.teamLps).toBeCloseTo(teamLps(C, s));
  });

  it("shows what the strike costs", () => {
    const p = production(C, team({ "junior-dev": 2 }, { strike: true, cash: -10 }));
    expect(p.striking).toBe(true);
    const full = 2 * lps("junior-dev");
    expect(p.teamLpsFull).toBe(full);
    expect(p.teamLps).toBeCloseTo(full * C.balance.strike_factor);
    expect(p.strikeLoss).toBeCloseTo(full * (1 - C.balance.strike_factor));
    expect(p.roles[0].strikeLoss).toBeCloseTo(p.strikeLoss);
  });

  it("counts what upgrades add to the team", () => {
    const s = team({ "junior-dev": 1 }, { upgrades: ["design-patterns"] });
    const p = production(C, s);
    expect(p.roles[0].boost).toBeCloseTo(1.1);
    expect(p.upgradeGain).toBeCloseTo(0.1 * lps("junior-dev"));
  });

  it("weights bug sources by LOC × bug rate", () => {
    // Intern: LOC/s × 1.8; junior: LOC/s × 1.2.
    const p = production(C, team({ intern: 1, "junior-dev": 1 }));
    const intern = lps("intern") * 1.8;
    const junior = lps("junior-dev") * 1.2;
    expect(p.roles[0].bugShare).toBeCloseTo(intern / (intern + junior));
    expect(p.roles[1].bugShare).toBeCloseTo(junior / (intern + junior));
    expect(p.bugs.teamRate).toBeCloseTo((intern + junior) / (lps("intern") + lps("junior-dev")));
    expect(p.bugs.devops).toBe(1);
  });

  it("applies DevOps to the bug multiplier", () => {
    const p = production(C, team({ "junior-dev": 1 }, { upgrades: ["version-control"] }));
    expect(p.bugs.devops).toBeCloseTo(0.9);
    expect(p.bugs.multiplier).toBeCloseTo(1.2 * 0.9);
  });

  it("puts salaries next to what the code is worth", () => {
    const p = production(C, team({ "junior-dev": 1 }));
    const worth = lps("junior-dev") * secondsPerMonth(C) * rateAt(C, 0);
    expect(p.roles[0].salaryPerMonth).toBe(400);
    expect(p.roles[0].valuePerMonth).toBeCloseTo(worth);
    expect(p.money.valuePerMonth).toBeCloseTo(worth);
    expect(p.roles[0].netPerMonth).toBeCloseTo(worth - 400);
    expect(p.money.salariesPerMonth).toBe(400);
  });

  it("adds the founder's clicking to the total", () => {
    const p = production(C, team({ intern: 1 }), 4);
    expect(p.founder.lps).toBe(4 * C.balance.click_loc);
    expect(p.totalLps).toBe(lps("intern") + 4 * C.balance.click_loc);
    expect(production(C, team({}), -3).founder.clicksPerSecond).toBe(0);
  });

  it("lists bugs per project and the extra ones an app's spec adds", () => {
    let s = team({});
    const offer = T.makeOffer(C, s, 99);
    s = { ...s, offers: [offer] };
    s = T.acceptOffer(C, s, offer.id);
    const p = production(C, s);
    expect(p.bugs.projects).toHaveLength(1);
    const row = p.bugs.projects[0];
    expect(row.kind).toBe("contract");
    expect(row.total).toBe(s.projects[0].bugs);
    expect(row.spawned).toBe(0);
    expect(row.open).toBe(0);
    expect(row.fromSpec).toBe(0);
  });

  it("counts the bugs an app's extra platforms add", () => {
    const s = team({});
    const app = {
      size: "small" as const,
      genre: "word-processor",
      topic: "education",
      platforms: ["windows", "mac"],
      features: [],
      model: "paid" as const,
      sequel_of: null,
    };
    s.projects = [
      {
        id: "p1",
        kind: "app",
        name: "Two-OS",
        loc: 100,
        done: 100,
        bugs: 4,
        fixed: 1,
        start_day: 0,
        locked_until: 0,
        priority: 2,
        contract: null,
        app,
      },
    ];
    const row = production(C, s).bugs.projects[0];
    expect(row.fromSpec).toBe(C.balance.apps.small.platform_bugs);
    expect(row.spawned).toBe(4);
    expect(row.open).toBe(3);
  });
});

describe("clickRate", () => {
  it("is 0 without samples", () => {
    expect(clickRate([], 10_000)).toBe(0);
  });

  it("measures clicks per second over the window", () => {
    const samples = [
      { t: 0, clicks: 0 },
      { t: 1000, clicks: 5 },
      { t: 2000, clicks: 10 },
    ];
    expect(clickRate(samples, 2000)).toBe(5);
  });

  it("falls back toward 0 when the clicking stops", () => {
    const samples = [
      { t: 0, clicks: 0 },
      { t: 1000, clicks: 10 },
    ];
    expect(clickRate(samples, 4000)).toBeCloseTo(10 / 4);
    expect(clickRate(samples, 9000)).toBe(0);
  });
});
