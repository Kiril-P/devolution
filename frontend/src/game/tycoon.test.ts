import { describe, expect, it } from "vitest";
import {
  FEATURE_PAYBACK,
  appBase,
  appLoc,
  appStatus,
  appsGoing,
  baseLoc,
  cannibalization,
  curveShare,
  earnedBetween,
  fitOf,
  quote,
  specProblem,
} from "./apps";
import { DEFAULT_CONTENT as C } from "./content";
import { activeEvents, competition, curveAt, isSaturated, pointsAt, trending } from "./market";
import type { AppSpec, Project, Save } from "./model";
import { normalizeSave } from "./api";
import {
  BUG_DUTY_LEVELS,
  DUTY_BEFORE_QA,
  RuleError,
  autofixSeconds,
  dateLabel,
  deskSplit,
  effects,
  hireBlock,
  hirePrice,
  isAvailable,
  levelOf,
  dayOfYear,
  dutyFixRate,
  rateAt,
  studioCapacity,
  teamLps,
  xpFor,
  yearAt,
  HIRE_AFTER_CONTRACTS,
} from "./rules";
import * as T from "./tycoon";

const fresh = () => T.newGame("g1", 42, C);
/** A new game that has delivered its contracts by hand, so hiring is open. */
const hiring = (): Save => {
  const s = fresh();
  return { ...s, stats: { ...s.stats, contracts_done: HIRE_AFTER_CONTRACTS } };
};
/** A new game at this studio level, past the hand-coded opening. */
const atLevel = (level: number): Save => ({ ...hiring(), xp: xpFor(C, level) });
/** Apps open at level 2. */
const appMaker = () => atLevel(C.balance.apps.small.level);
const days = (s: Save, d: number) => T.advance(C, s, d * C.balance.seconds_per_day);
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

function finish(s: Save, id: string): Save {
  const p = s.projects.find((x) => x.id === id)!;
  let out = { ...s, bank: s.bank + p.loc };
  out = T.pourBank(C, out, id);
  return out;
}

const proj = (id: string, loc: number, priority: number, bugs = 0): Project => ({
  id,
  kind: "app",
  name: id,
  loc,
  done: 0,
  bugs,
  fixed: 0,
  start_day: 0,
  locked_until: 0,
  priority,
  contract: null,
  app: spec(),
});

describe("project priority", () => {
  it("splits clicks by priority weight", () => {
    const s = T.writeCode(C, { ...fresh(), projects: [proj("a", 1e6, 3), proj("b", 1e6, 1)] }, 8);
    const [a, b] = s.projects;
    expect(a.done).toBeCloseTo(3 * b.done);
    expect(a.done + b.done).toBeCloseTo(8 * C.balance.click_loc);
    expect(T.shareOf(s, a)).toBeCloseTo(0.75);
  });

  it("gives a paused project nothing, and banks code when every project is paused", () => {
    let s = T.writeCode(C, { ...fresh(), projects: [proj("a", 1e6, 0), proj("b", 1e6, 2)] }, 4);
    expect(s.projects[0].done).toBe(0);
    expect(T.shareOf(s, s.projects[0])).toBe(0);
    s = T.writeCode(C, { ...fresh(), projects: [proj("a", 1e6, 0)] }, 4);
    expect(s.projects[0].done).toBe(0);
    expect(s.bank).toBeCloseTo(4 * C.balance.click_loc);
  });

  it("passes a full project's share on to the others", () => {
    const s = T.writeCode(C, { ...fresh(), projects: [proj("a", 1, 3), proj("b", 1e6, 1)] }, 10);
    expect(s.projects[0].done).toBe(1);
    expect(s.projects[1].done).toBeCloseTo(10 * C.balance.click_loc - 1);
    expect(s.bank).toBeCloseTo(0);
  });

  it("splits the team's output by priority too", () => {
    let s: Save = {
      ...fresh(),
      staff: { intern: 2 },
      projects: [proj("a", 1e9, 1), proj("b", 1e9, 2)],
    };
    s = days(s, 1);
    expect(s.projects[1].done).toBeGreaterThan(0);
    expect(s.projects[1].done).toBeCloseTo(2 * s.projects[0].done);
  });

  it("auto-fixes the highest-priority project first", () => {
    const a = { ...proj("a", 10, 1, 1), done: 10 };
    const b = { ...proj("b", 10, 3, 1), done: 10 };
    let s: Save = { ...fresh(), upgrades: ["qa-automation"], projects: [a, b] };
    s = days(s, (autofixSeconds(C, s)! / C.balance.seconds_per_day) * 1.01);
    expect(s.projects.map((p) => p.fixed)).toEqual([0, 1]);
  });

  it("sets a level from 0 to 3 and nothing else", () => {
    const s = { ...fresh(), projects: [proj("a", 100, 2)] };
    expect(T.setPriority(C, s, "a", 0).projects[0].priority).toBe(0);
    expect(s.projects[0].priority).toBe(2);
    for (const bad of [-1, 4, 1.5, NaN])
      expect(() => T.setPriority(C, s, "a", bad)).toThrow(RuleError);
    expect(() => T.setPriority(C, s, "zz", 1)).toThrow(/No such project/);
  });
});

describe("calendar and prices", () => {
  it("starts on 1 Jan 2000 and runs 1.5 s per day", () => {
    expect(dateLabel(C, 0)).toBe("1 Jan 2000");
    expect(dateLabel(C, 45)).toBe("16 Feb 2000");
    expect(yearAt(C, 360)).toBe(2001);
    const s = days(fresh(), 30);
    expect(dateLabel(C, s.day)).toBe("1 Feb 2000");
  });

  it("inflates the LOC rate and hire prices", () => {
    expect(rateAt(C, 0)).toBe(2.5);
    expect(rateAt(C, 360 * 15)).toBeCloseTo(2.5 * 1.07 ** 15);
    const intern = C.roles[0];
    expect(hirePrice(C, intern, 0)).toBe(400);
    expect(hirePrice(C, intern, 1)).toBe(448);
  });

  it("levels up on the xp curve", () => {
    expect(xpFor(C, 2)).toBe(50);
    expect(levelOf(C, 0)).toBe(1);
    expect(levelOf(C, 49)).toBe(1);
    expect(levelOf(C, 50)).toBe(2);
    expect(levelOf(C, 1e9)).toBe(C.balance.max_level);
  });
});

