// The production breakdown in the Stats window: who writes how much code, what the strike
// costs, where bugs come from and whether each role earns its salary. Pure functions of the
// save and the content, built on the same rules the engine uses (rules.ts).

import { rawBugRange } from "./apps";
import type { Content, Save } from "./model";
import {
  deskSplit,
  effects,
  locPerClick,
  rateAt,
  roleLps,
  salaries,
  teamBugRate,
  autofixSeconds,
  dutyFixRate,
} from "./rules";
import { openBugs, spawnedBugs } from "./tycoon";

export interface RoleLine {
  id: string;
  name: string;
  count: number;
  /** How many of them work from home, at `balance.remote_output` (rules.ts `deskSplit`). */
  remote: number;
  /** LOC/s of one of them at a desk right now (upgrades and strike included). */
  lpsEach: number;
  /** LOC/s of all of them right now. */
  lps: number;
  /** Their upgrade multiplier (role training × team upgrades); 1 = none. */
  boost: number;
  /** LOC/s the strike is costing on this role right now. */
  strikeLoss: number;
  /** Share of the team's LOC/s, 0-1. */
  share: number;
  bugRate: number;
  /** Share of the team's bugs (LOC × bug rate), 0-1. */
  bugShare: number;
  salaryPerMonth: number;
  /** What a month of their code is worth at today's base $/LOC (contracts pay a premium on top). */
  valuePerMonth: number;
  /** What a month of their code is worth minus their salary; below 0, they cost more than they write. */
  netPerMonth: number;
}

export interface ProjectBugs {
  id: string;
  name: string;
  kind: "contract" | "app";
  total: number;
  spawned: number;
  fixed: number;
  open: number;
  /** Apps: bugs the extra platforms and features add before the team multiplier. */
  fromSpec: number;
}

export interface Production {
  roles: RoleLine[];
  founder: { locPerClick: number; clicksPerSecond: number; lps: number; clicks: number };
  teamLps: number;
  /** Team LOC/s with no strike. */
  teamLpsFull: number;
  /** Team plus the founder's clicking. */
  totalLps: number;
  striking: boolean;
  strikeLoss: number;
  /** LOC/s the upgrades add to the team (strike ignored). */
  upgradeGain: number;
  bugs: {
    /** LOC-weighted bug rate of the team; 1 when it's just you. */
    teamRate: number;
    /** DevOps upgrades and achievements, floor included. */
    devops: number;
    /** What every new project's bug count is multiplied by. */
    multiplier: number;
    projects: ProjectBugs[];
    byHand: number;
    auto: number;
    /** Seconds per automatic fix, or null before QA Automation. */
    autofixSeconds: number | null;
    /** Bug duty: the share of the team set to fix bugs, and what they fix per second. */
    duty: number;
    dutyPerSecond: number;
  };
  money: {
    salariesPerMonth: number;
    valuePerMonth: number;
    appIncomePerMonth: number;
    /** $ per LOC at today's date. */
    rate: number;
  };
}

/** Real seconds in one in-game month. */
export const secondsPerMonth = (c: Content) => c.balance.seconds_per_day * c.balance.days_per_month;

export function production(c: Content, save: Save, clicksPerSecond = 0): Production {
  const e = effects(c, save);
  const calm = { ...save, strike: false };
  const rate = rateAt(c, save.day);
  const month = secondsPerMonth(c);

  const hired = c.roles
    .filter((r) => (save.staff[r.id] ?? 0) > 0)
    .sort((a, b) => a.order - b.order);
  // People without a desk write at remote_output, as in the engine's teamLps.
  const atDesk = deskSplit(c, save, e);
  const people = (id: string) => {
    const n = save.staff[id] ?? 0;
    return atDesk[id] + (n - atDesk[id]) * c.balance.remote_output;
  };
  const lines = hired.map((r) => {
    const count = save.staff[r.id] ?? 0;
    const lpsEach = roleLps(c, save, r, e);
    const lps = people(r.id) * lpsEach;
    const full = people(r.id) * roleLps(c, calm, r, e);
    return {
      id: r.id,
      name: r.name,
      count,
      remote: count - atDesk[r.id],
      lpsEach,
      lps,
      boost: (e.roleMult[r.id] ?? 1) * e.teamMult,
      strikeLoss: full - lps,
      bugRate: r.bug_rate,
      salaryPerMonth: count * r.salary,
      valuePerMonth: lps * month * rate,
      netPerMonth: lps * month * rate - count * r.salary,
      bugWeight: count * r.lps * r.bug_rate,
    };
  });
  const teamLps = lines.reduce((s, l) => s + l.lps, 0);
  const strikeLoss = lines.reduce((s, l) => s + l.strikeLoss, 0);
  const teamLpsFull = teamLps + strikeLoss;
  const baseLps = hired.reduce((s, r) => s + people(r.id) * r.lps, 0);
  const bugWeight = lines.reduce((s, l) => s + l.bugWeight, 0);
  const roles: RoleLine[] = lines.map(({ bugWeight: w, ...l }) => ({
    ...l,
    share: teamLps > 0 ? l.lps / teamLps : 0,
    bugShare: bugWeight > 0 ? w / bugWeight : 0,
  }));

  const perClick = locPerClick(c, save, e);
  const cps = Math.max(0, clicksPerSecond);
  const teamRate = teamBugRate(c, save);

  const projects: ProjectBugs[] = save.projects.map((p) => {
    let fromSpec = 0;
    if (p.app) {
      const base = c.balance.apps[p.app.size].bugs[0];
      fromSpec = rawBugRange(c, p.app)[0] - base;
    }
    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      total: p.bugs,
      spawned: spawnedBugs(save, p),
      fixed: p.fixed,
      open: openBugs(save, p),
      fromSpec,
    };
  });

  return {
    roles,
    founder: {
      locPerClick: perClick,
      clicksPerSecond: cps,
      lps: cps * perClick,
      clicks: save.stats.clicks,
    },
    teamLps,
    teamLpsFull,
    totalLps: teamLps + cps * perClick,
    striking: save.strike,
    strikeLoss,
    upgradeGain: teamLpsFull - baseLps,
    bugs: {
      teamRate,
      devops: e.bugMult,
      multiplier: teamRate * e.bugMult,
      projects,
      byHand: save.stats.bugs_by_hand,
      auto: save.stats.bugs_auto,
      autofixSeconds: autofixSeconds(c, save, e),
      duty: save.bug_duty ?? 0,
      dutyPerSecond: dutyFixRate(c, save, e),
    },
    money: {
      salariesPerMonth: salaries(c, save),
      valuePerMonth: teamLps * month * rate,
      appIncomePerMonth: save.apps.reduce((s, a) => s + a.rate, 0) * c.balance.days_per_month,
      rate,
    },
  };
}

/** One reading of the click counter at a time in ms. */
export interface ClickSample {
  t: number;
  clicks: number;
}

/** Clicks per second over the samples in the last `windowMs` (0 with fewer than two). */
export function clickRate(samples: ClickSample[], now: number, windowMs = 5000): number {
  const recent = samples.filter((s) => now - s.t <= windowMs);
  if (recent.length === 0) return 0;
  const first = recent[0];
  const last = recent[recent.length - 1];
  // Measure up to now, so the rate falls back to 0 when the player stops clicking.
  const span = Math.max(1000, now - first.t);
  return Math.max(0, last.clicks - first.clicks) / (span / 1000);
}
