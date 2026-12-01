// The v3 game loop (docs/game-design-v3.md): a save, the passage of time, and every
// player action. All pure: each function returns a new save and never touches the old.

import {
  appBase,
  appBugs,
  appLoc,
  baseLoc,
  appStatus,
  bugMultiplier,
  earnedBetween,
  launchPay,
  publish,
  reachOf,
  specProblem,
} from "./apps";
import { activeEvents, eventMults, rivalsFor, shareVs } from "./market";
import type {
  AppSpec,
  Content,
  News,
  Offer,
  Project,
  PublishedApp,
  Rival,
  Save,
  Stats,
  Tier,
  UpgradeCategory,
} from "./model";
import { hash, roll } from "./rng";
import { appName } from "./appNames";
import {
  BUG_DUTY_LEVELS,
  autofixSeconds,
  boardSize,
  byId,
  dateLabel,
  dayOfYear,
  deskSplit,
  dutyFixRate,
  effects,
  fail,
  headcount,
  hireBlock,
  hirePrice,
  isAvailable,
  levelOf,
  locPerClick,
  monthIndex,
  systemBlock,
  nextOffice,
  officeBlock,
  officeOf,
  projectSlots,
  rateAt,
  rndPrice,
  salaries,
  studioCapacity,
  teamLps,
  unlockBlock,
  unlockables,
  upgradeBlock,
  upgradePrice,
  xpFor,
  yearAt,
  type Derived,
  type UnlockKind,
} from "./rules";

const MAX_NEWS = 40;
/** Simulation step: half an in-game day (1 real second). */
const STEP_DAYS = 0.5;

const ZERO_STATS: Stats = {
  clicks: 0,
  loc_written: 0,
  earned: 0,
  contracts_done: 0,
  apps_shipped: 0,
  bugs_by_hand: 0,
  bugs_auto: 0,
  clean_ships: 0,
  subscription_earned: 0,
  ads_earned: 0,
  best_review: 0,
  rivals_beaten: 0,
  quiz_streak: 0,
};

export function newGame(id: string, seed: number, c: Content): Save {
  return {
    version: 3,
    id,
    seed: seed >>> 0,
    day: 0,
    paused: false,
    cash: c.balance.start_cash,
    bank: 0,
    xp: 0,
    office: 1,
    staff: {},
    upgrades: [],
    unlocked: [],
    researched: [],
    known_pairs: [],
    offers: [],
    next_offer_day: 0,
    projects: [],
    focus: null,
    apps: [],
    achievements: [],
    paid_month: 0,
    strike: false,
    bug_duty: 0,
    autofix: 0,
    serial: 1,
    tutorial_offered: false,
    announced: [],
    news: [
      {
        day: 0,
        tone: "info",
        text: "1 January 2000. One desk, one computer, $2,000. Take a contract to get going.",
      },
    ],
    stats: { ...ZERO_STATS },
  };
}

// ---------------------------------------------------------------- helpers

function addNews(s: Save, tone: News["tone"], text: string): void {
  s.news = [{ day: s.day, tone, text }, ...s.news].slice(0, MAX_NEWS);
}

function clone(s: Save): Save {
  return structuredClone(s);
}

const money = (n: number) =>
  "$" + Math.round(n).toLocaleString("en-US", { maximumFractionDigits: 0 });

/** Bugs that have appeared so far: bug i of n shows when progress passes ≈ i / (n + 1). */
export function spawnedBugs(save: Save, p: Project): number {
  if (p.loc <= 0) return p.bugs;
  const progress = p.done / p.loc;
  let n = 0;
  for (let i = 1; i <= p.bugs; i++) {
    const at = (i + (hash(save.seed, "bug", p.id, i) - 0.5) * 0.5) / (p.bugs + 1);
    if (progress >= at) n++;
  }
  return n;
}

export const openBugs = (save: Save, p: Project) => Math.max(0, spawnedBugs(save, p) - p.fixed);
export const isComplete = (p: Project) => p.done >= p.loc - 1e-9;