describe("contracts", () => {
  it("offers the scripted bakery job first, then fills the board", () => {
    let s = days(fresh(), 0.5);
    expect(s.offers[0].template).toBe("bakery-landing");
    s = days(s, 5);
    expect(s.offers.length).toBe(C.balance.board_size);
    expect(s.offers.filter((o) => o.template === "bakery-landing")).toHaveLength(1);
  });

  it("is accepted, coded, debugged and paid", () => {
    let s = days(fresh(), 0.5);
    const offer = s.offers[0];
    s = T.acceptOffer(C, s, offer.id);
    const p = s.projects[0];
    expect(p.priority).toBe(T.DEFAULT_PRIORITY);
    expect(() => T.ship(C, s, p.id)).toThrow(RuleError);
    s = T.writeCode(C, s, Math.ceil(offer.loc / C.balance.click_loc));
    expect(T.isComplete(s.projects[0])).toBe(true);
    expect(T.openBugs(s, s.projects[0])).toBe(s.projects[0].bugs);
    s = T.answerBug(C, s, p.id, true);
    expect(T.openBugs(s, s.projects[0])).toBe(0);
    const cash = s.cash;
    s = T.ship(C, s, p.id);
    expect(s.cash).toBe(cash + offer.payout);
    expect(s.xp).toBe(C.balance.contracts.small.xp);
    expect(s.achievements).toContain("hello-world");
  });

  it("pays less for open bugs and late delivery", () => {
    let s = days(fresh(), 0.5);
    const offer = s.offers[0];
    s = T.acceptOffer(C, s, offer.id);
    s = finish(s, s.projects[0].id);
    const p = s.projects[0];
    expect(T.contractPayout(C, s, p)).toBe(Math.round(offer.payout * 0.85));
    s = { ...s, day: p.contract!.deadline_day + 1 };
    expect(T.contractPayout(C, s, s.projects[0])).toBe(Math.round(offer.payout * 0.85 * 0.7));
  });

  it("sizes offers to the studio's output", () => {
    const s = days(fresh(), 0.5);
    const big = { ...s, staff: { "senior-dev": 3 } };
    const a = T.makeOffer(C, s, 99);
    const b = T.makeOffer(C, big, 99);
    expect(b.loc).toBeGreaterThan(a.loc);
    expect(b.payout / b.loc).toBeCloseTo(a.payout / a.loc, 2);
  });

  it("needs a free slot", () => {
    let s = days(fresh(), 5);
    s = T.acceptOffer(C, s, s.offers[0].id);
    expect(() => T.acceptOffer(C, s, s.offers[0].id)).toThrow(/slot/);
  });
});

describe("bugs", () => {
  it("spawn as progress grows, all before 100%", () => {
    let s = days(appMaker(), 0.5);
    s = T.startApp(C, s, spec(), "Typo");
    const p = s.projects[0];
    expect(T.spawnedBugs(s, p)).toBe(0);
    const almost = { ...p, done: p.loc * 0.999 };
    expect(T.spawnedBugs(s, almost)).toBe(p.bugs);
  });

  it("lock out manual fixes after a wrong answer", () => {
    let s = days(appMaker(), 0.5);
    s = T.startApp(C, s, spec(), "Typo");
    s = finish(s, s.projects[0].id);
    const id = s.projects[0].id;
    s = T.answerBug(C, s, id, false);
    expect(() => T.answerBug(C, s, id, true)).toThrow(/recovering/);
    s = days(s, 7);
    expect(() => T.answerBug(C, s, id, true)).not.toThrow();
  });

  it("are fixed automatically after QA Automation", () => {
    let s = appMaker();
    expect(autofixSeconds(C, s)).toBeNull();
    s = { ...s, upgrades: ["qa-automation"], staff: { "junior-dev": 1 } };
    expect(autofixSeconds(C, s)).toBe(30); // the founder is faster than a junior
    s = { ...s, upgrades: ["qa-automation", "ai-debugger"] };
    expect(autofixSeconds(C, s)).toBeCloseTo(30 * 0.4);
    s = T.startApp(C, s, spec(), "Typo");
    s = finish(s, s.projects[0].id);
    const open = T.openBugs(s, s.projects[0]);
    s = T.advance(C, s, 15);
    expect(T.openBugs(s, s.projects[0])).toBe(open - 1);
  });
});

