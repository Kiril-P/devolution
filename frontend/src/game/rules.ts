// Calendar, prices, gates and derived numbers (docs/game-design-v3.md §1-3, §7). Pure
// functions of the save and the content. progression's validator
// (services/progression/app/domain/saves.py) mirrors the prices and the bounds.

import type { Content, GameSystem, Office, Role, Save, Upgrade, UpgradeCategory } from "./model";

export class RuleError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function fail(code: string, message: string): never {
  throw new RuleError(code, message);
}

// ---------------------------------------------------------------- calendar

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const daysPerYear = (c: Content) => c.balance.days_per_month * 12;
/** The year as a fraction: 2004.5 is 1 July 2004. */
export const yearAt = (c: Content, day: number) => c.balance.start_year + day / daysPerYear(c);
export const dayOfYear = (c: Content, year: number) =>
  (year - c.balance.start_year) * daysPerYear(c);
export const monthIndex = (c: Content, day: number) => Math.floor(day / c.balance.days_per_month);
/** 1-12. */
export const monthOfYear = (c: Content, day: number) => (monthIndex(c, day) % 12) + 1;

export function dateLabel(c: Content, day: number): string {
  const m = monthIndex(c, day);
  const d = Math.floor(day - m * c.balance.days_per_month) + 1;
  return `${d} ${MONTHS[m % 12]} ${c.balance.start_year + Math.floor(m / 12)}`;
}

export function monthLabel(_c: Content, year: number): string {
  const m = Math.floor((year - Math.floor(year)) * 12 + 1e-6);
  return `${MONTHS[m]} ${Math.floor(year)}`;
}

// ---------------------------------------------------------------- money

/** $ per line of code at this day: the era's inflation. */
export const rateAt = (c: Content, day: number) =>
  c.balance.rate * Math.pow(c.balance.rate_growth, yearAt(c, day) - c.balance.start_year);

export const hirePrice = (c: Content, role: Role, owned: number) =>
  Math.round(role.hire * Math.pow(c.balance.hire_growth, owned));

export const xpFor = (c: Content, level: number) =>
  Math.round(c.balance.xp_base * Math.pow(Math.max(0, level - 1), c.balance.xp_power));

export function levelOf(c: Content, xp: number): number {
  let level = 1;
  while (level < c.balance.max_level && xp >= xpFor(c, level + 1)) level++;
  return level;
}

/** R&D gets cheaper by rnd_discount_per_level for every level past 7 (max 50%). */
export function rndPrice(c: Content, cost: number, level: number): number {
  const discount = Math.min(0.5, Math.max(0, level - 7) * c.balance.rnd_discount_per_level);
  return Math.round(cost * (1 - discount));
}

/** The level's name ("Studio"); levels past the list keep the last name. */
export function levelTitle(c: Content, level: number): string {
  const titles = c.balance.level_titles ?? [];
  return titles[Math.min(level, titles.length) - 1] ?? `Level ${level}`;
}

/** The level a part of the game opens at. Content from before levels gated it: open (1). */
export const systemLevel = (c: Content, system: GameSystem) =>
  c.balance.system_levels?.[system] ?? 1;

/** The part of the game each upgrade category belongs to; office upgrades are always open. */
export const CATEGORY_SYSTEM: Record<UpgradeCategory, GameSystem | null> = {
  rnd: "rnd",
  training: "training",
  devops: "devops",
  office: null,
};

/** "Needs studio level N." when the studio is below `level`, or null. */
export function levelBlock(c: Content, save: Save, level: number | undefined): string | null {
  const need = level ?? 1;
  return levelOf(c, save.xp) < need ? `Needs studio level ${need}.` : null;
}

export const systemBlock = (c: Content, save: Save, system: GameSystem) =>
  levelBlock(c, save, systemLevel(c, system));

// ---------------------------------------------------------------- lookups

export function byId<T extends { id: string }>(items: T[], id: string, what = "item"): T {
  const found = items.find((i) => i.id === id);
  if (!found) fail("not_found", `No ${what} called ${id}.`);
  return found;
}

export const officeOf = (c: Content, save: Save): Office =>
  c.offices.find((o) => o.number === save.office) ?? c.offices[0];

export const nextOffice = (c: Content, save: Save): Office | undefined =>
  c.offices.find((o) => o.number === save.office + 1);

export type UnlockKind = "genre" | "topic" | "platform" | "feature";