/** Priority levels of a project: Pause, Low, Normal, High. The level is its weight. */
export const PRIORITIES = ["Pause", "Low", "Normal", "High"] as const;
export const DEFAULT_PRIORITY = 2;
const weight = (p: Project) => p.priority ?? DEFAULT_PRIORITY;

/** The share of new code (clicks and team) this project gets: its weight over all open ones. */
export function shareOf(save: Save, p: Project): number {
  if (isComplete(p) || weight(p) <= 0) return 0;
  const total = save.projects
    .filter((x) => !isComplete(x))
    .reduce((sum, x) => sum + Math.max(0, weight(x)), 0);
  return total > 0 ? weight(p) / total : 0;
}

/**
 * The share of the team on bug duty right now. None while no bug is open; everyone when
 * bugs are open but no project can take code (it would only pile up in the LOC bank);
 * otherwise the Team window's setting.
 */
export function dutyNow(save: Save): number {
  if (!save.projects.some((p) => openBugs(save, p) > 0)) return 0;
  if (!save.projects.some((p) => !isComplete(p) && weight(p) > 0)) return 1;
  return save.bug_duty ?? 0;
}

/** Bugs per real second the team fixes: QA Automation's fixer plus the people on duty. */
export function fixRate(
  c: Content,
  save: Save,
  e = effects(c, save),
  duty = dutyNow(save),
): number {
  const every = autofixSeconds(c, save, e);
  return (every === null ? 0 : 1 / every) + dutyFixRate(c, save, e, duty);
}

/**
 * The open-bug projects in the order the team fixes them: highest priority first, then
 * the order they were started.
 */
export function fixOrder(save: Save): Project[] {
  return save.projects
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => openBugs(save, p) > 0)
    .sort((a, b) => weight(b.p) - weight(a.p) || a.i - b.i)
    .map(({ p }) => p);
}

/** Real seconds until the team has fixed this project's last bug at today's rate, or null. */
export function bugsEta(c: Content, save: Save, projectId: string): number | null {
  const rate = fixRate(c, save);
  if (!(rate > 0)) return null;
  let bugs = 0;
  for (const p of fixOrder(save)) {
    bugs += openBugs(save, p);
    if (p.id === projectId) return bugs / rate;
  }
  return null;
}

/** Fill unfinished projects with `loc` lines, split by priority. Returns what's left. */
function pour(s: Save, loc: number): number {
  let left = loc;
  for (let guard = 0; left > 1e-9 && guard < 8; guard++) {
    const open = s.projects.filter((p) => !isComplete(p) && weight(p) > 0);
    const total = open.reduce((sum, p) => sum + weight(p), 0);
    if (total <= 0) break;
    const pot = left;
    for (const p of open) {
      const take = Math.min((pot * weight(p)) / total, p.loc - p.done);
      p.done += take;
      left -= take;
    }
  }
  return left;
}

// ---------------------------------------------------------------- contracts

function pickTier(c: Content, save: Save, h: number): Tier {
  const level = levelOf(c, save.xp);
  const can = (t: Tier) => level >= c.balance.contracts[t].level;
  if (can("large")) return h < 0.35 ? "small" : h < 0.75 ? "medium" : "large";
  if (can("medium")) return h < 0.6 ? "small" : "medium";
  return "small";
}

