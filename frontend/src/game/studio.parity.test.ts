// Parity fixtures for the progression service's copy of the contracts rules
// (services/progression/app/domain/studio.py). These scripted games run through studio.ts,
// and the steps, their outcomes and the state at checkpoints go into a JSON file that the
// Python tests replay step by step. If studio.ts changes, this test fails until the file
// is regenerated (`npx vitest run src/game/studio.parity.test.ts -u`) and studio.py is
// changed to match.
import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG as CAT } from "./defaults";
import * as eco from "./economy";
import * as st from "./studio";

const FIXTURE = "../../../services/progression/tests/fixtures/studio_parity.json";
const T0 = 1_764_000_000_000;
const CHECKPOINT_EVERY = 40;

type Step =
  | { at: number; op: "settle" }
  | { at: number; op: "code"; clicks: number }
  | { at: number; op: "patch"; cash?: number; stage?: number }
  | { at: number; op: "hire"; tier: string }
  | { at: number; op: "accept"; offer: string; pitch: number }
  | { at: number; op: "walk"; offer: string }
  | { at: number; op: "drop"; job?: string }
  | { at: number; op: "focus"; job: string }
  | { at: number; op: "review"; job: string; spotted: number; missed: number }
  | { at: number; op: "claim"; event: string; part?: number }
  | { at: number; op: "autopilot"; on: boolean };

/** One request, the way the local engine runs it (api.ts): settle, then the action. */
function apply(game: st.StudioGame, s: Step): [st.StudioGame, string] {
  const g = st.settleStudio(game, s.at);
  const t = s.at;
  try {
    return [act(g, s, t), "ok"];
  } catch (e) {
    if (e instanceof eco.GameRuleError) return [g, e.code];
    throw e;
  }
}

function act(g: st.StudioGame, s: Step, t: number): st.StudioGame {
  switch (s.op) {
    case "settle":
      return g;
    case "code":
      return st.writeCodeStudio(g, s.clicks, t);
    case "patch":
      return { ...g, cash: s.cash ?? g.cash, stage: s.stage ?? g.stage };
    case "hire": {
      const tier = CAT.tiers.find((x) => x.id === s.tier)!;
      return eco.hire(g, tier, g.tiers[s.tier]?.quantity ?? 0) as st.StudioGame;
    }
    case "accept":
      return st.acceptOffer(st.seen(g, t), s.offer, s.pitch, t);
    case "walk":
      return st.walkAway(st.seen(g, t), s.offer, t);
    case "drop":
      return st.dropJob(st.seen(g, t), t, s.job);
    case "focus":
      return st.focusJob(st.seen(g, t), s.job);
    case "review":
      return st.reviewJob(st.seen(g, t), s.job, s.spotted, s.missed);
    case "claim":
      return st.claimEvent(st.seen(g, t), s.event, t, s.part);
    case "autopilot":
      return st.setAutopilot(st.seen(g, t), s.on, t);
  }
}

type StepArgs = Step extends infer S ? (S extends Step ? Omit<S, "at"> : never) : never;

class Script {
  g: st.StudioGame;
  t: number;
  steps: Step[] = [];
  outcomes: string[] = [];
  checkpoints: Record<string, unknown> = {};

  constructor(
    readonly name: string,
    id: string,
  ) {
    this.t = T0;
    this.g = st.newStudioGame(id, T0);
  }

  run(dt: number, step: StepArgs): string {
    this.t += dt;
    const s = { at: this.t, ...step } as Step;
    const [g, outcome] = apply(this.g, s);
    this.g = g;
    this.steps.push(s);
    this.outcomes.push(outcome);
    const i = this.steps.length - 1;
    if (outcome !== "ok" || i % CHECKPOINT_EVERY === 0) this.checkpoint();
    return outcome;
  }

  checkpoint() {
    this.checkpoints[String(this.steps.length - 1)] = JSON.parse(JSON.stringify(this.g));
  }

  /** The best offer the player could take right now (unlocked, highest pay per LoC). */
  pick(): st.Offer | undefined {
    const stars = st.starsOf(this.g.studio.rep);
    return [...this.g.studio.board]
      .filter((o) => o.min_stars <= stars)
      .sort((a, b) => b.payout / b.size - a.payout / a.size)[0];
  }