export function unlockables(c: Content, kind: UnlockKind) {
  return kind === "genre"
    ? c.genres
    : kind === "topic"
      ? c.topics
      : kind === "platform"
        ? c.platforms
        : c.features;
}

/**
 * Owned (bought or free from the start) and, for platforms, not discontinued yet. The
 * release `year` is no gate: the studio level and the price are (docs/game-design-v3.md §6.8).
 */
export function isAvailable(c: Content, save: Save, kind: UnlockKind, id: string): boolean {
  const def = unlockables(c, kind).find((d) => d.id === id);
  if (!def) return false;
  const year = yearAt(c, save.day);
  if (kind === "platform") {
    const until = c.platforms.find((p) => p.id === id)?.until;
    if (until != null && year >= until) return false;
  }
  return def.start || save.unlocked.includes(`${kind}:${id}`);
}

// ---------------------------------------------------------------- effects

export interface Effects {
  clickAdd: number;
  clickMult: number;
  /** Each click also writes this many seconds of the team's LOC/s. */
  clickTeam: number;
  teamMult: number;
  roleMult: Record<string, number>;
  bugMult: number;
  revenueMult: number;
  lifespanMult: number;
  autofix: boolean;
  autofixMult: number;
  slotAdd: number;
  platformLoc: number;
}

export function effects(c: Content, save: Save): Effects {
  const e: Effects = {
    clickAdd: 0,
    clickMult: 1,
    clickTeam: 0,
    teamMult: 1,
    roleMult: {},
    bugMult: 1,
    revenueMult: 1,
    lifespanMult: 1,
    autofix: false,
    autofixMult: 1,
    slotAdd: 0,
    platformLoc: Infinity,
  };
  for (const id of save.upgrades) {
    const u = c.upgrades.find((x) => x.id === id);
    if (!u) continue;
    if (u.effect === "click_add") e.clickAdd += u.value;
    else if (u.effect === "click_mult") e.clickMult *= u.value;
    else if (u.effect === "click_team") e.clickTeam += u.value;
    else if (u.effect === "team_mult") e.teamMult *= u.value;
    else if (u.effect === "role_mult" && u.target)
      e.roleMult[u.target] = (e.roleMult[u.target] ?? 1) * u.value;
    else if (u.effect === "bug_mult") e.bugMult *= u.value;
    else if (u.effect === "revenue_mult") e.revenueMult *= u.value;
    else if (u.effect === "lifespan_mult") e.lifespanMult *= u.value;
    else if (u.effect === "autofix_unlock") e.autofix = true;
    else if (u.effect === "autofix_mult") e.autofixMult *= u.value;
    else if (u.effect === "slot_add") e.slotAdd += u.value;
    else if (u.effect === "platform_loc") e.platformLoc = Math.min(e.platformLoc, u.value);
  }
  if (save.achievements.includes("zero-bugs")) e.bugMult *= 0.95;
  e.bugMult = Math.max(c.balance.devops_bug_floor, e.bugMult);
  return e;
}

/** Base click × click multipliers, plus `clickTeam` seconds of the team's output (strike included). */
export const locPerClick = (c: Content, save: Save, e = effects(c, save)) =>
  (c.balance.click_loc + e.clickAdd) * e.clickMult + e.clickTeam * teamLps(c, save, e);

/** One unit of this role's LOC/s right now (strike included). */
export function roleLps(c: Content, save: Save, role: Role, e = effects(c, save)): number {
  const strike = save.strike ? c.balance.strike_factor : 1;
  return role.lps * (e.roleMult[role.id] ?? 1) * e.teamMult * strike;
}

/** Everyone the office holds: people at desks plus people working from home. */
export const officeCap = (o: Office) => o.desks + o.remote;

/** Roles in the order they get desks: most LOC/s per person first, ties by role order. */
export function deskOrder(c: Content, e: Effects): Role[] {
  const perPerson = (r: Role) => r.lps * (e.roleMult[r.id] ?? 1) * e.teamMult;
  return [...c.roles].sort((a, b) => perPerson(b) - perPerson(a) || a.order - b.order);
}

/**
 * How many of each role sit at a desk (design §3.2). Desks go to whoever writes the most
 * LOC/s per person, ties by role order; everyone else works from home at `remote_output`.
 * The founder needs no desk. Staff in a role catalog has since deleted take none.
 */