export function makeOffer(c: Content, save: Save, serial: number, tutorial = false): Offer {
  const b = c.balance;
  const year = yearAt(c, save.day);
  const tier: Tier = tutorial ? "small" : pickTier(c, save, hash(save.seed, "tier", serial));
  const pool = c.contracts.filter(
    (t) => t.tier === tier && !t.scripted && t.year <= year && (t.until === null || t.until > year),
  );
  const template = tutorial
    ? (c.contracts.find((t) => t.scripted) ?? pool[0])
    : pool[Math.floor(hash(save.seed, "template", serial) * pool.length)];
  const spec = b.contracts[tier];
  const e = effects(c, save);
  // What the team really writes now: a striking team gets jobs sized for its 25%.
  const capacity = studioCapacity(c, save, e);
  const loc = tutorial
    ? 200
    : Math.round(
        Math.max(
          spec.floor_loc,
          capacity * spec.target_seconds * (0.8 + 0.4 * hash(save.seed, "size", serial)),
        ) / 10,
      ) * 10;
  const bugs = tutorial ? 1 : roll(spec.bugs[0], spec.bugs[1], save.seed, "cbugs", serial);
  const payout = Math.round(
    loc * rateAt(c, save.day) * spec.premium * eventMults(c, year).contracts,
  );
  return {
    id: `o${serial}`,
    template: template?.id ?? "unknown",
    tier,
    title: template?.title ?? "Odd job",
    client: template?.client ?? "A client",
    loc,
    bugs,
    payout,
    offered_day: save.day,
    expires_day: save.day + b.offer_life_days,
    deadline_days: (2 * spec.target_seconds) / b.seconds_per_day,
  };
}

/** What delivering this contract now pays. */
export function contractPayout(c: Content, save: Save, p: Project): number {
  if (!p.contract) return 0;
  const b = c.balance;
  const open = openBugs(save, p);
  const late = save.day > p.contract.deadline_day ? b.late_pay : 1;
  const bugs = Math.max(b.bug_pay_floor, 1 - b.bug_pay_penalty * open);
  return Math.round(p.contract.offer.payout * late * bugs);
}

function refreshOffers(c: Content, s: Save): void {
  if (s.day < s.next_offer_day) return;
  s.offers = s.offers.filter((o) => o.expires_day > s.day);
  const size = boardSize(c, s);
  if (!s.tutorial_offered) {
    s.offers.push(makeOffer(c, s, s.serial++, true));
    s.tutorial_offered = true;
  }
  if (s.offers.length < size) s.offers.push(makeOffer(c, s, s.serial++));
  // Fill an empty board quickly; otherwise one new offer every offer_every_days.
  s.next_offer_day = s.day + (s.offers.length < size ? 1 : c.balance.offer_every_days);
}

// ---------------------------------------------------------------- time

/** Longest stretch one call simulates; the browser ticks in steps of at most a second. */
const MAX_ADVANCE_DAYS = 3600;

export function advance(c: Content, save: Save, seconds: number): Save {
  if (save.paused || !(seconds > 0) || !Number.isFinite(seconds)) return save;
  const s = clone(save);
  let days = Math.min(MAX_ADVANCE_DAYS, seconds / c.balance.seconds_per_day);
  const month = c.balance.days_per_month;
  while (days > 1e-9) {
    // Steps end on the 1st of a month, so payroll lands at the same moment however the
    // time is split into ticks.
    const boundary = (monthIndex(c, s.day) + 1) * month;
    const dt = Math.min(STEP_DAYS, days, boundary - s.day);
    step(c, s, dt, dt === boundary - s.day ? boundary : undefined);
    days -= dt;
  }
  return s;
}

/** Strike while payroll can't be covered; called after anything that moves cash. */
function settleStrike(s: Save): void {
  const striking = s.cash < 0 && headcount(s) > 0;
  if (striking && !s.strike)
    addNews(
      s,
      "bad",
      "Payroll bounced. The team is on strike (25% output) until you're back above $0.",
    );
  if (!striking && s.strike) addNews(s, "good", "Payroll cleared. The strike is over.");
  s.strike = striking;
}