  /** pick(), after waiting for the board to change while every offer is locked. */
  waitPick(): st.Offer {
    for (let o = this.pick(); ; o = this.pick()) {
      if (o) return o;
      this.run(10_000, { op: "settle" });
    }
  }

  /** Claim whatever event is in the room (all of an outage, every coffee tap). */
  claimAll(dt: number) {
    const ev = this.g.studio.event;
    if (!ev) return;
    if (ev.kind === "outage")
      for (const p of ev.crawling ?? []) this.run(dt, { op: "claim", event: ev.id, part: p });
    else if (ev.kind === "coffee")
      for (let i = 0; i < (ev.taps ?? 0); i++) this.run(dt, { op: "claim", event: ev.id });
    else this.run(dt, { op: "claim", event: ev.id });
  }

  done() {
    this.checkpoint();
    return {
      name: this.name,
      id: this.g.id,
      start: T0,
      steps: this.steps,
      outcomes: this.outcomes,
      checkpoints: this.checkpoints,
      // What the browser gets for the final game (GameState with `studio`).
      view: JSON.parse(JSON.stringify(st.toStudioState(this.g))),
    };
  }
}

/** A brand-new company: click through jobs, plus every way taking or dropping one fails. */
function firstJobs() {
  const s = new Script("first-jobs", "9a1c0d2e-0000-4000-8000-000000000001");
  for (let i = 0; i < 160; i++) {
    const job = s.g.studio.jobs[0];
    if (!job) {
      const o = s.pick();
      // Every offer can be locked (all premium): wait for the board to change.
      if (o) s.run(1000, { op: "accept", offer: o.id, pitch: 1 });
      else s.run(10_000, { op: "settle" });
    } else s.run(2000, { op: "code", clicks: 15 });
  }
  if (s.g.studio.jobs.length === 0) s.run(500, { op: "accept", offer: s.waitPick().id, pitch: 1 });
  const other = s.g.studio.board[0];
  s.run(500, { op: "accept", offer: other.id, pitch: 1 }); // slot_busy
  s.run(500, { op: "accept", offer: "nope", pitch: 1 }); // offer_gone (after slot_busy)
  s.run(500, { op: "focus", job: "nope" }); // no_job
  s.run(500, { op: "drop" });
  const walk = s.waitPick();
  s.run(500, { op: "accept", offer: walk.id, pitch: 1.8 }); // client_walked
  s.run(500, { op: "walk", offer: walk.id });
  s.run(500, { op: "walk", offer: walk.id }); // offer_gone
  const locked = s.g.studio.board.find((x) => x.min_stars > st.starsOf(s.g.studio.rep));
  if (locked) s.run(500, { op: "accept", offer: locked.id, pitch: 1 }); // not_enough_stars
  s.run(500, { op: "autopilot", on: true }); // autopilot_locked or ok
  // A job left to run late, then shipped late.
  if (s.g.studio.jobs.length > 0) s.run(500, { op: "drop" });
  const late = s.waitPick();
  s.run(500, { op: "accept", offer: late.id, pitch: 1 });
  s.run(late.deadline * 1000 + 5000, { op: "settle" });
  for (let i = 0; i < 60 && s.g.studio.jobs.length > 0; i++)
    s.run(2000, { op: "code", clicks: 60 });
  return s.done();
}

/** A paid team with a job, then 7 hours away: in one request, or one request a minute. */
function offline(name: string, everySeconds: number) {
  const s = new Script(name, "9a1c0d2e-0000-4000-8000-000000000002");
  s.run(1000, { op: "patch", cash: 400, stage: 2 });
  for (const tier of ["intern", "intern", "intern", "junior-dev", "junior-dev"])
    s.run(500, { op: "hire", tier });
  const o = s.waitPick();
  s.run(500, { op: "accept", offer: o.id, pitch: 1.05 });
  const away = 7 * 3600; // under the 8 h offline cap, so both ways cover the same time
  for (let x = 0; x < away; x += everySeconds) s.run(everySeconds * 1000, { op: "settle" });
  return s.done();
}

/** Away for 20 hours, past the 8 h cap: the board and events catch up to now, and an
 * offer from the board the player comes back to can be taken. */
