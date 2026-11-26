// Balance simulator (run on demand: SIM=1 npx vitest run src/game/balance.sim.test.ts).
// A greedy bot plays the real rules second by second and reports time to each stage.
import { describe, it } from "vitest";
import { DEFAULT_CATALOG as CAT } from "./defaults";
import * as eco from "./economy";
import * as st from "./studio";

interface Profile {
  name: string;
  clicksPerS: number;
  claim: number; // share of events claimed
  pitch: number; // share of the client's limit asked for (0 = list price)
  /** Seconds per hour the player is actually there (the rest: AFK). */
  presence: number;
  /** Bugs caught per code review (0 = never reviews). */
  review: number;
}

const PROFILES: Profile[] = [
  { name: "active", clicksPerS: 5, claim: 1, pitch: 0.8, presence: 3600, review: 2 },
  { name: "noevents", clicksPerS: 5, claim: 0, pitch: 0, presence: 3600, review: 0 },
  { name: "casual", clicksPerS: 2, claim: 0.5, pitch: 0.4, presence: 1800, review: 1 },
  { name: "afk", clicksPerS: 3, claim: 0.5, pitch: 0, presence: 300, review: 0 },
];

// Node's env without pulling in @types/node for one file.
const env =
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const HOURS = Number(env.SIM_HOURS ?? 6);

function buy(g: st.StudioGame, contracts: boolean, now: number): st.StudioGame {
  const reserve = eco.rates(g).wages * 45;
  // Upgrades: cheapest affordable first.
  for (const u of [...CAT.upgrades].sort((a, b) => a.cost_loc - b.cost_loc)) {
    if (!g.upgrades[u.id] && g.stage >= u.required_stage && g.loc >= u.cost_loc)
      g = eco.buyUpgrade(g, u) as st.StudioGame;
  }
  // Next stage.
  const next = CAT.stages.find((s) => s.number === g.stage + 1);
  if (next && g.cash >= next.cost + reserve)
    return eco.expand(g, CAT, next.number) as st.StudioGame;
  // Hire: best (output value - wage) per $ among unlocked tiers, if it keeps the reserve.
  const r = eco.rates(g);
  const perLoc = contracts ? r.billing_rate * st.PAY_PREMIUM * 1.15 : r.billing_rate;
  let best: { t: (typeof CAT.tiers)[number]; score: number; price: number } | null = null;
  for (const t of CAT.tiers) {
    if (t.unlock_stage > g.stage) continue;
    const owned = g.tiers[t.id]?.quantity ?? 0;
    if (t.max_quantity !== null && owned >= t.max_quantity) continue;
    const price = eco.hirePrice(t, owned);
    const eff = g.stage >= t.home_stage ? 1 : r.remote_efficiency;
    const net = t.lps * eff * perLoc - t.wage * r.wage_mult;
    if (net <= 0) continue;
    const score = net / price;
    if (!best || score > best.score) best = { t, score, price };
  }
  if (best && g.cash - best.price >= reserve + best.t.wage * 45) {
    g = eco.hire(g, best.t) as st.StudioGame;
    return buy(g, contracts, now);
  }
  return g;
}

function pickOffer(g: st.StudioGame, clicks: number, now: number) {
  const stars = st.starsOf(g.studio.rep);
  const r = eco.rates(g);
  // Plan without the pizza, and count clicks only for a lone job (they go to the focused one).
  const clickLps = g.studio.jobs.length === 0 ? clicks * r.loc_per_click : 0;
  let best: st.Offer | null = null;
  let bestRate = 0;
  for (const o of g.studio.board) {
    if (o.min_stars > stars) continue;
    const { need, hurts } = st.planFit(g, o, now, clickLps);
    if (hurts || need > o.deadline * 0.8) continue;
    const rate = o.payout / need;
    if (rate > bestRate) {
      best = o;
      bestRate = rate;
    }
  }
  return best;
}

interface Result {
  stages: (number | null)[];
  quietShare: number;
  idleJobShare: number;
  deliveries: number;
  late: number;
  buggy: number;
  cashAt: number[];
}

