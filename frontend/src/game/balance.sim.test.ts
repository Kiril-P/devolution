// A greedy bot that plays the v3 rules, to check pacing against the design's targets
// (docs/game-design-v3.md §11). Skipped unless SIM=1: `SIM=1 npx vitest run balance.sim`.
// SIM_NO_DUTY=1 plays without bug duty, to compare against it.

import { describe, expect, it } from "vitest";
import { MODELS, featureFit, featurePayback, quote, specProblem } from "./apps";
import { DEFAULT_CONTENT as C } from "./content";
import { platformReach } from "./market";
import { unlocksAt } from "./levels";
import { hash } from "./rng";
import type { AppSpec, Save, Tier } from "./model";
import {
  dateLabel,
  hireBlock,
  hirePrice,
  isAvailable,
  levelOf,
  officeBlock,
  nextOffice,
  salaries,
  unlockBlock,
  upgradeBlock,
  upgradePrice,
  yearAt,
  type UnlockKind,
} from "./rules";
import * as T from "./tycoon";

declare const process: { env: Record<string, string | undefined> };

interface Profile {
  name: string;
  clicksPerSecond: number;
  /** Chance the bot gets a bug quiz right; 0 = never plays the quiz. */
  quiz: number;
}

const PROFILES: Profile[] = [
  { name: "active", clicksPerSecond: 5, quiz: 0.85 },
  { name: "casual", clicksPerSecond: 1.5, quiz: 0.6 },
  { name: "designer", clicksPerSecond: 0.3, quiz: 0 },
];

function bestSpec(s: Save, size: Tier): AppSpec | null {
  let best: { spec: AppSpec; score: number } | null = null;
  const year = yearAt(C, s.day);
  const own = (k: UnlockKind, id: string) => isAvailable(C, s, k, id);
  for (const g of C.genres.filter((x) => own("genre", x.id)))
    for (const t of C.topics.filter((x) => own("topic", x.id))) {
      const platforms = C.platforms
        .filter((p) => own("platform", p.id) && (p.genres.length === 0 || p.genres.includes(g.id)))
        .map((p) => ({ id: p.id, r: platformReach(C, p.id, year, g.id) / p.loc }))
        .sort((a, b) => b.r - a.r);
      const chosen = [
        platforms[0]?.id,
        ...platforms
          .slice(1)
          .filter((p) => p.r > 1.2)
          .map((p) => p.id),
      ].filter(Boolean) as string[];
      const features = C.features
        .filter((f) => own("feature", f.id))
        // Revenue per extra line beyond the base: fit plus the code's own payback.
        .map((f) => ({
          id: f.id,
          gain: featureFit(C, f.id, g.id, t.id) + featurePayback(C, f.id, g.id, t.id) - f.loc,
        }))
        .filter((f) => f.gain > 0)
        .sort((a, b) => b.gain - a.gain)
        .slice(0, C.balance.apps[size].slots)
        .map((f) => f.id);
      for (const model of MODELS) {
        const spec: AppSpec = {
          size,
          genre: g.id,
          topic: t.id,
          platforms: chosen,
          features,
          model,
          sequel_of: null,
        };
        if (specProblem(C, s, spec)) continue;
        const q = quote(C, s, spec);
        const score = q.lifetime / q.loc;
        if (!best || score > best.score) best = { spec, score };
      }
    }
  return best?.spec ?? null;
}