// Playtest 2026-11-28: "I developed apps way too fast but they didn't earn a lot" (#150).
describe("apps grow with the studio", () => {
  const big = (): Save => ({
    ...atLevel(7),
    cash: 1e9,
    office: 4,
    staff: { "scrum-team": 26, "senior-dev": 13 },
  });

  it("keeps the fixed size while the studio is small", () => {
    const s = appMaker();
    expect(appBase(C, s, "small")).toBe(baseLoc(C, "small", s.day));
  });

  it("takes target_seconds of the whole studio's output once that's more", () => {
    const s = big();
    for (const size of ["small", "medium", "large"] as const) {
      const want = studioCapacity(C, s) * C.balance.apps[size].target_seconds!;
      expect(want).toBeGreaterThan(baseLoc(C, size, s.day));
      expect(appBase(C, s, size)).toBeCloseTo(want);
    }
    // Content from before catalog migration 0012 has no target_seconds: the fixed size.
    const old = {
      ...C,
      balance: {
        ...C.balance,
        apps: { ...C.balance.apps, small: { ...C.balance.apps.small, target_seconds: undefined } },
      },
    };
    expect(appBase(old, s, "small")).toBe(baseLoc(C, "small", s.day));
  });

  it("fixes the base when the app starts and earns on it when it ships", () => {
    let s = T.startApp(C, big(), spec(), "Grown");
    const p = s.projects[0];
    expect(p.base_loc).toBeCloseTo(appBase(C, big(), "small"));
    expect(p.loc).toBe(appLoc(C, s, p.app!, p.start_day, p.base_loc));
    // Hiring more after the start doesn't change it.
    s = { ...s, staff: { ...s.staff, "scrum-team": 60 } };
    expect(appBase(C, s, "small")).toBeGreaterThan(p.base_loc!);
    s = finish(s, p.id);
    while (T.openBugs(s, s.projects[0]) > 0) s = T.answerBug(C, s, p.id, true);
    s = T.ship(C, s, p.id);
    const app = s.apps[0];
    expect(app.base_loc).toBe(p.base_loc);
    expect(app.lifetime).toBeCloseTo(quote(C, s, app.spec, 0, s.day, p.base_loc).lifetime);
    // A grown studio's app earns far more than the fixed size would have.
    expect(app.lifetime).toBeGreaterThan(
      10 * quote(C, s, app.spec, 0, s.day, baseLoc(C, "small", s.day)).lifetime,
    );
  });

  it("ships a project from before base_loc on the fixed size for its launch year", () => {
    let s = T.startApp(C, big(), spec(), "Old");
    s.projects[0] = { ...s.projects[0], base_loc: undefined };
    const id = s.projects[0].id;
    s = finish(s, id);
    while (T.openBugs(s, s.projects[0]) > 0) s = T.answerBug(C, s, id, true);
    s = T.ship(C, s, id);
    expect(s.apps[0].base_loc).toBe(baseLoc(C, "small", s.day));
  });

  it("sizes contracts and apps to the same studio", () => {
    const s = big();
    const o = T.makeOffer(C, s, 7);
    const tier = C.balance.contracts[o.tier];
    expect(o.loc).toBeGreaterThanOrEqual(studioCapacity(C, s) * tier.target_seconds * 0.8 - 10);
    expect(o.loc).toBeLessThanOrEqual(studioCapacity(C, s) * tier.target_seconds * 1.2 + 10);
  });
});

// Playtest 2026-11-28: "Have the option to set employees to only fix bugs, often I was
// waiting to release apps but had 40+ bugs to fix."
describe("bug duty", () => {
  /** Four seniors (payroll covered), a buggy project half written, a clean one in progress. */
  const studio = (over: Partial<Save> = {}): Save => ({
    ...atLevel(4),
    cash: 1e9,
    staff: { "senior-dev": 4 },
    projects: [{ ...proj("buggy", 1000, 2, 10), done: 500 }, proj("clean", 1e9, 2)],
    ...over,
  });
  const written = (a: Save, b: Save) => b.stats.loc_written - a.stats.loc_written;

  it("is off in a new game and in saves from before it", () => {
    expect(fresh().bug_duty).toBe(0);
    const old = JSON.parse(JSON.stringify(fresh()));
    delete old.bug_duty;
    expect(normalizeSave(old, C)!.bug_duty).toBe(0);
  });

  it("takes Off, 25%, 50%, 75% or All, and nothing else", () => {
    for (const x of BUG_DUTY_LEVELS) expect(T.setBugDuty(C, fresh(), x).bug_duty).toBe(x);
    for (const x of [0.3, -0.25, 2, NaN]) expect(() => T.setBugDuty(C, fresh(), x)).toThrow();
  });

  it("moves that share of every role from code to bugs while bugs are open", () => {
    const s = studio();
    expect(T.openBugs(s, s.projects[0])).toBeGreaterThan(0);
    const full = teamLps(C, s);
    const off = T.advance(C, s, 10);
    const half = T.advance(C, { ...s, bug_duty: 0.5 }, 10);
    expect(written(s, off)).toBeCloseTo(full * 10, 6);
    expect(written(s, half)).toBeCloseTo(full * 10 * 0.5, 6);
    // Without QA Automation nobody fixes bugs unless they're on duty.
    expect(T.advance(C, s, 100).stats.bugs_auto).toBe(0);
    expect(T.advance(C, { ...s, bug_duty: 0.5 }, 100).stats.bugs_auto).toBeGreaterThan(0);
  });

  it("fixes faster with more people: each fixes one bug every fix_seconds", () => {
    const s = studio({ bug_duty: 1 });
    const senior = C.roles.find((r) => r.id === "senior-dev")!;
    const people = (n: number) => {
      const t = { ...s, staff: { "senior-dev": n } };
      const atDesk = deskSplit(C, t)["senior-dev"];
      return atDesk + (n - atDesk) * C.balance.remote_output;
    };
    // Before QA Automation at half speed.
    expect(dutyFixRate(C, s)).toBeCloseTo((people(4) / senior.fix_seconds!) * DUTY_BEFORE_QA);
    const more = { ...s, staff: { "senior-dev": 8 } };
    expect(dutyFixRate(C, more)).toBeGreaterThan(dutyFixRate(C, s));
    // QA Automation brings it to full speed, and its speed upgrades make it faster.
    const qa = { ...s, upgrades: ["qa-automation"] };
    expect(dutyFixRate(C, qa)).toBeCloseTo(people(4) / senior.fix_seconds!);
    const fast = { ...s, upgrades: ["qa-automation", "ai-debugger"] };
    expect(dutyFixRate(C, fast)).toBeCloseTo(dutyFixRate(C, qa) / 0.4);
    expect(dutyFixRate(C, { ...s, bug_duty: 0.25 })).toBeCloseTo(dutyFixRate(C, s) / 4);
    expect(dutyFixRate(C, { ...s, strike: true })).toBeCloseTo(
      dutyFixRate(C, s) * C.balance.strike_factor,
    );
  });

  it("sends everyone back to code when no bug is open", () => {
    const s = studio({ bug_duty: 1, projects: [proj("clean", 1e9, 2)] });
    expect(T.dutyNow(s)).toBe(0);
    expect(written(s, T.advance(C, s, 10))).toBeCloseTo(teamLps(C, s) * 10, 6);
  });

  it("puts the whole team on bugs when there's no code left to write", () => {
    const done = { ...proj("done", 1000, 2, 10), done: 1000 };
    const s = studio({ projects: [done] });
    expect(T.dutyNow(s)).toBe(1);
    const later = T.advance(C, s, 60);
    expect(later.bank).toBe(s.bank); // nothing piles up in the LOC bank
    expect(later.projects[0].fixed).toBe(Math.floor(60 * dutyFixRate(C, s, undefined, 1)));
    // A paused project can't take code either.
    const paused = studio({ projects: [done, proj("paused", 1e9, 0)] });
    expect(T.dutyNow(paused)).toBe(1);
  });

  it("fixes the highest priority first and says when each project will be clean", () => {
    const low = { ...proj("low", 100, 1, 4), done: 100 };
    const high = { ...proj("high", 100, 3, 6), done: 100 };
    const s = studio({ projects: [low, high], bug_duty: 1 });
    expect(T.fixOrder(s).map((p) => p.id)).toEqual(["high", "low"]);
    const rate = T.fixRate(C, s);
    expect(T.bugsEta(C, s, "high")).toBeCloseTo(6 / rate);
    expect(T.bugsEta(C, s, "low")).toBeCloseTo(10 / rate);
    const later = T.advance(C, s, 6 / rate + 0.01);
    expect(T.openBugs(later, later.projects[1])).toBe(0);
    expect(T.openBugs(later, later.projects[0])).toBe(4);
    expect(T.bugsEta(C, fresh(), "nope")).toBeNull();
  });

  it("shows the coding rate and the fixing rate in the view", () => {
    const s = studio({ bug_duty: 0.25 });
    const d = T.derive(C, s);
    expect(d.dutyNow).toBe(0.25);
    expect(d.codeLps).toBeCloseTo(d.teamLps * 0.75);
    expect(d.fixRate).toBeCloseTo(dutyFixRate(C, s));
    expect(d.dutyRates).toHaveLength(BUG_DUTY_LEVELS.length);
    expect(d.dutyRates[4]).toBeCloseTo(dutyFixRate(C, s, undefined, 1));
  });
});