function play(p: Profile, contracts: boolean, seed: string): Result {
  const T0 = 0;
  let g = st.newStudioGame(seed, T0);
  const stages: (number | null)[] = [0, null, null, null, null];
  let quiet = 0;
  let idle = 0;
  const cashAt: number[] = [];
  let lates = 0;
  let buggies = 0;
  const counted = new Set<string>();
  for (let s = 1; s <= HOURS * 3600; s++) {
    const now = T0 + s * 1000;
    const here = s % 3600 < p.presence;
    const clicks = here ? p.clicksPerS : 0;
    g = contracts
      ? st.settleStudio(g, now)
      : ({ ...eco.settle(g, now), studio: g.studio } as st.StudioGame);
    if (here && contracts) g = st.seen(g, now);
    if (clicks > 0)
      g = contracts
        ? st.writeCodeStudio(g, clicks, now)
        : ({ ...eco.writeCode(g, clicks), studio: g.studio } as st.StudioGame);
    if (contracts) {
      // Events: a present player handles the share `claim` of them (all taps, every bug).
      const ev = g.studio.event;
      if (here && ev && st.rng(ev.id)() < p.claim) {
        try {
          if (ev.kind === "coffee")
            for (let k = 0; k < st.COFFEE_TAPS; k++) g = st.claimEvent(g, ev.id, now);
          else if (ev.kind === "outage")
            for (const i of ev.crawling ?? []) g = st.claimEvent(g, ev.id, now, i);
          else g = st.claimEvent(g, ev.id, now);
        } catch {
          /* gone */
        }
      }
      // Code review: active players catch 2 of 3, casual 1, and only if they're there.
      if (here && p.review > 0)
        for (const j of g.studio.jobs)
          if (!j.reviewed && j.progress > j.size * 0.5)
            g = st.reviewJob(g, j.id, p.review, 3 - p.review);
      if (!g.studio.autopilot && g.studio.delivered >= st.AUTOPILOT_AFTER && here)
        g = st.setAutopilot(g, true, now);
      // The autopilot (if any) is part of settle; a present player fills slots by hand.
      while (here && g.studio.jobs.length < st.slotsOf(g)) {
        const o = pickOffer(g, clicks, now);
        if (!o) break;
        g = st.acceptOffer(g, o.id, 1 + (o.patience - 1) * p.pitch, now);
      }
      if (g.studio.jobs.length === 0) idle++;
    }
    if (here || s % 600 === 0) g = buy(g, contracts, now);
    if (g.cash <= 0 && eco.rates(g).wages > 0) quiet++;
    for (let k = 1; k < 5; k++) if (stages[k] === null && g.stage > k) stages[k] = s;
    if (s % 1800 === 0) cashAt.push(Math.round(g.cash));
    for (const d of g.studio.deliveries) {
      if (counted.has(d.id) || d.paid === 0) continue;
      counted.add(d.id);
      if (d.outcome === "late") {
        lates++;
        if (env.LATE === p.name && lates <= 12) {
          const r = eco.rates(g);
          console.log(
            `LATE t=${(s / 60).toFixed(1)}m st${g.stage} ${d.title} paid${d.paid.toFixed(0)} jobs${g.studio.jobs.length}/${st.slotsOf(g)} lps${r.lps_full.toFixed(0)} pizza${now < g.studio.pizza_until} ev${g.studio.event?.kind ?? "-"}`,
          );
        }
      }
      if ((d.quality ?? 1) < st.BUGGY_QUALITY) buggies++;
    }
    if (env.TRACE === p.name && contracts && s % 300 === 0) {
      const r = eco.rates(g);
      const b = g.studio.board
        .map(
          (o) =>
            `${o.scale}:${o.size}/${o.deadline}s need${(o.size / Math.max(r.lps_full, 1e-9)).toFixed(0)}`,
        )
        .join(" ");
      console.log(
        `t=${s / 60}m st${g.stage} lps${r.lps_full.toFixed(1)} wages${r.wages.toFixed(1)} cash${g.cash.toFixed(0)} jobs${g.studio.jobs.length}/${st.slotsOf(g)} auto${g.studio.autopilot} del${g.studio.delivered} | ${b}`,
      );
    }
  }
  return {
    stages,
    quietShare: quiet / (HOURS * 3600),
    idleJobShare: idle / (HOURS * 3600),
    deliveries: g.studio.delivered,
    late: lates,
    buggy: buggies / Math.max(1, g.studio.delivered),
    cashAt,
  };
}

const mins = (s: number | null) => (s === null ? "  -  " : `${(s / 60).toFixed(0).padStart(4)}m`);

describe.runIf(env.SIM)("balance", () => {
  it("prints time to each stage", () => {
    const rows: string[] = [];
    for (const p of PROFILES) {
      for (const contracts of [false, true]) {
        const runs = ["a", "b", "c"].map((seed) => play(p, contracts, seed));
        const med = (k: number) => {
          const v = runs.map((r) => r.stages[k]).sort((a, b) => (a ?? 1e12) - (b ?? 1e12));
          return v[1];
        };
        const avg = (f: (r: Result) => number) => runs.reduce((a, r) => a + f(r), 0) / runs.length;
        rows.push(
          `${p.name.padEnd(7)} ${contracts ? "contracts" : "classic  "} | stage2 ${mins(med(1))} stage3 ${mins(med(2))} stage4 ${mins(med(3))} stage5 ${mins(med(4))} | quiet ${(avg((r) => r.quietShare) * 100).toFixed(0)}% noJob ${(avg((r) => r.idleJobShare) * 100).toFixed(0)}% jobs ${avg((r) => r.deliveries).toFixed(0)} late ${avg((r) => r.late).toFixed(0)} buggy ${(avg((r) => r.buggy) * 100).toFixed(0)}% | cash/30m ${runs[0].cashAt.slice(0, 6).join(",")}`,
        );
      }
    }
    console.log("\n" + rows.join("\n"));
  }, 600_000);
});