function play(p: Profile, minutes: number) {
  let s = T.newGame("bot", 7, C);
  const log: string[] = [];
  const marks: Record<string, string> = {};
  const mark = (k: string) => {
    if (!marks[k])
      marks[k] =
        `${((s.day * C.balance.seconds_per_day) / 60).toFixed(1)} min (${dateLabel(C, s.day)})`;
  };
  const tries = (f: () => Save) => {
    try {
      s = f();
      return true;
    } catch {
      return false;
    }
  };
  let clickDebt = 0;
  let quizClock = 0;
  let strikeAdviceTaken = false;
  let strikeRecovered = false;
  // Pacing numbers for the summary: real minutes spent in a full office, and a snapshot
  // of the studio every 15 minutes.
  const fullMinutes: Record<string, number> = {};
  // Real seconds with a finished project waiting on its bugs (playtest 2026-11-28).
  let waiting = 0;
  // Income from 2004 on (playtest 2026-11-28: apps "didn't earn a lot"): contracts' pay,
  // and everything earned (contracts and apps), from the first day of 2004.
  let contractPay = 0;
  let earnedAt2004: number | null = null;
  const useDuty = !process.env.SIM_NO_DUTY;
  const snaps: string[] = [];
  const levelMinutes: Record<number, number> = { 1: 0 };
  let lastLevel = 1;
  for (let t = 0; t < minutes * 60; t += 1) {
    s = T.advance(C, s, 1);
    const now = T.derive(C, s);
    const strikeStart = s.news.find(
      (n) => n.tone === "bad" && n.text.startsWith("Payroll bounced."),
    );
    if (
      !strikeAdviceTaken &&
      s.strike &&
      strikeStart &&
      s.day - strikeStart.day > C.balance.days_per_month
    ) {
      const role = Object.entries(s.staff).find(([, count]) => count > 0)?.[0];
      if (role) {
        s = T.fire(C, s, role);
        strikeAdviceTaken = true;
        mark("strike advice");
      }
    }
    if (strikeAdviceTaken && !s.strike) {
      strikeRecovered = true;
      mark("strike recovered");
    }
    const currentLevel = levelOf(C, s.xp);
    if (currentLevel > lastLevel) {
      for (let level = lastLevel + 1; level <= currentLevel; level++) levelMinutes[level] = t / 60;
      lastLevel = currentLevel;
    }
    if (now.headcount >= now.desks + now.remoteSeats) {
      const office = C.offices.find((o) => o.number === s.office)!.name;
      fullMinutes[office] = (fullMinutes[office] ?? 0) + 1 / 60;
    }
    if (t % 900 === 0 && t > 0) {
      const clicks = p.clicksPerSecond * now.locPerClick;
      snaps.push(
        `${t / 60} min | ${dateLabel(C, s.day)} | office ${s.office} | staff ${now.headcount} | LOC/s ${Math.round(now.teamLps)} | LOC/click ${Math.round(now.locPerClick)} | clicks ${Math.round((100 * clicks) / (clicks + now.teamLps))}% | cash $${Math.round(s.cash)}`,
      );
    }
    clickDebt += p.clicksPerSecond;
    const n = Math.floor(clickDebt);
    clickDebt -= n;
    if (n > 0) s = T.writeCode(C, s, n);

    if (earnedAt2004 === null && yearAt(C, s.day) >= 2004) earnedAt2004 = s.stats.earned;

    // Bug duty: half the team on bugs while a finished project waits on them.
    const stuck = s.projects.some((x) => T.isComplete(x) && T.openBugs(s, x) > 0);
    if (stuck) waiting++;
    const duty = useDuty && stuck ? 0.5 : 0;
    if ((s.bug_duty ?? 0) !== duty) s = T.setBugDuty(C, s, duty);

    // Bugs: one quiz every 5 s.
    quizClock++;
    if (p.quiz > 0 && quizClock >= 5) {
      quizClock = 0;
      const target = s.projects.find((x) => T.openBugs(s, x) > 0 && s.day >= x.locked_until);
      if (target) s = T.answerBug(C, s, target.id, hash(s.seed, "bot-quiz", s.day) < p.quiz);
    }

    // Ship what's done and clean (or done and waited a while without QA).
    for (const pr of [...s.projects]) {
      if (!T.isComplete(pr)) continue;
      const waited = s.day - pr.start_day;
      if (T.openBugs(s, pr) === 0 || (p.quiz === 0 && waited > 5)) {
        const cash = s.cash;
        s = T.ship(C, s, pr.id);
        if (pr.kind === "contract" && earnedAt2004 !== null) contractPay += s.cash - cash;
        if (pr.kind === "app") {
          const a = s.apps[s.apps.length - 1];
          mark(`first ${pr.app!.size} app`);
          log.push(
            `${dateLabel(C, s.day)} ${a.name} ${a.spec.genre}/${a.spec.topic} ${a.spec.model} review ${a.review} lifetime $${Math.round(a.lifetime)}`,
          );
        }
      }
    }

    // Projects: apps once comfortable, contracts otherwise.
    const level = levelOf(C, s.xp);
    const free = T.derive(C, s).freeSlots;
    if (free > 0) {
      const size: Tier =
        level >= 6 && s.cash > 200000 ? "large" : level >= 2 && s.cash > 15000 ? "medium" : "small";
      const appsRunning = s.projects.filter((x) => x.kind === "app").length;
      const wantApp =
        s.stats.contracts_done >= 3 &&
        s.cash > salaries(C, s) * 3 + 1000 &&
        appsRunning < Math.max(1, free);
      const spec = wantApp ? bestSpec(s, size) : null;
      if (spec) tries(() => T.startApp(C, s, spec, `App ${s.serial}`));
      else if (s.offers.length) {
        const offer = [...s.offers].sort((a, b) => b.payout - a.payout)[0];
        tries(() => T.acceptOffer(C, s, offer.id));
      }
    }
    if (s.bank > 0 && s.projects.length) tries(() => T.pourBank(C, s, s.projects[0].id));

    // Spend: office, hires, upgrades, R&D, keeping 3 months of payroll.
    const reserve = () => salaries(C, s) * 3;
    const next = nextOffice(C, s);
    const d = T.derive(C, s);
    if (
      next &&
      !officeBlock(C, s) &&
      d.headcount >= d.desks + d.remoteSeats &&
      s.cash > next.cost + reserve()
    ) {
      tries(() => T.moveOffice(C, s));
      mark(`office ${next.name}`);
    }
    for (const u of C.upgrades)
      if (!upgradeBlock(C, s, u) && s.cash > upgradePrice(C, s, u) * 2 + reserve())
        tries(() => T.buyUpgrade(C, s, u.id));
    for (const kind of ["genre", "topic", "platform", "feature"] as UnlockKind[])
      for (const def of kind === "genre"
        ? C.genres
        : kind === "topic"
          ? C.topics
          : kind === "platform"
            ? C.platforms
            : C.features)
        if (!unlockBlock(C, s, kind, def.id) && s.cash > def.cost * 3 + reserve())
          tries(() => T.unlock(C, s, kind, def.id));
    const roles = C.roles
      .filter((r) => r.lps > 0 && !hireBlock(C, s, r))
      .sort((a, b) => b.lps / b.salary - a.lps / a.salary);
    for (const r of roles.slice(0, 2)) {
      const price = hirePrice(C, r, s.staff[r.id] ?? 0);
      if (s.cash > price + reserve() + r.salary * 3) tries(() => T.hire(C, s, r.id));
    }
    if (s.strike) mark("first strike");
    if (Math.floor(yearAt(C, s.day)) > Math.floor(yearAt(C, s.day - 0.5)))
      log.push(
        `== ${Math.floor(yearAt(C, s.day))}: cash $${Math.round(s.cash)}, level ${levelOf(C, s.xp)}, staff ${T.derive(C, s).headcount} (${T.derive(C, s).remote} remote), LOC/s ${Math.round(T.derive(C, s).teamLps)}, income/mo $${Math.round(T.derive(C, s).incomePerMonth)}, apps ${s.apps.length}, contracts ${s.stats.contracts_done}`,
      );
  }
  for (const [office, m] of Object.entries(fullMinutes))
    marks[`full in ${office}`] = `${m.toFixed(1)} min`;
  if (earnedAt2004 !== null) {
    const total = s.stats.earned - earnedAt2004;
    marks["income from 2004"] =
      `apps ${Math.round((100 * (total - contractPay)) / Math.max(1, total))}%, contracts ${Math.round((100 * contractPay) / Math.max(1, total))}%`;
  }
  marks["waiting on bugs"] =
    `${(waiting / 60).toFixed(1)} min (${Math.round((100 * waiting) / (minutes * 60))}% of play)`;
  if (strikeAdviceTaken) marks["strike advice"] ??= "taken";
  if (strikeRecovered) marks["strike recovered"] ??= "yes";
  return { s, log: [...snaps, ...log], marks, levelMinutes };
}

