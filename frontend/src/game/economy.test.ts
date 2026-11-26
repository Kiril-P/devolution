import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG } from "./defaults";
import {
  GameRuleError,
  buyUpgrade,
  expand,
  hire,
  hirePrice,
  isQuietQuitting,
  layOff,
  newGame,
  rates,
  settle,
  settleWithAway,
  toGameState,
  writeCode,
  type GameModel,
} from "./economy";

const tier = (id: string) => DEFAULT_CATALOG.tiers.find((t) => t.id === id)!;
const upgrade = (id: string) => DEFAULT_CATALOG.upgrades.find((u) => u.id === id)!;

/** The GameState example in spec §6: stage 2, one supervised intern, two remote juniors. */
function specExample(): GameModel {
  const g = newGame("g", 0);
  return {
    ...g,
    stage: 2,
    loc: 2460,
    cash: 1280,
    tiers: {
      intern: {
        name: "Unpaid Intern",
        quantity: 1,
        lps: 1,
        wage: 0,
        home_stage: 2,
        global_mult: 1,
      },
      "junior-dev": {
        name: "Junior Developer",
        quantity: 2,
        lps: 10,
        wage: 3.5,
        home_stage: 3,
        global_mult: 1,
      },
    },
  };
}

describe("rates", () => {
  it("matches the spec §6 example", () => {
    const s = toGameState(specExample());
    expect(s.loc_per_second).toBe(11);
    expect(s.wages_per_second).toBe(7);
    expect(s.cash_per_second).toBe(-1.5);
    expect(s.payroll_runs_out_in).toBeCloseTo(853.3, 1);
    expect(s.staff.map((r) => r.supervised)).toEqual([true, false]);
  });

  it("applies upgrades: click, billing, remote and tier multipliers", () => {
    let g = { ...specExample(), loc: 1e6 };
    for (const id of [
      "mech-keyboard",
      "second-monitor",
      "invoice-template",
      "slack-huddles",
      "stack-overflow",
    ])
      g = buyUpgrade(g, upgrade(id));
    const r = rates(g);
    expect(r.loc_per_click).toBe(4); // (1 + 1) · 2
    expect(r.billing_rate).toBe(0.75);
    expect(r.remote_efficiency).toBe(0.65);
    expect(r.lps_full).toBeCloseTo(1 + 2 * 10 * 0.65 * 2);
  });

  it("Mike doubles everyone", () => {
    const g = specExample();
    g.tiers.mike = { name: "Mike", quantity: 1, lps: 0, wage: 0, home_stage: 1, global_mult: 2 };
    expect(rates(g).lps_full).toBe(22);
  });
});

describe("settle", () => {
  it("is exact while payroll holds", () => {
    const s = settle(specExample(), 100_000);
    expect(s.loc).toBeCloseTo(2460 + 1100);
    expect(s.cash).toBeCloseTo(1280 - 150);
  });

  it("splits at the moment cash runs out, then quiet quits", () => {
    const g = specExample();
    const t0 = 1280 / 1.5;
    const s = settle(g, (t0 + 100) * 1000);
    expect(s.cash).toBe(0);
    // juniors drop to 20 %, the unpaid intern keeps going
    expect(s.loc).toBeCloseTo(2460 + 11 * t0 + (1 + 10 * 0.2) * 100);
    const state = toGameState(s);
    expect(state.quiet_quitting).toBe(true);
    expect(state.cash_per_second).toBe(0);
    expect(state.payroll_runs_out_in).toBeNull();
  });

  it("caps offline time at 8 hours", () => {
    const s = settle(specExample(), 24 * 3600 * 1000);
    const capped = settle(specExample(), 8 * 3600 * 1000);
    expect(s.loc).toBe(capped.loc);
  });

  it("two settles equal one", () => {
    const once = settle(specExample(), 2_000_000);
    const twice = settle(settle(specExample(), 700_000), 2_000_000);
    expect(twice.loc).toBeCloseTo(once.loc, 6);
    expect(twice.cash).toBeCloseTo(once.cash, 6);
  });
});

describe("settleWithAway", () => {
  it("matches the spec §6 away example (the §6 game left alone for 26 h)", () => {
    const [g, away] = settleWithAway(specExample(), 26 * 3600 * 1000);
    const t0 = 1280 / 1.5;
    expect(away.elapsed_seconds).toBe(26 * 3600);
    expect(away.seconds).toBe(8 * 3600);
    expect(away.capped).toBe(true);
    expect(away.loc).toBeCloseTo(11 * t0 + 3 * (8 * 3600 - t0), 6);
    expect(away.loc).toBe(g.loc - specExample().loc); // the same number the settle kept
    expect(away.cash_billed).toBeCloseTo(away.loc * 0.5, 6);
    expect(away.cash_change).toBe(-1280);
    expect(away.wages_paid).toBeCloseTo(away.cash_billed + 1280, 6);
    expect(away.quiet_quitting_started).toBe(true);
    expect(away.payroll_ran_out_after).toBeCloseTo(t0, 6);
    expect(g).toEqual(settle(specExample(), 26 * 3600 * 1000));
  });

  it("while payroll holds, nothing bounces", () => {
    const [, away] = settleWithAway(specExample(), 100_000);
    expect(away.capped).toBe(false);
    expect(away.wages_paid).toBeCloseTo(700, 6);
    expect(away.cash_change).toBeCloseTo(-150, 6);
    expect(away.quiet_quitting_started).toBe(false);
    expect(away.payroll_ran_out_after).toBeNull();
  });

  it("reports when payroll ran out if cash hits exactly 0 at the end", () => {
    const [, away] = settleWithAway({ ...specExample(), cash: 150 }, 100_000);
    expect(away.quiet_quitting_started).toBe(true);
    expect(away.payroll_ran_out_after).toBe(100);
  });

  it("a game that was already quiet quitting didn't start it now", () => {
    const [, away] = settleWithAway({ ...specExample(), cash: 0 }, 60_000);
    expect(away.quiet_quitting_started).toBe(false);
    expect(away.wages_paid).toBeCloseTo(away.cash_billed, 9);
  });
});