function step(c: Content, s: Save, dt: number, end?: number): void {
  const b = c.balance;
  const seconds = dt * b.seconds_per_day;
  const e = effects(c, s);

  // Production: the team's LOC, less the people on bug duty, goes to projects; the rest
  // to the bank.
  const duty = dutyNow(s);
  const loc = teamLps(c, s, e) * (1 - duty) * seconds;
  s.stats.loc_written += loc;
  s.bank += pour(s, loc);

  // Bug fixing by the team: QA Automation's fixer and the people on bug duty, highest
  // priority first. The order and the open counts are taken once: a big team on duty fixes
  // dozens of bugs a step, and openBugs hashes every bug of a project.
  const rate = fixRate(c, s, e, duty);
  const queue = rate > 0 ? fixOrder(s).map((p) => ({ p, open: openBugs(s, p) })) : [];
  if (queue.length > 0) {
    const every = 1 / rate;
    s.autofix += seconds;
    for (let i = 0; i < queue.length && s.autofix >= every; ) {
      queue[i].p.fixed++;
      queue[i].open--;
      s.stats.bugs_auto++;
      s.autofix -= every;
      if (queue[i].open <= 0) i++;
    }
  } else s.autofix = 0;

  // App revenue.
  const d0 = s.day;
  const d1 = end ?? s.day + dt;
  for (const app of s.apps) {
    const income = earnedBetween(c, s, app, d0, d1);
    app.rate = income / dt;
    if (income <= 0) continue;
    app.earned += income;
    s.cash += income;
    s.stats.earned += income;
    if (app.spec.model === "subscription") s.stats.subscription_earned += income;
    if (app.spec.model === "ads") s.stats.ads_earned += income;
  }
  s.day = d1;

  // Payroll on the 1st of every month.
  while (monthIndex(c, s.day) > s.paid_month) {
    s.paid_month++;
    s.cash -= salaries(c, s);
  }
  settleStrike(s);

  // Survived the Crash: solvent on the morning of 1 January 2003, after that day's payroll.
  const crash = dayOfYear(c, 2003);
  if (d0 < crash && s.day >= crash && s.cash >= 0)
    grant(
      s,
      "survived-crash",
      `Achievement: ${c.achievements.find((a) => a.id === "survived-crash")?.name ?? "survived-crash"}.`,
    );

  s.offers = s.offers.filter((o) => o.expires_day > s.day);
  refreshOffers(c, s);
  announce(c, s, d0);
  checkAchievements(c, s);
}

/** Headlines for rival launches and macro events, once each. */
function announce(c: Content, s: Save, fromDay = s.day): void {
  const year = yearAt(c, s.day);
  for (const f of c.features) {
    if (f.expected_from === null || year < f.expected_from) continue;
    const announcement = `must-have:${f.id}`;
    if (s.announced.includes(announcement)) continue;
    const applies =
      f.expected_genres.length === 0 ||
      f.expected_genres.some((genre) => isAvailable(c, s, "genre", genre));
    s.announced.push(announcement);
    // A save loaded after the start date gets the marker but not a backlog of headlines.
    if (!applies || fromDay > dayOfYear(c, f.expected_from)) continue;
    const scope = f.expected_genres.length
      ? ` for ${f.expected_genres
          .map((id) => c.genres.find((genre) => genre.id === id)?.name ?? id)
          .join(", ")}`
      : "";
    addNews(s, "info", `${f.name} is now a must-have${scope}. Users expect it in their apps.`);
  }
  for (const ev of activeEvents(c, year)) {
    if (s.announced.includes(ev.id)) continue;
    s.announced.push(ev.id);
    addNews(s, "info", `${ev.name}: ${ev.text}`);
  }
  for (const r of c.rivals) {
    if (r.date > year || s.announced.includes(r.id)) continue;
    s.announced.push(r.id);
    const genre = c.genres.find((g) => g.id === r.genre)?.name ?? r.genre;
    const topic = c.topics.find((t) => t.id === r.topic)?.name ?? r.topic;
    addNews(s, "info", `${r.name} launched: a ${genre} for ${topic}. Quality ${r.quality}/10.`);
    for (const app of s.apps) meetRival(c, s, app, r, year);
  }
}