export function deskSplit(c: Content, save: Save, e = effects(c, save)): Record<string, number> {
  let free = officeOf(c, save).desks;
  const atDesk: Record<string, number> = {};
  for (const r of deskOrder(c, e)) {
    const n = Math.min(save.staff[r.id] ?? 0, free);
    atDesk[r.id] = n;
    free -= n;
  }
  return atDesk;
}

export function teamLps(
  c: Content,
  save: Save,
  e = effects(c, save),
  ignoreStrike = false,
): number {
  const s = ignoreStrike ? { ...save, strike: false } : save;
  const atDesk = deskSplit(c, save, e);
  return c.roles.reduce((sum, r) => {
    const n = save.staff[r.id] ?? 0;
    const people = atDesk[r.id] + (n - atDesk[r.id]) * c.balance.remote_output;
    return sum + people * roleLps(c, s, r, e);
  }, 0);
}

/**
 * LOC/s the whole studio writes: the team (strike included, bug duty not) plus
 * `assumed_clicks` clicks a second. Contracts and apps size themselves to it.
 */
export const studioCapacity = (c: Content, save: Save, e = effects(c, save)) =>
  teamLps(c, save, e) + c.balance.assumed_clicks * locPerClick(c, save, e);

export const salaries = (c: Content, save: Save) =>
  c.roles.reduce((sum, r) => sum + (save.staff[r.id] ?? 0) * r.salary, 0);

export const headcount = (save: Save) => Object.values(save.staff).reduce((a, b) => a + b, 0);

export function projectSlots(c: Content, save: Save, e = effects(c, save)): number {
  const extra = c.roles.some((r) => r.extra_slot && (save.staff[r.id] ?? 0) > 0) ? 1 : 0;
  return officeOf(c, save).slots + e.slotAdd + extra;
}

export const boardSize = (c: Content, save: Save) =>
  save.office >= 3 ? c.balance.board_size_big : c.balance.board_size;

/** LOC-weighted bug rate of the current team; 1 when it's just you. */
export function teamBugRate(c: Content, save: Save): number {
  let loc = 0;
  let weighted = 0;
  for (const r of c.roles) {
    const n = save.staff[r.id] ?? 0;
    loc += n * r.lps;
    weighted += n * r.lps * r.bug_rate;
  }
  return loc > 0 ? weighted / loc : 1;
}

/** Bug duty levels (Team window): the share of every role that fixes bugs instead of coding. */
export const BUG_DUTY_LEVELS = [0, 0.25, 0.5, 0.75, 1] as const;

/** People on bug duty fix at this share of their speed until QA Automation is bought. */
export const DUTY_BEFORE_QA = 0.5;

/**
 * Bugs per real second that `share` of the team fixes (playtest 2026-11-28: "set employees
 * to only fix bugs"). Each person fixes one bug every `fix_seconds` (remote staff at
 * `remote_output`), so it grows with headcount; QA speed upgrades make it faster, before QA
 * Automation it runs at DUTY_BEFORE_QA, and on strike at `strike_factor`.
 */
export function dutyFixRate(
  c: Content,
  save: Save,
  e = effects(c, save),
  share = save.bug_duty ?? 0,
): number {
  if (!(share > 0)) return 0;
  const atDesk = deskSplit(c, save, e);
  let perSecond = 0;
  for (const r of c.roles) {
    const n = save.staff[r.id] ?? 0;
    if (n <= 0 || r.fix_seconds == null || !(r.fix_seconds > 0)) continue;
    const people = (atDesk[r.id] ?? 0) + (n - (atDesk[r.id] ?? 0)) * c.balance.remote_output;
    perSecond += people / r.fix_seconds;
  }
  const speed = e.autofix ? 1 / e.autofixMult : DUTY_BEFORE_QA;
  const strike = save.strike ? c.balance.strike_factor : 1;
  return perSecond * share * speed * strike;
}

/** Real seconds per automatic bug fix, or null before QA Automation. The founder fixes one every 30 s. */
export function autofixSeconds(c: Content, save: Save, e = effects(c, save)): number | null {
  if (!e.autofix) return null;
  let fastest = 30;
  for (const r of c.roles)
    if ((save.staff[r.id] ?? 0) > 0 && r.fix_seconds != null)
      fastest = Math.min(fastest, r.fix_seconds);
  const s = fastest * e.autofixMult;
  return Math.max(c.balance.autofix_floor, s);
}

// ---------------------------------------------------------------- gates

