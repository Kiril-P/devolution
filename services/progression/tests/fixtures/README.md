# Test fixtures

| File | What | Made by |
|---|---|---|
| `content.json` | The default v3 definitions (`frontend/src/game/content.ts`) | `node frontend/scripts/export-content.ts <out.json>` |
| `engine_transitions.json` | Real autosave transitions from the TS engine; `validate_transition` must accept every one | `frontend/scripts/record-transitions.ts` (see its header) |
| `engine_transitions_stress.json` | 7 transitions from a stress run: someone hired and let go within one autosave, people let go across a payday and hired back, cancelled projects | the patch below |
| `engine_quotes.json` | 360 engine quotes (`apps.ts` `quote()` and `appLoc()`) for random specs, days, open bugs, upgrades and achievements; `saves.py`'s appeal, review and lifetime bounds must never be below them, and `app_loc` must equal them | the script below |

All of them are written by `frontend/scripts/fixture-json.ts`: compact JSON, one list item
per line. Regenerate them all whenever the engine's rules or the default content change, and run
`pytest`: a bound below the engine means honest saves get refused.

## Regenerating `engine_quotes.json`

Save this as `frontend/scripts/record-quotes.ts` (the imports are relative to that folder;
anywhere else works if you fix them) and run, from `frontend/`:

```sh
npx esbuild scripts/record-quotes.ts --bundle --platform=node --format=esm --outfile=/tmp/quotes.mjs
node /tmp/quotes.mjs ../services/progression/tests/fixtures/content.json \
  ../services/progression/tests/fixtures/engine_quotes.json
```

It uses its own seeded generator, so the same engine and content give the same file.

```ts
import { readFileSync, writeFileSync } from "node:fs";
import { appLoc, quote } from "../src/game/apps";
import { trending } from "../src/game/market";
import type { AppSpec, Content, Model, Save, Tier } from "../src/game/model";
import { newGame } from "../src/game/tycoon";
import { fixtureJson } from "./fixture-json";

const [contentPath, out] = process.argv.slice(2);
const C: Content = JSON.parse(readFileSync(contentPath, "utf-8"));

let state = 12345;
const rnd = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
const sample = <T>(xs: T[], n: number) => [...xs].sort(() => rnd() - 0.5).slice(0, n);

const SIZES: Tier[] = ["small", "medium", "large"];
const MODELS: Model[] = ["paid", "subscription", "ads"];
const revenueUps = C.upgrades.filter((u) => ["revenue_mult", "platform_loc", "lifespan_mult"].includes(u.effect));
const rows: unknown[] = [];

for (let i = 0; i < 360; i++) {
  // A third before 2004, a third before 2008, the rest anywhere up to 2045.
  const yearSpan = i % 3 === 0 ? 4 : i % 3 === 1 ? 8 : 45;
  const day = Math.floor(rnd() * yearSpan * 360 * 2) / 2;
  const seed = Math.floor(rnd() * 2 ** 32);
  const s: Save = newGame("00000000-0000-4000-8000-000000000042", seed, C);
  s.day = day;
  s.upgrades = sample(revenueUps, Math.floor(rnd() * (revenueUps.length + 1))).map((u) => u.id);
  if (rnd() < 0.3) s.achievements = ["killer-app"];
  const hot = trending(C, s, day);
  const useHot = rnd() < 0.6;
  const genre = useHot ? pick(hot.genres) : pick(C.genres).id;
  const topic = useHot ? pick(hot.topics) : pick(C.topics).id;
  const size = pick(SIZES);
  const slots = C.balance.apps[size].slots;
  // Prefer features trending this year (×1.1 each), and sometimes bad fits on purpose.
  const year = C.balance.start_year + day / 360;
  const trendy = C.features.filter((f) => f.trend && year >= f.trend[0] && year < f.trend[1]);
  const pool = rnd() < 0.5 && trendy.length ? [...trendy, ...C.features] : C.features;
  const features = [...new Set(sample(pool, Math.floor(rnd() * (slots + 1))).map((f) => f.id))];
  const platforms = sample(C.platforms, 1 + Math.floor(rnd() * 4)).map((p) => p.id);
  const model = i % 7 === 0 ? "ads" : i % 7 === 1 ? "subscription" : pick(MODELS);
  let sequel_of: string | null = null;
  if (rnd() < 0.15) {
    sequel_of = "a1";
    s.apps = [
      {
        id: "a1",
        name: "Original",
        spec: { size, genre, topic, platforms, features: [], model, sequel_of: null },
        launch_day: Math.max(0, day - rnd() * 720),
        lifespan_days: 300,
        lifetime: 1,
        appeal: 1,
        review: rnd() < 0.7 ? 8 : 5,
        open_bugs: 0,
        earned: 0,
        rate: 0,
        breakdown: {} as never,
        rivals_seen: [],
      },
    ];
  }
  const spec: AppSpec = { size, genre, topic, platforms, features, model, sequel_of };
  const openBugs = rnd() < 0.5 ? 0 : Math.floor(rnd() * 6);
  const q = quote(C, s, spec, openBugs, day);
  rows.push({
    day,
    seed,
    upgrades: s.upgrades,
    achievements: s.achievements,
    spec,
    open_bugs: openBugs,
    loc: appLoc(C, s, spec, day),
    appeal: q.appeal,
    review: q.review,
    lifetime: q.lifetime,
    lifespan_days: q.lifespanDays,
  });
}
writeFileSync(
  out,
  fixtureJson(
    {
      note: "Engine quotes (frontend/src/game/apps.ts quote() and appLoc()) for random specs, days, upgrades and achievements, using tests/fixtures/content.json. Generated by the script in tests/fixtures/README.md; do not edit by hand.",
      quotes: rows,
    }),
);
console.log(`wrote ${rows.length} quotes to ${out}`);
```