/** One headline per rival per app, the first time they're both on the market. */
function meetRival(c: Content, s: Save, app: PublishedApp, r: Rival, year: number): void {
  if (app.rivals_seen.includes(r.id)) return;
  // A sunset app has no users left to win or lose.
  if (appStatus(app, s.day) === "sunset") return;
  if (!rivalsFor(c, app.spec.genre, yearAt(c, app.launch_day), year).includes(r)) return;
  app.rivals_seen.push(r.id);
  const share = shareVs(app.review, r.quality);
  const direct = r.topic === app.spec.topic;
  if (direct && share > 0.5) {
    s.stats.rivals_beaten++;
    addNews(s, "great", `${app.name} is outgrowing ${r.name}. Their users are moving to you.`);
  } else if (share < 0.5)
    addNews(
      s,
      "bad",
      `${r.name} is taking users from ${app.name}${direct ? "" : " (same genre)"}.`,
    );
}

function grant(s: Save, id: string, text: string, tone: News["tone"] = "great"): boolean {
  if (s.achievements.includes(id)) return false;
  s.achievements.push(id);
  addNews(s, tone, text);
  return true;
}

function checkAchievements(c: Content, s: Save): void {
  const name = (id: string) => c.achievements.find((a) => a.id === id)?.name ?? id;
  const st = s.stats;
  if (st.contracts_done >= 1) grant(s, "hello-world", `Achievement: ${name("hello-world")}.`);
  if (st.apps_shipped >= 1) grant(s, "shipped-it", `Achievement: ${name("shipped-it")}.`);
  if (st.best_review >= 9)
    grant(s, "killer-app", `Achievement: ${name("killer-app")}. Later apps get +5% appeal.`);
  if (
    st.subscription_earned >= 50000 &&
    grant(s, "recurring-revenue", `Achievement: ${name("recurring-revenue")}. +$10,000.`)
  ) {
    s.cash += 10000;
    settleStrike(s);
  }
  if (st.ads_earned >= 1e6) grant(s, "ad-empire", `Achievement: ${name("ad-empire")}.`);
  if (st.clean_ships >= 5)
    grant(s, "zero-bugs", `Achievement: ${name("zero-bugs")}. 5% fewer bugs from now on.`);
  if (st.bugs_by_hand >= 100) grant(s, "bug-hunter", `Achievement: ${name("bug-hunter")}.`);
  if (st.rivals_beaten >= 1) grant(s, "giant-slayer", `Achievement: ${name("giant-slayer")}.`);
  if ((s.staff["singularity"] ?? 0) > 0)
    grant(
      s,
      "the-last-commit",
      `Achievement: ${name("the-last-commit")}. Someone called Mike is at the door.`,
    );
}

// ---------------------------------------------------------------- actions

export function writeCode(c: Content, save: Save, clicks: number): Save {
  if (!Number.isSafeInteger(clicks) || clicks <= 0) return save;
  const s = clone(save);
  // Writing code un-pauses the game: a paused calendar is for thinking, not free work.
  s.paused = false;
  const loc = clicks * locPerClick(c, s);
  s.stats.clicks += clicks;
  s.stats.loc_written += loc;
  s.bank += pour(s, loc);
  return s;
}

export function hire(c: Content, save: Save, roleId: string): Save {
  const role = byId(c.roles, roleId, "role");
  const block = hireBlock(c, save, role);
  if (block) fail("cannot_hire", block);
  const price = hirePrice(c, role, save.staff[roleId] ?? 0);
  if (save.cash < price) fail("not_enough_cash", `Hiring costs ${money(price)}.`);
  const s = clone(save);
  s.cash -= price;
  s.staff[roleId] = (s.staff[roleId] ?? 0) + 1;
  return s;
}

export function fire(_c: Content, save: Save, roleId: string): Save {
  // No role lookup: someone whose role was deleted from the catalog can still be let go.
  if ((save.staff[roleId] ?? 0) <= 0) fail("none_hired", "Nobody to let go.");
  const s = clone(save);
  s.staff[roleId] -= 1;
  if (s.staff[roleId] === 0) delete s.staff[roleId];
  return s;
}