/**
 * Contracts the founder delivers alone before anyone will work for the studio: the
 * opening minutes teach the game by hand (app/steps.ts). progression's saves.py mirrors it.
 */
export const HIRE_AFTER_CONTRACTS = 3;

/** Why this role can't be hired now, or null. */
export function hireBlock(c: Content, save: Save, role: Role): string | null {
  const done = save.stats.contracts_done;
  if (done < HIRE_AFTER_CONTRACTS)
    return `Deliver ${HIRE_AFTER_CONTRACTS} contracts by hand first (${done}/${HIRE_AFTER_CONTRACTS}).`;
  const low = levelBlock(c, save, role.level);
  if (low) return low;
  if (role.requires) {
    const [kind, id] = role.requires.includes(":")
      ? role.requires.split(":")
      : ["upgrade", role.requires];
    const ok = kind === "achievement" ? save.achievements.includes(id) : save.upgrades.includes(id);
    if (!ok) {
      const name =
        kind === "achievement"
          ? c.achievements.find((a) => a.id === id)?.name
          : c.upgrades.find((u) => u.id === id)?.name;
      return `Needs ${name ?? id}.`;
    }
  }
  const owned = save.staff[role.id] ?? 0;
  if (role.max !== null && owned >= role.max) return "Already hired.";
  const office = officeOf(c, save);
  if (headcount(save) >= officeCap(office))
    return `${office.name} is full (${office.desks} desks, ${office.remote} remote). Move to a bigger office.`;
  return null;
}

/** Why this upgrade can't be bought now (ignoring cash), or null. */
export function upgradeBlock(c: Content, save: Save, u: Upgrade): string | null {
  if (save.upgrades.includes(u.id)) return "Owned.";
  const system = CATEGORY_SYSTEM[u.category];
  const level = Math.max(u.level, system ? systemLevel(c, system) : 1);
  const low = levelBlock(c, save, level);
  if (low) return low;
  if (u.requires && !save.upgrades.includes(u.requires))
    return `Needs ${c.upgrades.find((x) => x.id === u.requires)?.name ?? u.requires}.`;
  if (u.role_count !== null && u.target && (save.staff[u.target] ?? 0) < u.role_count) {
    const role = c.roles.find((r) => r.id === u.target);
    return `Needs ${u.role_count} ${role?.name ?? u.target}s.`;
  }
  return null;
}

export function upgradePrice(c: Content, save: Save, u: Upgrade): number {
  return u.category === "rnd" ? rndPrice(c, u.cost, levelOf(c, save.xp)) : u.cost;
}

export function unlockBlock(c: Content, save: Save, kind: UnlockKind, id: string): string | null {
  const def = unlockables(c, kind).find((d) => d.id === id);
  if (!def) return "Unknown.";
  if (def.start || save.unlocked.includes(`${kind}:${id}`)) return "Owned.";
  const low = levelBlock(c, save, Math.max(def.level ?? 1, systemLevel(c, "rnd")));
  if (low) return low;
  const year = yearAt(c, save.day);
  if (kind === "platform") {
    const until = c.platforms.find((p) => p.id === id)?.until;
    if (until != null && year >= until) return "Discontinued.";
  }
  return null;
}

export function officeBlock(c: Content, save: Save): string | null {
  const next = nextOffice(c, save);
  if (!next) return "This is the last office.";
  return levelBlock(c, save, next.level);
}

// ---------------------------------------------------------------- derived view

export interface Derived {
  year: number;
  date: string;
  level: number;
  xpInto: number;
  xpNext: number | null;
  locPerClick: number;
  /** The whole team's LOC/s: what contracts and the app wizard size themselves to. */
  teamLps: number;
  /** LOC/s the team writes right now: teamLps less the people on bug duty. */
  codeLps: number;
  /** Share of the team on bug duty right now (dutyNow in tycoon.ts). */
  dutyNow: number;
  /** Bugs per real second the team fixes right now: QA Automation plus bug duty. */
  fixRate: number;
  /** Bugs per real second each bug duty level would fix while bugs are open. */
  dutyRates: number[];
  salaries: number;
  headcount: number;
  /** Desks in this office, and how many people sit at one. */
  desks: number;
  atDesks: number;
  /** Remote seats in this office, and how many people work from home. */
  remoteSeats: number;
  remote: number;
  slots: number;
  freeSlots: number;
  autofixSeconds: number | null;
  /** Current income of all live apps, per in-game month. */
  incomePerMonth: number;
  openBugs: number;
}