describe("sequels", () => {
  // Playtest: "a sequel didn't work the first time". Not reproduced; this pins down that
  // the first sequel of a fresh hit starts and ships with nothing else changed.
  it("start and ship on the first try at level 5", () => {
    let s = { ...days(fresh(), 0.5), xp: xpFor(C, 5), cash: 1e5 };
    s = T.startApp(C, s, spec(), "Typo");
    s = T.ship(C, finish(s, s.projects[0].id), s.projects[0].id);
    const orig = s.apps[0];
    s = T.startApp(C, s, { ...orig.spec, sequel_of: orig.id }, "Typo 2");
    const p = s.projects.find((x) => x.app?.sequel_of === orig.id)!;
    expect(p.name).toBe("Typo 2");
    s = finish(s, p.id);
    s = { ...s, projects: s.projects.map((x) => (x.id === p.id ? { ...x, fixed: x.bugs } : x)) };
    s = T.ship(C, s, p.id);
    expect(s.apps.map((a) => a.name)).toEqual(["Typo", "Typo 2"]);
    expect(s.apps[1].spec.sequel_of).toBe(orig.id);
  });
});

describe("team and money", () => {
  it("opens hiring only after the first contracts are delivered by hand", () => {
    let s = { ...fresh(), cash: 1e6 };
    expect(() => T.hire(C, s, "intern")).toThrow(/Deliver 3 contracts by hand first \(0\/3\)/);
    s = { ...s, stats: { ...s.stats, contracts_done: HIRE_AFTER_CONTRACTS - 1 } };
    expect(hireBlock(C, s, C.roles[0])).toMatch(/\(2\/3\)/);
    s = { ...s, stats: { ...s.stats, contracts_done: HIRE_AFTER_CONTRACTS } };
    expect(T.hire(C, s, "intern").staff.intern).toBe(1);
  });

  it("refuses to buy anything while cash is below zero (#143)", () => {
    const s = { ...hiring(), cash: -864, strike: true };
    expect(() => T.hire(C, s, "intern")).toThrow(/costs/);
  });

  it("hires within the office cap and pays salaries monthly", () => {
    let s = { ...hiring(), cash: 1e6 };
    s = T.hire(C, s, "intern");
    s = T.hire(C, s, "intern");
    s = T.hire(C, s, "junior-dev");
    expect(hireBlock(C, s, C.roles[0])).toMatch(/full/);
    const cash = s.cash;
    s = days(s, 30);
    expect(s.cash).toBeCloseTo(cash - 2 * 120 - 400, 0);
  });

  it("seats the best coders at desks and the rest work remote at half speed", () => {
    // The basement has no desks: everyone you hire there works from home.
    const [i, j] = ["intern", "junior-dev"].map((id) => C.roles.find((r) => r.id === id)!.lps);
    let s = { ...fresh(), staff: { intern: 1, "junior-dev": 1 } };
    expect(deskSplit(C, s)).toMatchObject({ intern: 0, "junior-dev": 0 });
    expect(T.derive(C, s)).toMatchObject({ atDesks: 0, remote: 2, desks: 0, remoteSeats: 3 });
    expect(T.derive(C, s).teamLps).toBeCloseTo((i + j) * C.balance.remote_output);
    // The garage has 4 desks: juniors (the better coders) get them before interns.
    s = { ...s, office: 2, staff: { intern: 3, "junior-dev": 2 } };
    expect(deskSplit(C, s)).toMatchObject({ "junior-dev": 2, intern: 2 });
    expect(T.derive(C, s).teamLps).toBeCloseTo(2 * j + 2 * i + i * C.balance.remote_output);
    // Training changes who is best: 10× interns outrank juniors.
    const e = { ...effects(C, s), roleMult: { intern: 10 } };
    expect(deskSplit(C, s, e)).toMatchObject({ intern: 3, "junior-dev": 1 });
    // Staff in a role catalog deleted take no desk.
    expect(deskSplit(C, { ...s, staff: { ghost: 4, intern: 1 } }).intern).toBe(1);
  });

  it("stops hiring when desks and remote seats are both full", () => {
    let s = { ...hiring(), office: 2, cash: 1e9 };
    for (let i = 0; i < 12; i++) s = T.hire(C, s, "intern");
    expect(T.derive(C, s)).toMatchObject({ atDesks: 4, remote: 8 });
    expect(hireBlock(C, s, C.roles[0])).toMatch(/4 desks, 8 remote/);
  });

  it("strikes when payroll bounces", () => {
    let s = { ...hiring(), cash: 500 };
    s = T.hire(C, s, "intern");
    s = { ...s, cash: 50 };
    s = days(s, 31);
    expect(s.strike).toBe(true);
    expect(s.news[0].text).toMatch(/strike/);
    s = { ...s, cash: 1000 };
    s = days(s, 1);
    expect(s.strike).toBe(false);
  });

  it("gates roles and upgrades by level and prerequisites, never by the date", () => {
    const s = { ...atLevel(10), cash: 1e9 };
    // 1 Jan 2000: roles, upgrades and offices from later years are on sale once the level is there.
    expect(() => T.hire(C, s, "dev-farm")).not.toThrow();
    expect(() => T.buyUpgrade(C, s, "ai-debugger")).toThrow(/QA Automation/);
    expect(() => T.hire(C, s, "ai-copilot")).toThrow(/level 11/);
    expect(() => T.hire(C, { ...atLevel(11), cash: 1e9 }, "ai-copilot")).not.toThrow();
    expect(() => T.buyUpgrade(C, s, "qa-speed-1")).toThrow(/QA Automation/);
    expect(() => T.buyUpgrade(C, s, "train-intern-10")).toThrow(/4 Interns/);
    const t = T.buyUpgrade(C, { ...fresh(), cash: 1e9 }, "mech-keyboard");
    expect(T.derive(C, t).locPerClick).toBe(6);
  });

  it("gates by studio level, not by date", () => {
    const s = { ...hiring(), cash: 1e9 };
    expect(() => T.hire(C, s, "senior-dev")).toThrow(/level 3/);
    expect(() => T.hire(C, s, "dev-farm")).toThrow(/level 6/);
    // A whole category opens at its system level, even for an item of a lower level.
    expect(() => T.buyUpgrade(C, s, "version-control")).toThrow(/level 5/);
    expect(() => T.buyUpgrade(C, { ...atLevel(5), cash: 1e9 }, "unit-tests")).not.toThrow(); // no date any more
    expect(() => T.unlock(C, s, "topic", "travel")).toThrow(/level 3/);
    expect(() => T.unlock(C, atLevel(3), "platform", "ios")).toThrow(/level 5/);
    expect(() => T.unlock(C, { ...atLevel(5), cash: 1e9 }, "platform", "ios")).not.toThrow();
    expect(() => T.moveOffice(C, s)).toThrow(/level 2/);
    expect(() => T.research(C, atLevel(3), "spreadsheet")).toThrow(/level 4/);
    expect(specProblem(C, s, spec())).toMatch(/level 2/);
  });

  it("click_team upgrades add a share of the team's LOC/s to every click", () => {
    const s = { ...atLevel(3), cash: 1e9, office: 2, staff: { intern: 2, "junior-dev": 1 } };
    // Level 3 (Code Snippets' level), in the Garage so all three have desks. 2 interns × 3 + 1 junior × 8 = 14 LOC/s; 4% + 5% of it on top of the 4-LOC click.
    expect(() => T.buyUpgrade(C, { ...s, xp: 0 }, "code-snippets")).toThrow(/level 3/);
    const t = T.buyUpgrade(C, T.buyUpgrade(C, s, "keyboard-shortcuts"), "code-snippets");
    expect(T.derive(C, t).teamLps).toBe(14);
    expect(T.derive(C, t).locPerClick).toBeCloseTo(4 + 0.09 * 14);
    // No projects yet, so the code goes to the bank.
    expect(t.projects).toHaveLength(0);
    expect(T.writeCode(C, t, 10).bank - t.bank).toBeCloseTo(10 * (4 + 0.09 * 14));
  });

  it("gates every click_team upgrade by studio level, not by year", () => {
    const clickTeam = C.upgrades.filter((u) => u.effect === "click_team");
    expect(clickTeam).toHaveLength(6);
    for (const u of clickTeam) expect(u.year).toBe(C.balance.start_year);
    expect(clickTeam.map((u) => u.level)).toEqual([1, 3, 5, 8, 12, 16]);
    // Half a second of the team's output per click once all six are bought.
    expect(clickTeam.reduce((a, u) => a + u.value, 0)).toBeCloseTo(0.5);
  });

  it("moves office and unlocks R&D", () => {
    let s = { ...atLevel(5), cash: 1e9 };
    s = T.moveOffice(C, s);
    expect(s.office).toBe(2);
    // Coworking (2001 in history) opens at level 5, so it's on sale in January 2000.
    s = T.moveOffice(C, s);
    expect(s.office).toBe(3);
    expect(isAvailable(C, s, "topic", "travel")).toBe(false);
    s = T.unlock(C, s, "topic", "travel");
    expect(isAvailable(C, s, "topic", "travel")).toBe(true);
    s = T.unlock(C, s, "platform", "ios");
    expect(isAvailable(C, s, "platform", "ios")).toBe(true);
    // Windows Phone is still discontinued in 2018: the calendar can take things away.
    const late = { ...s, day: 18.5 * 360 };
    expect(() => T.unlock(C, late, "platform", "windows-phone")).toThrow(/Discontinued/);
  });

  it("lets go of staff whose role left the catalog", () => {
    const s = { ...fresh(), staff: { ghost: 2 } };
    expect(T.fire(C, s, "ghost").staff.ghost).toBe(1);
  });

  it("un-pauses when you fix a bug", () => {
    let s = days(appMaker(), 0.5);
    s = T.startApp(C, s, spec(), "Typo");
    s = finish(s, s.projects[0].id);
    s = T.setPaused(C, s, true);
    expect(T.answerBug(C, s, s.projects[0].id, false).paused).toBe(false);
  });

  it("un-pauses when you write code", () => {
    const s = T.setPaused(C, fresh(), true);
    expect(T.advance(C, s, 10).day).toBe(0);
    expect(T.writeCode(C, s, 1).paused).toBe(false);
  });

  it("banks LOC when no project needs it", () => {
    let s = T.writeCode(C, appMaker(), 10);
    expect(s.bank).toBe(40);
    s = days(s, 0.5);
    s = T.startApp(C, s, spec(), "Typo");
    s = T.pourBank(C, s, s.projects[0].id);
    expect(s.bank).toBe(0);
    expect(s.projects[0].done).toBe(40);
  });
});