export function buyUpgrade(c: Content, save: Save, upgradeId: string): Save {
  const u = byId(c.upgrades, upgradeId, "upgrade");
  const block = upgradeBlock(c, save, u);
  if (block) fail("cannot_buy", block);
  const price = upgradePrice(c, save, u);
  if (save.cash < price) fail("not_enough_cash", `${u.name} costs ${money(price)}.`);
  const s = clone(save);
  s.cash -= price;
  s.upgrades.push(u.id);
  return s;
}

export function unlock(c: Content, save: Save, kind: UnlockKind, id: string): Save {
  const def = byId<{ id: string; name: string; cost: number }>(unlockables(c, kind), id, kind);
  const block = unlockBlock(c, save, kind, id);
  if (block) fail("cannot_unlock", block);
  const price = rndPrice(c, def.cost, levelOf(c, save.xp));
  if (save.cash < price) fail("not_enough_cash", `${def.name} costs ${money(price)}.`);
  const s = clone(save);
  s.cash -= price;
  s.unlocked.push(`${kind}:${id}`);
  addNews(s, "good", `R&D: ${def.name} unlocked.`);
  return s;
}

export function researchPrice(c: Content, save: Save): number {
  return rndPrice(c, c.balance.research_cost, levelOf(c, save.xp));
}

export function research(c: Content, save: Save, genreId: string): Save {
  const g = byId(c.genres, genreId, "genre");
  const low = systemBlock(c, save, "market");
  if (low) fail("cannot_research", `Market research: ${low.toLowerCase()}`);
  if (save.researched.includes(genreId)) fail("cannot_research", "Already researched.");
  const price = researchPrice(c, save);
  if (save.cash < price) fail("not_enough_cash", `Research costs ${money(price)}.`);
  const s = clone(save);
  s.cash -= price;
  s.researched.push(genreId);
  addNews(s, "good", `Market research: every ${g.name} synergy is now known.`);
  return s;
}

export function moveOffice(c: Content, save: Save): Save {
  const block = officeBlock(c, save);
  if (block) fail("cannot_move", block);
  const next = nextOffice(c, save)!;
  if (save.cash < next.cost) fail("not_enough_cash", `${next.name} costs ${money(next.cost)}.`);
  const s = clone(save);
  s.cash -= next.cost;
  s.office = next.number;
  addNews(s, "great", `Moving day: welcome to ${next.name}.`);
  return s;
}

function needSlot(c: Content, save: Save): void {
  if (save.projects.length >= projectSlots(c, save))
    fail("no_slot", "Every project slot is busy. Finish one, or grow the studio for more.");
}

export function acceptOffer(c: Content, save: Save, offerId: string): Save {
  const offer = save.offers.find((o) => o.id === offerId);
  if (!offer || offer.expires_day <= save.day) fail("not_found", "That offer is gone.");
  needSlot(c, save);
  const s = clone(save);
  s.offers = s.offers.filter((o) => o.id !== offerId);
  const id = `p${s.serial++}`;
  s.projects.push({
    id,
    kind: "contract",
    name: offer.title,
    loc: offer.loc,
    done: 0,
    // The team's bug rate and DevOps, like apps (design §4.1).
    bugs: Math.max(1, Math.round(offer.bugs * bugMultiplier(c, s))),
    fixed: 0,
    start_day: s.day,
    locked_until: 0,
    priority: DEFAULT_PRIORITY,
    contract: { offer, deadline_day: s.day + offer.deadline_days },
    app: null,
  });
  return s;
}

export function startApp(c: Content, save: Save, spec: AppSpec, name: string): Save {
  const problem = specProblem(c, save, spec);
  if (problem) fail("bad_spec", problem);
  needSlot(c, save);
  const s = clone(save);
  const id = `p${s.serial++}`;
  const base = appBase(c, s, spec.size);
  s.projects.push({
    id,
    kind: "app",
    name: name.trim().slice(0, 40) || appName(spec.genre, spec.topic, s.seed, s.serial),
    loc: appLoc(c, s, spec, s.day, base),
    done: 0,
    bugs: appBugs(c, s, spec, id),
    fixed: 0,
    start_day: s.day,
    locked_until: 0,
    priority: DEFAULT_PRIORITY,
    contract: null,
    app: { ...spec, platforms: [...spec.platforms], features: [...spec.features] },
    base_loc: base,
  });
  return s;
}

