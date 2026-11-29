// Records real autosave transitions from the TS engine for progression's validator tests
// (services/progression/tests/fixtures/engine_transitions.json). A greedy bot plays with
// 30 clicks/s, puts half the team on bug duty while a finished project waits on its bugs,
// starts at most one app a minute and saves every 60 s; every transition must be accepted.
//
//   npx esbuild scripts/record-transitions.ts --bundle --platform=node --format=esm \
//     --outfile=/tmp/rec.mjs && node /tmp/rec.mjs <out.json>
import { writeFileSync } from "node:fs";
import { MODELS, featureFit, quote, specProblem } from "../src/game/apps";
import { DEFAULT_CONTENT as C } from "../src/game/content";
import type { AppSpec, Save, Tier } from "../src/game/model";
import {
  hireBlock,
  hirePrice,
  isAvailable,
  levelOf,
  nextOffice,
  officeBlock,
  salaries,
  unlockBlock,
  upgradeBlock,
  upgradePrice,
  type UnlockKind,
} from "../src/game/rules";
import * as T from "../src/game/tycoon";
import { fixtureJson } from "./fixture-json";

const out = process.argv[2];
if (!out) throw new Error("usage: node rec.mjs <out.json>");

const tries = (s: Save, f: (s: Save) => Save) => {
  try {
    return f(s);
  } catch {
    return s;
  }
};

function bestSpec(s: Save, size: Tier): AppSpec | null {
  let best: { spec: AppSpec; score: number } | null = null;
  const own = (k: UnlockKind, id: string) => isAvailable(C, s, k, id);
  for (const g of C.genres.filter((x) => own("genre", x.id)))
    for (const t of C.topics.filter((x) => own("topic", x.id)))
      for (const model of MODELS) {
        const platforms = C.platforms
          .filter(
            (p) => own("platform", p.id) && (p.genres.length === 0 || p.genres.includes(g.id)),
          )
          .slice(0, 2)
          .map((p) => p.id);
        const features = C.features
          .filter((f) => own("feature", f.id) && featureFit(C, f.id, g.id, t.id) > 0.05)
          .slice(0, C.balance.apps[size].slots)
          .map((f) => f.id);
        const spec: AppSpec = {
          size,
          genre: g.id,
          topic: t.id,
          platforms,
          features,
          model,
          sequel_of: null,
        };
        if (specProblem(C, s, spec)) continue;
        const q = quote(C, s, spec);
        if (!best || q.lifetime / q.loc > best.score) best = { spec, score: q.lifetime / q.loc };
      }
  return best?.spec ?? null;
}

/**
 * The real second the bot last started an app. Like a person going through the wizard, it
 * starts at most one a minute: with bug duty nothing else slows apps down, and thousands of
 * live apps would make a 3-hour recording take hours.
 */
let lastApp = -60;

/** One real second of play: 30 clicks, the quiz, bug duty, shipping, buying. */
function second(s: Save, t: number): Save {
  s = T.advance(C, s, 1);
  s = T.writeCode(C, s, 30);
  const bug = s.projects.find((p) => T.openBugs(s, p) > 0 && s.day >= p.locked_until);
  if (bug && t % 3 === 0) s = T.answerBug(C, s, bug.id, t % 7 !== 0);
  // Bug duty: half the team on bugs while a finished project waits on them.
  const duty = s.projects.some((p) => T.isComplete(p) && T.openBugs(s, p) > 0) ? 0.5 : 0;
  if (s.bug_duty !== duty) s = T.setBugDuty(C, s, duty);
  for (const p of [...s.projects])
    if (T.isComplete(p) && T.openBugs(s, p) === 0) s = T.ship(C, s, p.id);
  if (T.derive(C, s).freeSlots > 0) {
    const level = levelOf(C, s.xp);
    const size: Tier =
      level >= 6 && s.cash > 2e5 ? "large" : level >= 2 && s.cash > 15000 ? "medium" : "small";
    const spec = s.stats.contracts_done >= 3 && t - lastApp >= 60 ? bestSpec(s, size) : null;
    if (spec) {
      const before = s.projects.length;
      s = tries(s, (x) => T.startApp(C, x, spec, `App ${x.serial}`));
      if (s.projects.length > before) lastApp = t;
    } else if (s.offers.length) s = tries(s, (x) => T.acceptOffer(C, x, x.offers[0].id));
  }
  const reserve = salaries(C, s) * 3;
  const next = nextOffice(C, s);
  if (next && !officeBlock(C, s) && s.cash > next.cost + reserve)
    s = tries(s, (x) => T.moveOffice(C, x));
  for (const u of C.upgrades)
    if (!upgradeBlock(C, s, u) && s.cash > upgradePrice(C, s, u) * 2 + reserve)
      s = tries(s, (x) => T.buyUpgrade(C, x, u.id));
  for (const kind of ["genre", "topic", "platform", "feature"] as UnlockKind[])
    for (const d of kind === "genre"
      ? C.genres
      : kind === "topic"
        ? C.topics
        : kind === "platform"
          ? C.platforms
          : C.features)
      if (!unlockBlock(C, s, kind, d.id) && s.cash > d.cost * 3 + reserve)
        s = tries(s, (x) => T.unlock(C, x, kind, d.id));
  for (const r of C.roles.filter((r) => r.lps > 0 && !hireBlock(C, s, r)))
    if (s.cash > hirePrice(C, r, s.staff[r.id] ?? 0) + reserve + r.salary * 3)
      s = tries(s, (x) => T.hire(C, x, r.id));
  return s;
}

const strip = (s: Save) => ({ ...s, news: [] });
let s = T.newGame("00000000-0000-4000-8000-000000000099", 99, C);
const transitions: { prev: Save; next: Save; elapsed: number }[] = [];
let prev = s;
for (let t = 1; t <= 60 * 60; t++) {
  s = second(s, t);
  if (t % 60 === 0) {
    // Keep the first 9 saves, then one every 7.5 minutes of play.
    const minute = t / 60;
    if (minute <= 9 || minute % 8 === 0)
      transitions.push({ prev: strip(prev), next: strip(s), elapsed: 60 });
    prev = s;
  }
}
// The tab closes for 8 hours: the calendar doesn't move, so nothing changes.
transitions.push({ prev: strip(s), next: strip(s), elapsed: 8 * 3600 });
writeFileSync(
  out,
  fixtureJson({
    note: "Real autosave transitions (60 s apart, 30 clicks/s, then an 8 h absence with the tab closed) recorded from frontend/src/game/tycoon.ts by frontend/scripts/record-transitions.ts (seed 99), news left out. Do not edit by hand.",
    transitions,
  }),
);
console.log(`wrote ${transitions.length} transitions to ${out}`);