describe.skipIf(!process.env.SIM)("balance bot", () => {
  for (const p of PROFILES)
    it(`plays ${p.name}`, () => {
      const { s, log, marks } = play(p, Number(process.env.SIM_MINUTES ?? 120));
      console.log(
        `\n### ${p.name}\n${Object.entries(marks)
          .map(([k, v]) => `${k}: ${v}`)
          .join(
            "\n",
          )}\n${log.join("\n")}\nfinal ${dateLabel(C, s.day)} cash ${Math.round(s.cash)}\nupgrades ${s.upgrades.join(" ")}`,
      );
      expect(s.day).toBeGreaterThan(0);
      // With bug duty the active bot ships an app every few seconds late in the game (apps
      // don't grow with the studio yet, #150), and thousands of live apps take minutes.
    }, 900_000);

  it("keeps the early game on the design's targets (§11)", () => {
    // "12.3 min (8 Jul 2001)" → minutes and year; a mark never reached counts as never.
    const at = (marks: Record<string, string>, k: string) => {
      const m = /^([\d.]+) min \(.*(\d{4})\)$/.exec(marks[k] ?? "");
      return m ? { min: Number(m[1]), year: Number(m[2]) } : { min: Infinity, year: Infinity };
    };
    const active = play(PROFILES[0], 80).marks;
    expect(at(active, "first small app").min, "active: first app").toBeLessThanOrEqual(5);
    expect(at(active, "first medium app").min, "active: first medium app").toBeLessThanOrEqual(20);
    expect(at(active, "office Coworking Space").year, "active: Coworking").toBeLessThanOrEqual(
      2004,
    );
    expect(at(active, "first large app").year, "active: first large app").toBeLessThanOrEqual(2008);
    const casual = play(PROFILES[1], 30).marks;
    expect(at(casual, "first strike").year, "casual: no strike in 2001-2002").toBeGreaterThan(2002);
  }, 900_000);

  it("takes the casual bot 150-200 minutes to reach level 20 and checks every unlock gap", () => {
    const { levelMinutes } = play(PROFILES[1], 210);
    expect(levelMinutes[20]).toBeGreaterThanOrEqual(150);
    expect(levelMinutes[20]).toBeLessThanOrEqual(200);
    // #151 asks for at most 20 minutes between unlocks. The bot earns XP in lumps (a large
    // app at once), so no XP curve gets there: a curve only moves the longest wait (§6.8).
    // This guards against it growing past what the chosen curve gives (about 32 min at 19→20).
    let longest = 0;
    let at = 0;
    for (let level = 2; level <= 20; level++) {
      const gap = levelMinutes[level] - levelMinutes[level - 1];
      if (gap > longest) [longest, at] = [gap, level];
    }
    expect(longest, `longest wait is before level ${at}`).toBeLessThanOrEqual(32);
    for (let level = 2; level <= 20; level++)
      expect(unlocksAt(C, level).length, `level ${level} should open something`).toBeGreaterThan(0);
  }, 900_000);

  it("lets the no-quiz designer recover from a long strike", () => {
    const { s, marks } = play(PROFILES[2], 210);
    expect(marks["strike advice"]).toBeDefined();
    expect(marks["strike recovered"]).toBeDefined();
    expect(s.strike).toBe(false);
  }, 900_000);
});