export function cancelProject(_c: Content, save: Save, projectId: string): Save {
  if (!save.projects.some((p) => p.id === projectId)) fail("not_found", "No such project.");
  const s = clone(save);
  s.projects = s.projects.filter((p) => p.id !== projectId);
  return s;
}

/** Bug duty: the share of every role that fixes bugs instead of writing code while bugs are open. */
export function setBugDuty(_c: Content, save: Save, share: number): Save {
  if (!BUG_DUTY_LEVELS.some((x) => x === share))
    fail("bad_bug_duty", "Bug duty must be Off, 25%, 50%, 75% or All.");
  return { ...clone(save), bug_duty: share };
}

/** How much of the new code (your clicks and the team's) goes to this project. */
export function setPriority(_c: Content, save: Save, projectId: string, level: number): Save {
  if (!Number.isInteger(level) || level < 0 || level >= PRIORITIES.length)
    fail("bad_priority", "Priority must be Pause, Low, Normal or High.");
  if (!save.projects.some((p) => p.id === projectId)) fail("not_found", "No such project.");
  const s = clone(save);
  s.projects.find((p) => p.id === projectId)!.priority = level;
  return s;
}

/** Pour the LOC bank into a project. */
export function pourBank(_c: Content, save: Save, projectId: string): Save {
  const p = save.projects.find((x) => x.id === projectId);
  if (!p) fail("not_found", "No such project.");
  if (save.bank <= 0) fail("empty_bank", "The LOC bank is empty.");
  const s = clone(save);
  const q = s.projects.find((x) => x.id === projectId)!;
  const take = Math.min(s.bank, q.loc - q.done);
  q.done += take;
  s.bank -= take;
  return s;
}

/** The bug quiz's result for one bug in this project. */
export function answerBug(c: Content, save: Save, projectId: string, correct: boolean): Save {
  const p = save.projects.find((x) => x.id === projectId);
  if (!p) fail("not_found", "No such project.");
  if (openBugs(save, p) <= 0) fail("no_bug", "No open bugs there.");
  if (save.day < p.locked_until) fail("locked", "Still recovering from the last attempt.");
  const s = clone(save);
  // Fixing bugs is work, so it un-pauses the game (and a lockout can't freeze in a pause).
  s.paused = false;
  const q = s.projects.find((x) => x.id === projectId)!;
  if (correct) {
    q.fixed++;
    s.stats.bugs_by_hand++;
    s.stats.quiz_streak++;
    // Every third right answer in a row squashes a bonus bug.
    if (s.stats.quiz_streak % 3 === 0 && openBugs(s, q) > 0) {
      q.fixed++;
      s.stats.bugs_by_hand++;
    }
  } else {
    q.locked_until = s.day + c.balance.quiz_lock_seconds / c.balance.seconds_per_day;
    s.stats.quiz_streak = 0;
  }
  checkAchievements(c, s);
  return s;
}

export function xpForApp(c: Content, size: Tier, review: number): number {
  return Math.round(50 * c.balance.apps[size].xp * (review / 5));
}