describe("actions", () => {
  it("prices match the spec layout ($18 intern, $159 junior)", () => {
    expect(hirePrice(tier("intern"), 1)).toBe(18);
    expect(hirePrice(tier("junior-dev"), 2)).toBe(159);
  });

  it("writes code, clamped to 60 clicks, billed into cash", () => {
    const g = writeCode(newGame("g", 0), 100);
    expect(g.loc).toBe(60);
    expect(g.cash).toBe(30);
  });

  it("hires, refuses locked and unaffordable tiers", () => {
    const g = { ...newGame("g", 0), cash: 100 };
    expect(hire(g, tier("intern")).tiers.intern.quantity).toBe(1);
    expect(() => hire(g, tier("junior-dev"))).toThrow(GameRuleError);
    expect(() => hire({ ...g, cash: 1 }, tier("intern"))).toThrow("Not enough cash.");
  });

  it("rounds float noise out of prices", () => {
    expect(hirePrice({ base_cost: 100, cost_growth: 1.1 }, 1)).toBe(110);
  });

  it("refuses a hire or lay-off when the browser's count is out of date", () => {
    const g = { ...specExample(), cash: 1e6 };
    expect(() => hire(g, tier("junior-dev"), 1)).toThrow(GameRuleError);
    expect(hire(g, tier("junior-dev"), 2).tiers["junior-dev"].quantity).toBe(3);
    expect(() => layOff(g, "junior-dev", 3)).toThrow("changed in the meantime");
    expect(layOff(g, "junior-dev", 2).tiers["junior-dev"].quantity).toBe(1);
  });

  it("lists staff sorted by tier id", () => {
    expect(toGameState(specExample()).staff.map((r) => r.tier_id)).toEqual([
      "intern",
      "junior-dev",
    ]);
  });

  it("lays off without refund", () => {
    const g = layOff(specExample(), "junior-dev");
    expect(g.tiers["junior-dev"].quantity).toBe(1);
    expect(g.cash).toBe(1280);
    expect(() => layOff(newGame("g", 0), "intern")).toThrow(GameRuleError);
  });

  it("expands only to the next stage", () => {
    const g = { ...newGame("g", 0), cash: 600 };
    expect(expand(g, DEFAULT_CATALOG, 2).stage).toBe(2);
    expect(() => expand(g, DEFAULT_CATALOG, 3)).toThrow(GameRuleError);
  });
});

describe("agreement with the Python copy (spec §4.4, §4.5)", () => {
  it("never moves last_settled_at backwards", () => {
    const intern = {
      name: "Unpaid Intern",
      quantity: 1,
      lps: 1,
      wage: 0,
      home_stage: 2,
      global_mult: 1,
    };
    const g = { ...newGame("g", 100_000), stage: 2, tiers: { intern } };
    const behind = settle(g, 50_000); // a clock 50 s behind
    expect(behind.last_settled_at).toBe(100_000);
    expect(behind.loc).toBe(0);
    expect(settle(behind, 110_000).loc).toBe(10); // 10 s, not 60 s
  });

  it("prices big hires exactly like services/progression (test_economy.py pins the same)", () => {
    expect(hirePrice({ base_cost: 14_000, cost_growth: 1.15 }, 176)).toBe(674_447_171_889_426);
    expect(hirePrice({ base_cost: 15, cost_growth: 1.15 }, 225)).toBe(680_934_500_099_282);
    expect([0, 1, 2].map((n) => hirePrice({ base_cost: 120, cost_growth: 1.15 }, n))).toEqual([
      120, 138, 159,
    ]);
  });

  it("refuses a price too big for a float as insufficient_cash", () => {
    const steep = { ...tier("intern"), cost_growth: 3 };
    expect(hirePrice(steep, 650)).toBe(Infinity);
    const g = {
      ...newGame("g", 0),
      cash: 1e300,
      tiers: {
        intern: {
          name: steep.name,
          quantity: 650,
          lps: steep.lps,
          wage: steep.wage,
          home_stage: steep.home_stage,
          global_mult: 1,
        },
      },
    };
    expect(() => hire(g, steep, 650)).toThrow(GameRuleError);
  });

  it("adds up a payroll bounce exactly like Python (test_economy.py pins the same)", () => {
    const row = (lps: number, wage: number) => ({
      name: "T",
      quantity: 1,
      lps,
      wage,
      home_stage: 1,
      global_mult: 1,
    });
    // Inserted out of id order on purpose: both copies add in id order.
    const tiers = { c: row(0.1, 0), a: row(1, 0.6000000000000001), b: row(0.1, 0) };
    const g = { ...newGame("g", 0), cash: 0, tiers };
    const r = rates(g);
    expect(r.lps_full).toBe(1.2000000000000002);
    expect(r.net_full).toBe(0);
    expect(isQuietQuitting(g, r)).toBe(false);
    expect(settle(g, 10_000).loc).toBe(12.000000000000002);
  });
});