describe("apps", () => {
  it("checks the spec", () => {
    const s = appMaker();
    expect(specProblem(C, s, spec())).toBeNull();
    expect(specProblem(C, s, spec({ size: "medium" }))).toMatch(/level 4/);
    expect(specProblem(C, s, spec({ genre: "social-media" }))).toMatch(/genre/);
    expect(specProblem(C, s, spec({ platforms: [] }))).toMatch(/platform/);
    expect(specProblem(C, s, spec({ features: ["search", "export-pdf", "offline-mode"] }))).toMatch(
      /2 features/,
    );
    expect(specProblem(C, s, spec({ genre: "word-processor", platforms: ["console"] }))).toMatch(
      /platform/,
    );
  });

  it("pays a feature back more than the code it adds, even without a fit", () => {
    const s = appMaker();
    // User Accounts is neutral for a word processor: +6% code, no appeal.
    expect(fitOf(C, "user-accounts", "word-processor", "education")).toBe("neutral");
    const plain = quote(C, s, spec());
    const more = quote(C, s, spec({ features: ["user-accounts"] }));
    const f = C.features.find((x) => x.id === "user-accounts")!;
    expect(more.code).toBeCloseTo(1 + FEATURE_PAYBACK * f.loc);
    expect(more.breakdown.features).toBe(1);
    expect(more.lifetime / plain.lifetime).toBeCloseTo(more.code);
    expect(more.lifetime / more.loc).toBeGreaterThan(plain.lifetime / plain.loc);
    expect(plain.code).toBe(1);
  });

  it("gives a Bad-fit feature's code no payback", () => {
    const s = appMaker();
    // Export to PDF is a Bad fit for a video game.
    expect(fitOf(C, "export-pdf", "video-game", "education")).toBe("bad");
    const game = (features: string[]) =>
      quote(C, s, spec({ genre: "video-game", features, platforms: ["windows"] }));
    expect(game(["export-pdf"]).code).toBe(1);
    expect(game(["export-pdf"]).lifetime).toBeLessThan(game([]).lifetime);
  });

  it("rewards synergy, fitting features and the right model", () => {
    const s = fresh();
    const good = quote(C, s, spec({ features: ["search", "export-pdf"] }));
    const bad = quote(C, s, spec({ genre: "accounting", topic: "music", model: "ads" }));
    expect(good.appeal).toBeGreaterThan(bad.appeal * 2);
    expect(good.review).toBeGreaterThan(bad.review);
    expect(good.loc).toBeGreaterThan(quote(C, s, spec()).loc);
  });

  it("charges for extra platforms and open bugs", () => {
    const s = fresh();
    const one = quote(C, s, spec());
    const two = quote(C, s, spec({ platforms: ["windows", "web"] }));
    expect(two.loc).toBe(Math.round(one.loc * 1.35));
    expect(two.reach).toBeCloseTo(1.4);
    const buggy = quote(C, s, spec(), 3);
    expect(buggy.appeal).toBeCloseTo(one.appeal * 0.88 ** 3);
    expect(buggy.review).toBeLessThan(one.review);
  });

  it("publishes, earns over its lifespan and sunsets", () => {
    let s = days(appMaker(), 0.5);
    s = T.startApp(C, s, spec({ model: "subscription" }), "Quill");
    const id = s.projects[0].id;
    s = finish(s, id);
    while (T.openBugs(s, s.projects[0]) > 0) s = T.answerBug(C, s, id, true);
    expect(T.openBugs(s, s.projects[0])).toBe(0);
    s = T.ship(C, s, id);
    const app = s.apps[0];
    expect(app.review).toBeGreaterThan(1);
    expect(s.known_pairs).toContain("word-processor:education");
    expect(s.researched).toContain("word-processor");
    const cash = s.cash;
    s = days(s, app.lifespan_days + 30);
    const earned = s.apps[0].earned;
    expect(earned).toBeGreaterThan(app.lifetime * 0.5);
    expect(earned).toBeLessThan(app.lifetime * 1.6);
    expect(appStatus(s.apps[0], s.day)).toBe("sunset");
    expect(s.cash).toBeGreaterThan(cash);
  });

  it("counts apps on the go: in development, then selling until sunset", () => {
    let s = days(appMaker(), 0.5);
    expect(appsGoing(s)).toBe(0);
    s = T.startApp(C, s, spec({ model: "subscription" }), "Quill");
    expect(appsGoing(s)).toBe(1);
    const id = s.projects[0].id;
    s = finish(s, id);
    while (T.openBugs(s, s.projects[0]) > 0) s = T.answerBug(C, s, id, true);
    s = T.ship(C, s, id);
    expect(s.projects).toHaveLength(0);
    expect(appsGoing(s)).toBe(1);
    s = days(s, s.apps[0].lifespan_days + 1);
    expect(appsGoing(s)).toBe(0);
  });

  it("pays a launch lump for paid apps", () => {
    let s = days(appMaker(), 0.5);
    s = T.startApp(C, s, spec(), "Quill");
    s = finish(s, s.projects[0].id);
    const before = s.cash;
    s = T.ship(C, s, s.projects[0].id);
    expect(s.cash - before).toBeCloseTo(s.apps[0].lifetime * C.balance.paid_launch_share);
  });

  it("revenue curves add up to 1", () => {
    for (const m of ["paid", "subscription", "ads"] as const) {
      expect(curveShare(m, 0)).toBe(0);
      expect(curveShare(m, 1)).toBe(1);
      expect(curveShare(m, 0.999)).toBeCloseTo(1, 2);
      let prev = 0;
      for (let u = 0.05; u <= 1; u += 0.05) {
        const v = curveShare(m, u);
        expect(v).toBeGreaterThanOrEqual(prev);
        prev = v;
      }
    }
    expect(curveShare("paid", 0.15)).toBeGreaterThan(curveShare("subscription", 0.15));
  });

  // Playtest 2026-11-28: "Paid Upfront is too OP … lower revenue much faster".
  it("sells paid apps fast: most of it by a tenth of the lifespan, nearly all by a third", () => {
    expect(curveShare("paid", 0.1)).toBeGreaterThan(0.75);
    expect(curveShare("paid", 1 / 3)).toBeGreaterThan(0.99);
    expect(curveShare("subscription", 1 / 3)).toBeLessThan(0.4);
  });

  it("gives a paid app paid_lifetime of what the same app earns sold another way", () => {
    const s = appMaker();
    // Lifetime and appeal both carry the model's fit; take it out to compare like for like.
    const perFit = (c: typeof C, model: AppSpec["model"]) => {
      const q = quote(c, s, spec({ model }));
      return { lifetime: q.lifetime / q.breakdown.model, appeal: q.appeal / q.breakdown.model };
    };
    const paid = perFit(C, "paid");
    const sub = perFit(C, "subscription");
    expect(paid.lifetime / sub.lifetime).toBeCloseTo(C.balance.paid_lifetime!, 6);
    expect(C.balance.paid_lifetime).toBeLessThan(1);
    // Only the money: the review (and the XP that comes with it) doesn't pay for it.
    expect(paid.appeal).toBeCloseTo(sub.appeal, 9);
    // Content cached from a catalog before migration 0011 has no paid_lifetime: read as 1.
    const old = { ...C, balance: { ...C.balance, paid_lifetime: undefined } };
    expect(perFit(old, "paid").lifetime / perFit(old, "subscription").lifetime).toBeCloseTo(1, 6);
  });

  it("keeps the launch week about where it was before the nerf (0.25 of the old lifetime)", () => {
    const week = C.balance.paid_launch_share * C.balance.paid_lifetime!;
    expect(week).toBeGreaterThan(0.22);
    expect(week).toBeLessThan(0.28);
  });
});