function pastTheCap() {
  const s = new Script("past-the-cap", "9a1c0d2e-0000-4000-8000-000000000005");
  s.run(1000, { op: "patch", cash: 400, stage: 2 });
  for (const tier of ["intern", "intern", "junior-dev"]) s.run(500, { op: "hire", tier });
  const o = s.waitPick();
  s.run(500, { op: "accept", offer: o.id, pitch: 1 });
  s.run(20 * 3600 * 1000, { op: "settle" });
  s.checkpoint();
  if (s.g.studio.jobs.length > 0) s.run(500, { op: "drop" });
  s.run(500, { op: "accept", offer: s.waitPick().id, pitch: 1 });
  return s.done();
}

/** A bigger studio played actively for 90 minutes: several slots, reviews, every event. */
function studioDepth() {
  const s = new Script("studio-depth", "9a1c0d2e-0000-4000-8000-000000000003");
  s.run(1000, { op: "patch", cash: 400_000, stage: 4 });
  for (const tier of [
    "intern",
    "intern",
    "junior-dev",
    "junior-dev",
    "dev-farm",
    "senior-10x",
    "scrum-team",
  ])
    s.run(300, { op: "hire", tier });
  let ignoredOutage = false;
  for (let i = 0; i < 1100; i++) {
    const st_ = s.g.studio;
    if (st_.event) {
      // Let one outage run out, to see the bugs land.
      if (st_.event.kind === "outage" && !ignoredOutage) ignoredOutage = true;
      else s.claimAll(400);
    }
    const free = st.slotsOf(s.g) - s.g.studio.jobs.length;
    if (free > 0) {
      const rush = s.g.studio.board.find((x) => x.rush);
      const o = rush ?? s.pick();
      if (o)
        s.run(400, { op: "accept", offer: o.id, pitch: Math.min(o.patience, 1 + (i % 4) * 0.1) });
    }
    const unreviewed = s.g.studio.jobs.find((j) => !j.reviewed && j.progress > j.size / 2);
    if (unreviewed) {
      s.run(400, { op: "review", job: unreviewed.id, spotted: i % 3, missed: 1 });
      if (i % 5 === 0) s.run(200, { op: "review", job: unreviewed.id, spotted: 3, missed: 0 }); // already_reviewed
    }
    const jobs = s.g.studio.jobs;
    if (jobs.length > 1 && i % 7 === 0) s.run(300, { op: "focus", job: jobs[jobs.length - 1].id });
    if (i === 300) s.run(300, { op: "claim", event: "nope" }); // event_gone
    if (s.g.studio.delivered >= st.AUTOPILOT_AFTER && !s.g.studio.autopilot && i > 500)
      s.run(300, { op: "autopilot", on: true });
    s.run(4000, { op: "code", clicks: 12 });
  }
  const ev = s.g.studio.event;
  if (ev?.kind === "outage") s.run(100, { op: "claim", event: ev.id, part: 99 }); // missed
  s.run(3 * 3600 * 1000, { op: "settle" }); // autopilot and retainers while away
  return s.done();
}

/** Wages and no money: quiet quitting, then a job that pays the team out of it. */
function broke() {
  const s = new Script("broke", "9a1c0d2e-0000-4000-8000-000000000004");
  s.run(1000, { op: "patch", cash: 200, stage: 2 });
  s.run(500, { op: "hire", tier: "junior-dev" });
  s.run(500, { op: "hire", tier: "intern" });
  s.run(120_000, { op: "settle" });
  const o = s.waitPick();
  s.run(500, { op: "accept", offer: o.id, pitch: 1 });
  for (let i = 0; i < 80; i++) s.run(5000, { op: "code", clicks: 10 });
  s.run(2 * 3600 * 1000, { op: "settle" });
  return s.done();
}

describe("parity fixtures for the progression copy of the contracts rules", () => {
  it("match the committed file", async () => {
    const tiers = Object.fromEntries(CAT.tiers.map((t) => [t.id, t]));
    const fixture = {
      note: "Generated by frontend/src/game/studio.parity.test.ts. Do not edit by hand.",
      tiers,
      rng: Object.fromEntries(
        ["", "9a1c0d2e-0000-4000-8000-000000000001:1", "game:retainer:j7"].map((seed) => {
          const r = st.rng(seed);
          return [seed, Array.from({ length: 10 }, () => r())];
        }),
      ),
      scenarios: [
        firstJobs(),
        offline("offline-once", 7 * 3600),
        offline("offline-steps", 60),
        studioDepth(),
        broke(),
        pastTheCap(),
      ],
    };
    await expect(JSON.stringify(fixture) + "\n").toMatchFileSnapshot(FIXTURE);
  });
});