/** Deliver a contract or publish an app. Open bugs are allowed; they cost (§4.4). */
export function ship(c: Content, save: Save, projectId: string): Save {
  const p = save.projects.find((x) => x.id === projectId);
  if (!p) fail("not_found", "No such project.");
  if (!isComplete(p)) fail("not_done", "The code isn't finished yet.");
  if (p.app && reachOf(c, p.app, yearAt(c, save.day)) === 0)
    fail(
      "no_platform",
      "Every platform this app was built for has been retired. Drop it and build it for a live platform.",
    );
  const s = clone(save);
  const open = openBugs(s, p);
  s.projects = s.projects.filter((x) => x.id !== projectId);

  if (p.contract) {
    const pay = contractPayout(c, save, p);
    const xp = c.balance.contracts[p.contract.offer.tier].xp;
    s.cash += pay;
    s.stats.earned += pay;
    s.xp += open > 0 ? Math.floor(xp / 2) : xp;
    s.stats.contracts_done++;
    addNews(
      s,
      open > 0 ? "info" : "good",
      `${p.contract.offer.client} paid ${money(pay)} for "${p.name}".`,
    );
  } else if (p.app) {
    const id = `a${s.serial++}`;
    // Projects from before base_loc earn on the size for the launch year, as they did.
    const app = publish(c, s, id, p.name, p.app, open, p.base_loc ?? baseLoc(c, p.app.size, s.day));
    const lump = launchPay(c, s, app);
    app.earned = lump;
    s.cash += lump;
    s.stats.earned += lump;
    s.apps.push(app);
    // Rivals that launched in the year before you are already in the market.
    const year = yearAt(c, s.day);
    for (const r of c.rivals) if (r.date <= year) meetRival(c, s, app, r, year);
    const pair = `${p.app.genre}:${p.app.topic}`;
    if (!s.known_pairs.includes(pair)) s.known_pairs.push(pair);
    if (s.stats.apps_shipped === 0 && !s.researched.includes(p.app.genre))
      s.researched.push(p.app.genre);
    s.stats.apps_shipped++;
    if (open === 0) s.stats.clean_ships++;
    s.stats.best_review = Math.max(s.stats.best_review, app.review);
    s.xp += xpForApp(c, p.app.size, app.review);
    addNews(
      s,
      app.review >= 8 ? "great" : app.review >= 5 ? "good" : "bad",
      `${app.name} launched. Reviews: ${app.review.toFixed(1)}/10.${lump > 0 ? ` Launch week: ${money(lump)}.` : ""}`,
    );
  }
  settleStrike(s);
  checkAchievements(c, s);
  return s;
}

export function setPaused(_c: Content, save: Save, paused: boolean): Save {
  return { ...save, paused };
}

// ---------------------------------------------------------------- the view

export function derive(c: Content, save: Save): Derived {
  const e = effects(c, save);
  const level = levelOf(c, save.xp);
  const next = level < c.balance.max_level ? xpFor(c, level + 1) : null;
  const slots = projectSlots(c, save, e);
  const office = officeOf(c, save);
  const atDesks = Object.values(deskSplit(c, save, e)).reduce((a, b) => a + b, 0);
  const lps = teamLps(c, save, e);
  const duty = dutyNow(save);
  return {
    year: yearAt(c, save.day),
    date: dateLabel(c, save.day),
    level,
    xpInto: save.xp - xpFor(c, level),
    xpNext: next === null ? null : next - xpFor(c, level),
    locPerClick: locPerClick(c, save, e),
    teamLps: lps,
    codeLps: lps * (1 - duty),
    dutyNow: duty,
    fixRate: fixRate(c, save, e, duty),
    dutyRates: BUG_DUTY_LEVELS.map((x) => dutyFixRate(c, save, e, x)),
    salaries: salaries(c, save),
    headcount: headcount(save),
    desks: office.desks,
    atDesks,
    remoteSeats: office.remote,
    remote: c.roles.reduce((n, r) => n + (save.staff[r.id] ?? 0), 0) - atDesks,
    slots,
    freeSlots: Math.max(0, slots - save.projects.length),
    autofixSeconds: autofixSeconds(c, save, e),
    incomePerMonth: save.apps.reduce((sum, a) => sum + a.rate, 0) * c.balance.days_per_month,
    openBugs: save.projects.reduce((n, p) => n + openBugs(save, p), 0),
  };
}

export const UPGRADE_TABS: { id: UpgradeCategory; label: string }[] = [
  { id: "rnd", label: "R&D" },
  { id: "training", label: "Training" },
  { id: "devops", label: "DevOps" },
  { id: "office", label: "Office" },
];