describe("market", () => {
  it("interpolates curves and reach", () => {
    expect(curveAt([1, 2, 3, 4, 5, 6], 2002.5)).toBeCloseTo(1.5);
    expect(curveAt([1, 2, 3, 4, 5, 6], 2040)).toBe(6);
    expect(
      pointsAt(
        [
          [2008, 0.2],
          [2010, 0.6],
        ],
        2007,
      ),
    ).toBe(0);
    expect(
      pointsAt(
        [
          [2008, 0.2],
          [2010, 0.6],
        ],
        2009,
      ),
    ).toBeCloseTo(0.4);
  });

  it("lets a better app win against a rival", () => {
    expect(competition(C, "social-media", "education", 9.5, 2004, 2004.5)).toBeGreaterThan(1);
    expect(competition(C, "social-media", "education", 5, 2004, 2004.5)).toBeLessThan(0.6);
    expect(competition(C, "social-media", "education", 5, 2003.5, 2003.5)).toBe(1); // none launched yet
    expect(competition(C, "social-media", "music", 5, 2004, 2004.5)).toBeGreaterThan(
      competition(C, "social-media", "education", 5, 2004, 2004.5),
    );
  });

  it("names two trending genres and spots saturation", () => {
    const s = fresh();
    const t = trending(C, s);
    expect(t.genres).toHaveLength(2);
    expect(t.topics).toHaveLength(2);
    const later = { ...s, day: 360 * 4.3 };
    expect(isSaturated(C, later, "social-media")).toBe(false);
    expect(isSaturated(C, { ...s, day: 360 * 6.5 }, "social-media")).toBe(false);
  });

  it("headlines rivals already on the market when you publish", () => {
    let s = { ...appMaker(), day: 360 * 4.3, unlocked: ["genre:social-media"] };
    s = days(s, 1); // Facelog (Feb 2004) is announced before the app exists
    s = T.startApp(C, s, spec({ genre: "social-media", topic: "education" }), "Campus");
    s = finish(s, s.projects[0].id);
    s = T.ship(C, s, s.projects[0].id);
    expect(s.apps[0].rivals_seen).toContain("facelog");
    expect(s.news.some((n) => n.text.includes("Facelog"))).toBe(true);
  });

  it("announces rivals on their launch date", () => {
    let s = { ...fresh(), day: 360 * 4 + 25 };
    s = days(s, 10);
    expect(s.news.some((n) => n.text.startsWith("Facelog launched"))).toBe(true);
  });

  it("announces a must-have when users start expecting it", () => {
    let s = { ...fresh(), day: 360 * 2 - 0.5 };
    s = days(s, 1);
    expect(
      s.news.some(
        (n) => n.text === "User Accounts is now a must-have. Users expect it in their apps.",
      ),
    ).toBe(true);
    const count = s.news.filter((n) => n.text.includes("User Accounts is now a must-have")).length;
    s = days(s, 1);
    expect(s.news.filter((n) => n.text.includes("User Accounts is now a must-have"))).toHaveLength(
      count,
    );
  });

  it("scopes genre must-haves and does not backfill old headlines", () => {
    let s = {
      ...fresh(),
      day: dayOfYear(C, 2008) + 1,
      unlocked: ["genre:video-game"],
    };
    s = days(s, 1);
    expect(s.news.some((n) => n.text.includes("Search is now a must-have"))).toBe(false);
    expect(
      s.news.some((n) => n.text.includes("Multiplayer is now a must-have for Video Game")),
    ).toBe(false);
    expect(s.announced).toContain("must-have:search");
    expect(s.announced).toContain("must-have:multiplayer");
  });
});