## Regenerating `engine_transitions_stress.json`

Apply this patch to a copy of `record-transitions.ts` (as `frontend/scripts/record-stress.ts`),
bundle it like the original and run `node /tmp/stress.mjs <out.json> 99 180` (seed, minutes).
It keeps every transition; the fixture is transitions 1, 2, 5, 8, 21, 50 and 101 (paydays
with people let go, and cancelled projects in 21, 50 and 101). Other seeds
and longer runs must be accepted too (seeds 1, 7, 99 and 12345 for 180 minutes were: 724
transitions, 99 hire-and-let-go cycles each).

```diff
--- a/frontend/scripts/record-transitions.ts
+++ b/frontend/scripts/record-stress.ts
@@ -100,22 +100,48 @@
           : C.features)
       if (!unlockBlock(C, s, kind, d.id) && s.cash > d.cost * 3 + reserve)
         s = tries(s, (x) => T.unlock(C, x, kind, d.id));
-  for (const r of C.roles.filter((r) => r.lps > 0 && !hireBlock(C, s, r)))
+  for (const r of C.roles.filter((r) => r.lps > 0 && !hireBlock(C, s, r) && Object.values(s.staff).reduce((x, y) => x + y, 0) < C.offices.find((o) => o.number === s.office)!.desks + C.offices.find((o) => o.number === s.office)!.remote - 3))
     if (s.cash > hirePrice(C, r, s.staff[r.id] ?? 0) + reserve + r.salary * 3)
       s = tries(s, (x) => T.hire(C, x, r.id));
+  // Stress: hire and let go within the minute, fire across paydays, cancel, pause.
+  if (t % 97 === 0) {
+    const r = C.roles.filter((r) => r.lps > 0 && !hireBlock(C, s, r)).pop();
+    if (r && s.cash > hirePrice(C, r, s.staff[r.id] ?? 0)) {
+      s = tries(s, (x) => T.hire(C, x, r.id));
+      PENDING_FIRE = { id: r.id, at: t + 20 + (t % 30) };
+    }
+  }
+  if (PENDING_FIRE && t >= PENDING_FIRE.at) {
+    const before = s.staff[PENDING_FIRE.id] ?? 0;
+    s = tries(s, (x) => T.fire(C, x, PENDING_FIRE!.id));
+    if ((s.staff[PENDING_FIRE.id] ?? 0) < before) TRANSIENT++;
+    PENDING_FIRE = null;
+  }
+  if (t % 611 === 0) {
+    const id = Object.keys(s.staff)[0];
+    if (id) { s = tries(s, (x) => T.fire(C, x, id)); REHIRE = { id, at: t + 40 }; }
+  }
+  if (REHIRE && t >= REHIRE.at) { s = tries(s, (x) => T.hire(C, x, REHIRE!.id)); REHIRE = null; }
+  if (t % 433 === 0 && s.projects.length > 1) s = tries(s, (x) => T.cancelProject(C, x, x.projects[x.projects.length - 1].id));
+  if (t % 257 === 0) s = T.setPaused(C, s, true);
+  if (t % 257 === 5) s = T.setPaused(C, s, false);
   return s;
 }
 
+let PENDING_FIRE: { id: string; at: number } | null = null;
+let TRANSIENT = 0;
+let REHIRE: { id: string; at: number } | null = null;
 const strip = (s: Save) => ({ ...s, news: [] });
-let s = T.newGame("00000000-0000-4000-8000-000000000099", 99, C);
+const SEED = Number(process.argv[3] ?? 99);
+const MINUTES = Number(process.argv[4] ?? 60);
+let s = T.newGame("00000000-0000-4000-8000-000000000099", SEED, C);
 const transitions: { prev: Save; next: Save; elapsed: number }[] = [];
 let prev = s;
-for (let t = 1; t <= 60 * 60; t++) {
+for (let t = 1; t <= 60 * MINUTES; t++) {
   s = second(s, t);
   if (t % 60 === 0) {
     // Keep the first 9 saves, then one every 7.5 minutes of play.
     const minute = t / 60;
-    if (minute <= 9 || minute % 8 === 0)
       transitions.push({ prev: strip(prev), next: strip(s), elapsed: 60 });
     prev = s;
   }
@@ -129,4 +155,4 @@
     transitions,
   }),
 );
-console.log(`wrote ${transitions.length} transitions to ${out}`);
+console.log(`transient hires ${TRANSIENT}; wrote ${transitions.length} transitions to ${out}`);
```