describe("determinism", () => {
  it("gives the same game for the same seed and actions", () => {
    const run = () => {
      let s = fresh();
      s = days(s, 40);
      s = T.acceptOffer(C, s, s.offers[1].id);
      s = T.writeCode(C, s, 50);
      return days(s, 20);
    };
    expect(run()).toEqual(run());
  });
});

describe("time is the same however it is split into ticks", () => {
  it("runs payroll on the 1st whatever the tick size", () => {
    const start: Save = { ...fresh(), day: 29.6, cash: 50, staff: { intern: 1 }, paid_month: 0 };
    const one = T.advance(C, start, 1 * C.balance.seconds_per_day);
    const two = T.advance(
      C,
      T.advance(C, start, 0.8 * C.balance.seconds_per_day),
      0.2 * C.balance.seconds_per_day,
    );
    expect(one.day).toBeCloseTo(two.day);
    expect(one.stats.loc_written).toBeCloseTo(two.stats.loc_written);
    expect(one.cash).toBeCloseTo(two.cash);
    expect(one.strike).toBe(true);
  });

  it("ignores time and clicks that aren't real numbers", () => {
    const s = fresh();
    expect(T.advance(C, s, Infinity)).toBe(s);
    expect(T.advance(C, s, NaN)).toBe(s);
    expect(T.writeCode(C, s, NaN)).toBe(s);
    expect(T.writeCode(C, s, 1.5)).toBe(s);
  });

  it("starts dated events and rivals exactly on the 1st of their month", () => {
    const march2000 = dayOfYear(C, 2000) + 2 * C.balance.days_per_month;
    const ids = (d: number) => activeEvents(C, yearAt(C, d)).map((e) => e.id);
    expect(ids(march2000 - 0.01)).not.toContain("dotcom-bust");
    expect(ids(march2000)).toContain("dotcom-bust");
  });

  it("keeps the trending list for the whole month", () => {
    const s = fresh();
    const m = 24 * C.balance.days_per_month;
    expect(trending(C, s, m + 29.9)).toEqual(trending(C, s, m));
  });
});

describe("contracts after review", () => {
  it("refuses an expired offer even before the board refreshes", () => {
    let s = days(fresh(), 0.5);
    const offer = s.offers[0];
    s = { ...s, day: offer.expires_day + 0.1, next_offer_day: offer.expires_day + 5 };
    expect(() => T.acceptOffer(C, s, offer.id)).toThrow(RuleError);
  });

  it("drops expired offers from the board as they expire", () => {
    let s = days(fresh(), 0.5);
    const offer = s.offers[0];
    s = { ...s, next_offer_day: offer.expires_day + 50 };
    s = days(s, offer.expires_day - s.day + 1);
    expect(s.offers.some((o) => o.id === offer.id)).toBe(false);
  });

  it("gives a team of interns buggier contracts than a team of seniors", () => {
    const base = days(fresh(), 0.5);
    const offer = { ...base.offers[0], bugs: 4 };
    const withTeam = (staff: Record<string, number>) =>
      T.acceptOffer(C, { ...base, staff, offers: [offer] }, offer.id).projects[0].bugs;
    expect(withTeam({ intern: 3 })).toBeGreaterThan(withTeam({ "senior-dev": 3 }));
  });

  it("ends a strike as soon as a delivery pays the debt", () => {
    let s = days(fresh(), 0.5);
    s = T.acceptOffer(C, s, s.offers[0].id);
    const id = s.projects[0].id;
    s = finish(s, id);
    while (T.openBugs(s, s.projects[0]) > 0) s = T.answerBug(C, s, id, true);
    s = { ...s, cash: -50, strike: true, staff: { intern: 1 } };
    s = T.ship(C, s, id);
    expect(s.cash).toBeGreaterThan(0);
    expect(s.strike).toBe(false);
  });
});

describe("apps after review", () => {
  it("prices the same platforms the same in any order", () => {
    const s = fresh();
    expect(appLoc(C, s, spec({ platforms: ["windows", "linux"] }))).toBe(
      appLoc(C, s, spec({ platforms: ["linux", "windows"] })),
    );
  });

  it("lets your stronger app take users from your weaker one, never the reverse", () => {
    const s = fresh();
    const weak = {
      ...T.newGame("x", 1, C).apps,
      id: "a1",
      spec: spec(),
      review: 5,
      launch_day: 0,
      lifespan_days: 300,
    };
    const strong = { ...weak, id: "a2", review: 9 };
    const both = { ...s, apps: [weak, strong] } as unknown as Save;
    expect(cannibalization(C, both, weak, 10)).toBeLessThan(0.5);
    expect(cannibalization(C, both, strong, 10)).toBe(1);
  });

  it("loses a retired platform's reach and won't launch on retired platforms only", () => {
    let s: Save = { ...fresh(), day: dayOfYear(C, 2017.9), xp: 1e6 };
    s.unlocked = [...s.unlocked, "platform:windows-phone"];
    s = T.startApp(C, s, spec({ platforms: ["windows-phone"] }), "Tiles");
    const id = s.projects[0].id;
    s = finish(s, id);
    while (T.openBugs(s, s.projects[0]) > 0) s = T.answerBug(C, s, id, true);
    const later = { ...s, day: dayOfYear(C, 2018) + 1 };
    expect(() => T.ship(C, later, id)).toThrow(RuleError);
    const shipped = T.ship(C, s, id);
    const app = shipped.apps[0];
    const d = dayOfYear(C, 2018) + 10;
    expect(earnedBetween(C, shipped, app, d, d + 5)).toBe(0);
  });

  it("only gives Giant Slayer for apps still on sale", () => {
    let s = days(appMaker(), 0.5);
    s = T.startApp(C, s, spec(), "Quill");
    const id = s.projects[0].id;
    s = finish(s, id);
    s = T.ship(C, s, id);
    s = { ...s, apps: [{ ...s.apps[0], review: 10, lifespan_days: 1 }] };
    s = days(s, 800);
    expect(s.achievements).not.toContain("giant-slayer");
  });

  it("grants Survived the Crash only for being solvent on 1 January 2003", () => {
    const eve = { ...fresh(), day: dayOfYear(C, 2003) - 0.5, paid_month: 35 };
    expect(days({ ...eve, cash: -100 }, 2).achievements).not.toContain("survived-crash");
    expect(days({ ...eve, cash: 100 }, 2).achievements).toContain("survived-crash");
    const after = { ...fresh(), day: dayOfYear(C, 2003) + 1, paid_month: 36, cash: 100 };
    expect(days(after, 2).achievements).not.toContain("survived-crash");
  });
});
