// Contracts mode ("the studio"): a prototype of Release 2 that runs only in the browser
// (local engine). Code is not money until it ships: clicks and staff write LoC, cash comes
// only from delivered contracts, and wages keep draining. Random events (Pizza Friday, Rush
// job) spawn while you play. Built on the Release 1 rules in economy.ts, which it doesn't
// change: hiring, upgrades and stages work exactly as before.
//
// Everything is decided by pure functions of the saved game and the time, so a reload or
// a day away gives the same result. settleStudio() walks from one moment where something
// happens (a job ships, a deadline passes, cash runs out, an offer expires, an event
// spawns) to the next; between those moments every rate is constant.

import * as eco from "./economy";
import type { GameState } from "./types";

export const BOARD_SIZE = 3;
/** Contracts pay this much more per LoC than Release 1's billing did: there's downtime. */
export const PAY_PREMIUM = 1;
/** Reputation needed for 1..5 stars. */
export const STAR_REP = [6, 20, 50, 120, 300];
export const LATE_PAY = 0.5;
export const EARLY_TIP = 0.1;
export const LATE_REP = 2;
export const DROP_REP = 1;
/** The highest price multiplier a pitch can ask for. */
export const PITCH_MAX = 1.8;

/** Deliveries before the team can pick its own jobs (autopilot). */
export const AUTOPILOT_AFTER = 5;

export const PIZZA_MULT = 3;
export const PIZZA_MS = 60_000;
export const RUSH_PAY = 3;
export const EVENT_VISIBLE_MS = 12_000;

/** Coffee machine broke: everyone at half speed until someone fixes it (taps) or 90 s pass. */
export const COFFEE_MULT = 0.5;
export const COFFEE_TAPS = 6;
export const COFFEE_MS = 90_000;
/** Prod is down: squash every bug in 15 s, or lose reputation and the bugs land in your jobs. */
export const OUTAGE_BUGS = 5;
export const OUTAGE_MS = 15_000;
export const OUTAGE_REP = 2;

/** Job slots by stage (1..5); each Scrum Team on the roster adds one more (max one). */
export const SLOTS_BY_STAGE = [1, 1, 2, 2, 3];

/** Bugs per line, by who wrote it: interns are sloppy, seniors are clean. */
export const BUG_RATE: Record<string, number> = {
  intern: 0.05,
  "junior-dev": 0.035,
  "dev-farm": 0.045,
  "senior-10x": 0.004,
  "scrum-team": 0.012,
  "ai-copilot": 0.03,
  "agent-swarm": 0.02,
  "quantum-farm": 0.008,
  alien: 0.003,
  singularity: 0.001,
  mike: 0,
};
export const CLICK_BUGS = 0.01;
/** Bugs a client tolerates per line; strict (premium) clients less, rush clients more. */
export const TOLERANCE = 0.025;
/** Below this quality a delivery costs a star point instead of earning reputation. */
export const BUGGY_QUALITY = 0.75;
/** A code review: each spotted bug removes this share of a job's bugs; a miss adds some. */
export const REVIEW_FIX = 0.35;
export const REVIEW_MISS = 0.004; // × size

/** A happy client (on time, clean code) may sign a retainer: $/s for a while. */
export const RETAINER_CHANCE = 0.3;
export const RETAINER_MS = 600_000;
export const RETAINER_SHARE = 0.6; // of the job's payout, over the whole retainer
export const MAX_RETAINERS = 3;
export const FIRST_EVENT_MS = 75_000;
export const EVENT_GAP_MS: [number, number] = [150_000, 330_000];

export interface Offer {
  id: string;
  client: string;
  title: string;
  size: number; // LoC
  deadline: number; // seconds from acceptance
  payout: number; // $
  rep: number;
  min_stars: number;
  expires_at: number; // ms
  rush: boolean;
  /** Highest pitch multiplier this client accepts (the pitch minigame's hidden limit). */
  patience: number;
  /** The board keeps one of each: a quick fix, a normal job, a big one. */
  scale?: Scale;
  /** Bugs per line this client accepts (premium clients are strict). */
  tolerance?: number;
}

export type Scale = "quick" | "normal" | "big";

const WORK: Record<Scale, [number, number]> = {
  quick: [15, 30],
  normal: [40, 90],
  big: [120, 200],
};

export interface Job {
  id: string;
  client: string;
  title: string;
  size: number;
  progress: number;
  payout: number; // after the pitch
  rep: number;
  deadline: number; // seconds
  due_at: number; // ms
  rush: boolean;
  bugs: number;
  /** Bugs the client accepts before the pay drops. */
  tolerance: number;
  /** One code review per job. */
  reviewed: boolean;
}

export type EventKind = "pizza" | "rush" | "coffee" | "outage";

export interface StudioEvent {
  id: string;
  kind: EventKind;
  expires_at: number;
  /** 0..1: where in the room it appears. */
  spot: number;
  /** Coffee: taps still needed. */
  taps?: number;
  /** Outage: which of the OUTAGE_BUGS bugs are still crawling. */
  crawling?: number[];
}

export type Outcome = "early" | "on_time" | "late" | "dropped" | "walked";

export interface Delivery {
  id: string;
  client: string;
  title: string;
  paid: number;
  rep: number; // change, can be negative
  outcome: Outcome;
  at: number;
  /** 0.4..1: how clean the code was (1 = within the client's tolerance). */
  quality?: number;
  /** The client liked it and signed a retainer. */
  retainer?: boolean;
}

export interface Retainer {
  id: string;
  client: string;
  per_s: number;
  until: number;
}

export interface Studio {
  rep: number;
  /** Counter feeding the seeded rolls: every offer and event gets the next number. */
  seq: number;
  board: Offer[];
  jobs: Job[];
  /** The job your clicks go to (the first one when unset). */
  focus?: string | null;
  retainers: Retainer[];
  event: StudioEvent | null;
  next_event_at: number;
  pizza_until: number;
  /** The latest results, newest last (the UI shows each one once). */
  deliveries: Delivery[];
  delivered: number;
  /** The team takes the best job it can finish in time, at list price, when the slot frees. */
  autopilot?: boolean;
  /** When the player last did something; bad events only hit a player who's there. */
  last_seen?: number;
}

export interface StudioGame extends eco.GameModel {
  studio: Studio;
}

export interface OfferView extends Offer {
  expires_in: number; // s
  locked: boolean; // not enough stars
  /** Seconds the team alone would need, sharing its time with the running jobs. */
  team_need: number | null;
  /** A running job that taking this would make late, or null. */
  hurts: string | null;
}

export interface JobView extends Job {
  due_in: number; // s, negative when late
  /** The quality it would ship at right now. */
  quality: number;
  focused: boolean;
}

export interface EventView {
  id: string;
  kind: EventKind;
  expires_in: number;
  spot: number;
  taps?: number;
  crawling?: number[];
}

export interface StudioView {
  rep: number;
  stars: number;
  /** Reputation the next star needs, or null at 5 stars. */
  next_star_rep: number | null;
  board: OfferView[];
  jobs: JobView[];
  /** The focused job (where clicks go), for the HUD; null with no jobs. */
  job: JobView | null;
  slots: number;
  retainers: (Retainer & { ends_in: number })[];
  /** Retainer income, $/s. */
  income: number;
  event: EventView | null;
  /** Seconds of Pizza Friday left, or null. */
  pizza_in: number | null;
  /** Everyone's speed multiplier right now (pizza, broken coffee machine). */
  mult: number;
  /** Bugs per line the team writes right now. */
  bug_rate: number;
  deliveries: Delivery[];
  delivered: number;
  autopilot: boolean;
  /** Deliveries still needed before the autopilot unlocks (0 = unlocked). */
  autopilot_in: number;
  /** Seconds until the next thing happens on its own; the UI reloads then. */
  next_change_in: number | null;
}

// ---- seeded randomness ------------------------------------------------------------------

/** A tiny seeded generator (mulberry32 over a string hash): same seed, same rolls. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 1234 → 1200, 87 → 87, 0.4 → 1: two significant digits, at least 1. */
export function nice(n: number): number {
  if (n < 100) return Math.max(1, Math.round(n));
  const p = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.round(n / p) * p;
}

export function starsOf(rep: number): number {
  return STAR_REP.filter((r) => rep >= r).length;
}

// ---- jobs --------------------------------------------------------------------------------

// [client, job] per stage; later stages also draw from the one before.
const JOBS: [string, string][][] = [
  [
    ["Your nephew", "Make my Minecraft server faster"],
    ["Local bakery", "Menu as a PDF, but online"],
    ["Mum", "Make the printer work"],
    ["Plumber Dave", "One-page site, must have a fax number"],
    ["Book club", "A forum, like it's 2004"],
    ["Corner shop", "Loyalty card app"],
  ],
  [
    ["Dr. Molar's", "Dentist booking site"],
    ["CryptoBro420", "Landing page for a coin"],
    ["Gym chain", "Class schedule app"],
    ["Wedding planner", "RSVP form with seating chart"],
    ["Pet groomer", "Instagram but for dogs"],
  ],
  [
    ["Regional bank", "COBOL migration (part 1 of 40)"],
    ["Seed-stage startup", "MVP by Friday"],
    ["Logistics firm", "Track every pallet"],
    ["Ad agency", "Put AI in it"],
    ["City council", "Parking permit portal"],
  ],
  [
    ["Government", "Tax portal that survives April"],
    ["Unicorn", "Uber for dogs, but B2B"],
    ["Airline", "Rebooking that rebooks"],
    ["Streaming giant", "Recommendations nobody asked for"],
  ],
  [
    ["Mars colony", "Life support OS (no Fridays)"],
    ["The Alien", "Translate their legacy code"],
    ["Moon casino", "Low-gravity slot machines"],
  ],
];

const RUSH_JOBS: [string, string][] = [
  ["Panicked CEO", "Site is down, demo in an hour"],
  ["Investor", "Pitch deck app, NOW"],
  ["Hackathon team", "Their backend died"],
  ["Influencer", "Merch store before the stream"],
];

/** What the team writes per second right now (quiet quitting included), plus a few
    clicks, for sizing jobs: a broke studio gets jobs it can still finish. */
function pace(g: eco.GameModel, teamOnly = false): number {
  const r = eco.rates(g);
  const quiet = g.cash <= 0 && r.wages > 0;
  const team = Math.max(0, quiet ? r.lps_quiet : r.lps_full);
  // Quick fixes fit the team alone (so the autopilot always has one), once there is a team.
  return teamOnly && team > 0 ? team : team + 3 * r.loc_per_click;
}

function nextId(g: StudioGame): [StudioGame, string, () => number] {
  const seq = g.studio.seq + 1;
  const id = `${g.id}:${seq}`;
  return [{ ...g, studio: { ...g.studio, seq } }, `j${seq}`, rng(id)];
}

/** A new offer for the board at time `t`, sized to what the studio can do right now. */
export function makeOffer(
  game: StudioGame,
  t: number,
  rush = false,
  scale: Scale = "normal",
): [StudioGame, Offer] {
  const [g, id, r] = nextId(game);
  const billing = eco.rates(g).billing_rate;
  const stars = starsOf(g.studio.rep);

  // A brand-new company's very first job is a gentle one: a minute of clicking.
  const fresh = g.stage === 1 && Object.values(g.tiers).every((t) => t.quantity === 0);
  if (fresh && g.studio.delivered === 0 && g.studio.seq <= 1 && !rush) {
    return [
      g,
      {
        id,
        client: "Your nephew",
        title: "Fix my WordPress",
        size: 40,
        deadline: 60,
        payout: 25,
        rep: 1,
        min_stars: 0,
        expires_at: t + 600_000,
        rush: false,
        patience: 1.3,
        scale: "quick",
        tolerance: 0.04,
      },
    ];
  }

  const [lo, hi] = WORK[scale];
  const work = rush ? 30 + r() * 15 : lo + r() * (hi - lo);
  const size = nice(Math.max(15, pace(g, scale === "quick") * work * (0.8 + 0.4 * r())));
  const slack = rush ? 1.5 : 1.6 + r() * 1.2;
  const premium = !rush && stars < 5 && r() < 0.3;
  const min_stars = premium ? stars + 1 : Math.max(0, stars - Math.floor(r() * 2));
  const pay =
    size *
    billing *
    PAY_PREMIUM *
    (1 + (2.8 - slack) * 0.2) *
    (1 + 0.06 * min_stars) *
    (premium ? 1.15 : 1) *
    (rush ? RUSH_PAY : 1);
  const pool = rush ? RUSH_JOBS : JOBS.slice(Math.max(0, g.stage - 2), g.stage).flat();
  const [client, title] = pool[Math.floor(r() * pool.length)];
  return [
    g,
    {
      id,
      client,
      title,
      size,
      deadline: Math.ceil(work * slack),
      payout: nice(pay),
      rep: rush ? 2 : 1 + min_stars + (scale === "big" ? 1 : 0),
      min_stars,
      expires_at: t + (rush ? 30_000 : 120_000 + r() * 120_000),
      rush,
      patience: 1.1 + r() * 0.3,
      scale,
      tolerance: premium ? TOLERANCE * 0.6 : rush ? TOLERANCE * 1.6 : TOLERANCE,
    },
  ];
}

/** Drop expired offers and top the board back up to BOARD_SIZE regular offers. */
function fillBoard(game: StudioGame, t: number): StudioGame {
  let g: StudioGame = {
    ...game,
    studio: { ...game.studio, board: game.studio.board.filter((o) => o.expires_at > t) },
  };
  while (g.studio.board.filter((o) => !o.rush).length < BOARD_SIZE) {
    // Top up whichever size is missing, so there's always something quick to grab.
    const have = new Set(g.studio.board.map((o) => o.scale));
    const scale = (["quick", "normal", "big"] as Scale[]).find((x) => !have.has(x)) ?? "normal";
    const [next, offer] = makeOffer(g, t, false, scale);
    g = { ...next, studio: { ...next.studio, board: [...next.studio.board, offer] } };
  }
  return g;
}

function log(s: Studio, d: Delivery): Studio {
  return { ...s, deliveries: [...s.deliveries, d].slice(-5) };
}

// ---- time -------------------------------------------------------------------------------

export function newStudio(now: number): Studio {
  return {
    rep: 0,
    seq: 0,
    board: [],
    jobs: [],
    focus: null,
    retainers: [],
    event: null,
    next_event_at: now + FIRST_EVENT_MS,
    pizza_until: 0,
    deliveries: [],
    delivered: 0,
  };
}

export function newStudioGame(id: string, now: number): StudioGame {
  return fillBoard({ ...eco.newGame(id, now), studio: newStudio(now) }, now);
}

/** Job slots: by stage, plus one once a Scrum Team is on the roster. */
export function slotsOf(g: eco.GameModel): number {
  const base = SLOTS_BY_STAGE[Math.min(g.stage, SLOTS_BY_STAGE.length) - 1] ?? 1;
  return base + ((g.tiers["scrum-team"]?.quantity ?? 0) > 0 ? 1 : 0);
}

interface Speeds {
  rates: eco.Rates;
  mult: number;
  quiet: boolean;
  /** Team LoC/s (all jobs together). */
  lps: number;
  wages: number;
  income: number;
  /** Bugs per team line. */
  bugs: number;
}

function speeds(g: StudioGame, t: number): Speeds {
  const r = eco.rates(g);
  const st = g.studio;
  const coffee = st.event?.kind === "coffee" ? COFFEE_MULT : 1;
  const mult = (t < st.pizza_until ? PIZZA_MULT : 1) * coffee;
  const income = st.retainers.filter((x) => x.until > t).reduce((a, x) => a + x.per_s, 0);
  const quiet = g.cash <= 0 && r.wages > income;
  let out = 0;
  let bugOut = 0;
  for (const tr of r.tiers) {
    const paid = (g.tiers[tr.tier_id]?.wage ?? 0) > 0;
    const o = tr.out * (quiet && paid ? eco.QUIET_QUITTING_FACTOR : 1);
    out += o;
    bugOut += o * (BUG_RATE[tr.tier_id] ?? 0.03);
  }
  return {
    rates: r,
    mult,
    quiet,
    lps: (quiet ? r.lps_quiet : r.lps_full) * mult,
    wages: r.wages,
    income,
    bugs: out > 0 ? bugOut / out : 0,
  };
}

/** Net cash per second right now (0 while broke: what comes in goes straight to wages). */
function netCash(s: Speeds): number {
  return s.quiet ? 0 : s.income - s.wages;
}

/** The next moment after `t` where something happens by itself, or Infinity. */
function nextMoment(g: StudioGame, t: number, s: Speeds = speeds(g, t)): number {
  let next = Infinity;
  const at = (x: number) => {
    if (x > t && x < next) next = x;
  };
  const st = g.studio;
  at(st.next_event_at);
  if (st.event) at(st.event.expires_at);
  at(st.pizza_until);
  for (const o of st.board) at(o.expires_at);
  for (const x of st.retainers) at(x.until);
  const each = st.jobs.length > 0 ? s.lps / st.jobs.length : 0;
  for (const job of st.jobs) {
    at(job.due_at);
    if (each > 0) at(t + ((job.size - job.progress) / each) * 1000);
  }
  const net = netCash(s);
  if (net < 0 && g.cash > 0) at(t + (g.cash / -net) * 1000);
  return next;
}

/** 1 within tolerance, down to 0.4 at three times the tolerance. */
export function qualityOf(job: Pick<Job, "bugs" | "tolerance" | "size">): number {
  const allowed = job.tolerance * job.size;
  if (job.bugs <= allowed) return 1;
  return Math.max(0.4, 1 - (0.3 * (job.bugs - allowed)) / Math.max(allowed, 1e-9));
}

/** Ship every job that's done. */
function deliver(g: StudioGame, t: number): StudioGame {
  for (const job of g.studio.jobs) {
    if (job.progress < job.size * (1 - 1e-9)) continue;
    const late = t > job.due_at;
    const early = !late && job.due_at - t >= (job.deadline * 1000) / 2;
    const quality = qualityOf(job);
    const paid = job.payout * quality * (late ? LATE_PAY : early ? 1 + EARLY_TIP : 1);
    const repChange = late ? -LATE_REP : quality < BUGGY_QUALITY ? -1 : job.rep + (early ? 1 : 0);
    // A happy client may sign a retainer.
    const happy = !late && quality >= 0.9 && !job.rush;
    const roll = rng(`${g.id}:retainer:${job.id}`)();
    let retainers = g.studio.retainers.filter((x) => x.until > t);
    const signed = happy && roll < RETAINER_CHANCE;
    if (signed) {
      const per_s = (job.payout * RETAINER_SHARE) / (RETAINER_MS / 1000);
      retainers = [...retainers, { id: job.id, client: job.client, per_s, until: t + RETAINER_MS }]
        .sort((a, b) => b.per_s - a.per_s)
        .slice(0, MAX_RETAINERS);
    }
    const jobs = g.studio.jobs.filter((j) => j.id !== job.id);
    const studio = log(
      {
        ...g.studio,
        jobs,
        focus: g.studio.focus === job.id ? null : g.studio.focus,
        retainers,
        rep: Math.max(0, g.studio.rep + repChange),
        delivered: g.studio.delivered + 1,
      },
      {
        id: job.id,
        client: job.client,
        title: job.title,
        paid,
        rep: repChange,
        outcome: late ? "late" : early ? "early" : "on_time",
        at: t,
        quality,
        retainer: signed,
      },
    );
    g = { ...g, cash: g.cash + paid, total_cash_earned: g.total_cash_earned + paid, studio };
  }
  return g;
}

/** A player who did something in the last minute is there to deal with a bad event. */
export const PRESENT_MS = 60_000;

/** Which event comes next: the first is always pizza; bad ones need a player who's there
    and something to spoil. */
function pickEvent(g: StudioGame, roll: number, t: number): EventKind {
  const first = g.studio.seq <= BOARD_SIZE + 2;
  if (first) return "pizza";
  const hasRush = g.studio.board.some((o) => o.rush);
  const here = t - (g.studio.last_seen ?? -Infinity) < PRESENT_MS;
  const working = here && eco.rates(g).lps_full > 0;
  if (roll < 0.4) return "pizza";
  if (roll < 0.62) return hasRush ? "pizza" : "rush";
  if (roll < 0.8) return working ? "coffee" : "pizza";
  return here && g.studio.jobs.length > 0 ? "outage" : "pizza";
}

/** An event that ran out: coffee gets fixed by someone else; an outage you ignored hurts. */
function expire(g: StudioGame, ev: StudioEvent): StudioGame {
  let st: Studio = { ...g.studio, event: null };
  if (ev.kind === "outage" && (ev.crawling?.length ?? 0) > 0) {
    const left = ev.crawling!.length;
    st = {
      ...st,
      rep: Math.max(0, st.rep - OUTAGE_REP),
      jobs: st.jobs.map((j) => ({ ...j, bugs: j.bugs + j.size * 0.01 * left })),
    };
  }
  return { ...g, studio: st };
}

/** Everything that happens at `t`: deliveries, events coming and going, the board. */
function happen(game: StudioGame, t: number): StudioGame {
  let g = deliver(game, t);
  const ev = g.studio.event;
  if (ev && t >= ev.expires_at) g = expire(g, ev);
  g = {
    ...g,
    studio: { ...g.studio, retainers: g.studio.retainers.filter((x) => x.until > t) },
  };
  if (t >= g.studio.next_event_at) {
    const [next, id, r] = nextId(g);
    const kind = pickEvent(next, r(), t);
    const gap = EVENT_GAP_MS[0] + r() * (EVENT_GAP_MS[1] - EVENT_GAP_MS[0]);
    const life = kind === "coffee" ? COFFEE_MS : kind === "outage" ? OUTAGE_MS : EVENT_VISIBLE_MS;
    const event: StudioEvent = { id, kind, expires_at: t + life, spot: r() };
    if (kind === "coffee") event.taps = COFFEE_TAPS;
    if (kind === "outage") event.crawling = Array.from({ length: OUTAGE_BUGS }, (_, i) => i);
    g = { ...next, studio: { ...next.studio, event, next_event_at: t + gap } };
  }
  return autoTake(fillBoard(g, t), t);
}

/** Seconds the team (without clicks) needs for `offer` next to the jobs already running. */
export function teamNeeds(g: StudioGame, offer: Pick<Offer, "size">, t: number): number {
  return planFit(g, offer, t).need;
}

/**
 * Taking `offer` now: how long the team alone needs for it while splitting its time, and
 * whether the split would make a job that's already running miss its deadline.
 */
export function planFit(
  g: StudioGame,
  offer: Pick<Offer, "size">,
  t: number,
  extraLps = 0,
): { need: number; hurts: string | null } {
  const each = (speeds(g, t).lps + extraLps) / (g.studio.jobs.length + 1);
  const need = each > 0 ? offer.size / each : Infinity;
  const late = g.studio.jobs.find(
    (j) => j.due_at > t && (each <= 0 || ((j.size - j.progress) / each) * 1000 > j.due_at - t),
  );
  return { need, hurts: late ? late.title : null };
}

/** Autopilot: fill free slots with the best-paying jobs the team can finish in time. */
function autoTake(g: StudioGame, t: number): StudioGame {
  for (let k = 0; k < SLOTS_BY_STAGE.length + 1; k++) {
    const st = g.studio;
    if (!st.autopilot || st.delivered < AUTOPILOT_AFTER || st.jobs.length >= slotsOf(g)) return g;
    const stars = starsOf(st.rep);
    let best: Offer | null = null;
    let bestRate = 0;
    for (const o of st.board) {
      if (o.min_stars > stars) continue;
      const { need, hurts } = planFit(g, o, t);
      if (need > o.deadline * 0.8 || hurts) continue;
      const rate = o.payout / need;
      if (rate > bestRate) {
        best = o;
        bestRate = rate;
      }
    }
    if (!best) return g;
    g = acceptOffer(g, best.id, 1, t);
  }
  return g;
}

export function setAutopilot(g: StudioGame, on: boolean, now: number): StudioGame {
  if (on && g.studio.delivered < AUTOPILOT_AFTER)
    throw new eco.GameRuleError(
      "autopilot_locked",
      `Ship ${AUTOPILOT_AFTER - g.studio.delivered} more jobs first.`,
    );
  return autoTake({ ...g, studio: { ...g.studio, autopilot: on } }, now);
}

function focusedJob(st: Studio): Job | null {
  return st.jobs.find((j) => j.id === st.focus) ?? st.jobs[0] ?? null;
}

/**
 * Write code: `team` lines split evenly over the running jobs, `clicks` lines into the
 * focused job. Everything also goes into the bank (for upgrades). Bugs come along at
 * `teamBugs` per team line and CLICK_BUGS per click line.
 */
function write(g: StudioGame, team: number, clicks: number, teamBugs: number): StudioGame {
  const st = g.studio;
  const n = st.jobs.length;
  const focus = focusedJob(st);
  const jobs = st.jobs.map((job) => {
    let p = job.progress;
    let bugs = job.bugs;
    const add = (loc: number, rate: number) => {
      const real = Math.min(loc, job.size - p);
      if (real <= 0) return;
      p += real;
      bugs += real * rate;
    };
    if (n > 0) add(team / n, teamBugs);
    if (focus && job.id === focus.id) add(clicks, CLICK_BUGS);
    return p === job.progress ? job : { ...job, progress: p, bugs };
  });
  return {
    ...g,
    loc: g.loc + team + clicks,
    total_loc_earned: g.total_loc_earned + team + clicks,
    studio: { ...st, jobs },
  };
}

/** Bring the studio up to `now`: exact, one constant-rate stretch at a time. */
export function settleStudio(game: StudioGame, now: number): StudioGame {
  const start = game.last_settled_at;
  const end = Math.min(Math.max(now, start), start + eco.OFFLINE_CAP_SECONDS * 1000);
  let g = happen(game, start);
  let t = start;
  for (let guard = 0; t < end && guard < 50_000; guard++) {
    const s = speeds(g, t);
    const next = Math.min(nextMoment(g, t, s), end);
    const dt = (next - t) / 1000;
    g = write(g, s.lps * dt, 0, s.bugs);
    const net = netCash(s);
    let cash = g.cash + net * dt;
    if (cash < 1e-9) cash = 0; // the moment payroll runs out lands exactly on zero
    const earned = s.quiet ? 0 : s.income * dt;
    g = { ...g, cash, total_cash_earned: g.total_cash_earned + earned };
    t = next;
    g = happen(g, t);
  }
  // Away longer than the cap: the work stopped at `end`, but the board and the events
  // live in real time, so catch them up to now (expired offers go, the board refills, an
  // overdue event comes). Otherwise the player comes back to offers that are already gone.
  if (now > end) g = happen(g, now);
  return { ...g, last_settled_at: Math.max(now, start) };
}

// ---- actions (call after settleStudio) ------------------------------------------------------

/** Clicks: LoC into the focused job (and the bank), at today's multiplier. No cash. */
/** The player did something at `now`. */
export function seen(g: StudioGame, now: number): StudioGame {
  return { ...g, studio: { ...g.studio, last_seen: now } };
}

export function writeCodeStudio(g: StudioGame, clicks: number, now: number): StudioGame {
  const n = Math.min(Math.max(Math.floor(clicks), 0), eco.MAX_CLICKS_PER_REQUEST);
  if (n > 0) g = seen(g, now);
  const s = speeds(g, now);
  return happen(write(g, 0, n * s.rates.loc_per_click * s.mult, 0), now);
}

/** Take an offer, at `pitch` × its payout (1 = list price, no pitch). */
export function acceptOffer(g: StudioGame, offerId: string, pitch: number, now: number) {
  const st = g.studio;
  if (st.jobs.length >= slotsOf(g))
    throw new eco.GameRuleError("slot_busy", "Every slot is busy. Finish or drop a job first.");
  const offer = st.board.find((o) => o.id === offerId);
  if (!offer) throw new eco.GameRuleError("offer_gone", "That offer is gone.", 404);
  if (starsOf(st.rep) < offer.min_stars)
    throw new eco.GameRuleError("not_enough_stars", "That client wants a better reputation.");
  const m = Math.min(Math.max(pitch, 1), PITCH_MAX);
  if (m > offer.patience + 1e-9)
    throw new eco.GameRuleError("client_walked", "The client walked away.");
  const job: Job = {
    id: offer.id,
    client: offer.client,
    title: offer.title,
    size: offer.size,
    progress: 0,
    payout: Math.round(offer.payout * m),
    rep: offer.rep,
    deadline: offer.deadline,
    due_at: now + offer.deadline * 1000,
    rush: offer.rush,
    bugs: 0,
    tolerance: offer.tolerance ?? TOLERANCE,
    reviewed: false,
  };
  const board = st.board.filter((o) => o.id !== offerId);
  return fillBoard({ ...g, studio: { ...st, jobs: [...st.jobs, job], board } }, now);
}

/** The pitch went too high: the client leaves and the offer is gone. */
export function walkAway(g: StudioGame, offerId: string, now: number): StudioGame {
  const offer = g.studio.board.find((o) => o.id === offerId);
  if (!offer) throw new eco.GameRuleError("offer_gone", "That offer is gone.", 404);
  const studio = log(
    { ...g.studio, board: g.studio.board.filter((o) => o.id !== offerId) },
    {
      id: offer.id,
      client: offer.client,
      title: offer.title,
      paid: 0,
      rep: 0,
      outcome: "walked",
      at: now,
    },
  );
  return fillBoard({ ...g, studio }, now);
}

function findJob(g: StudioGame, jobId?: string): Job {
  const job = jobId ? g.studio.jobs.find((j) => j.id === jobId) : focusedJob(g.studio);
  if (!job) throw new eco.GameRuleError("no_job", "There's no such job.", 404);
  return job;
}

export function dropJob(g: StudioGame, now: number, jobId?: string): StudioGame {
  const job = findJob(g, jobId);
  const studio = log(
    {
      ...g.studio,
      jobs: g.studio.jobs.filter((j) => j.id !== job.id),
      focus: g.studio.focus === job.id ? null : g.studio.focus,
      rep: Math.max(0, g.studio.rep - DROP_REP),
    },
    {
      id: job.id,
      client: job.client,
      title: job.title,
      paid: 0,
      rep: -DROP_REP,
      outcome: "dropped",
      at: now,
    },
  );
  return autoTake({ ...g, studio }, now);
}

/** Send your clicks to this job. */
export function focusJob(g: StudioGame, jobId: string): StudioGame {
  const job = findJob(g, jobId);
  return { ...g, studio: { ...g.studio, focus: job.id } };
}

/**
 * The code review minigame's result: each bug spotted removes REVIEW_FIX of the job's
 * bugs, each wrong pick adds some. Once per job.
 */
export function reviewJob(g: StudioGame, jobId: string, spotted: number, missed: number) {
  const job = findJob(g, jobId);
  if (job.reviewed) throw new eco.GameRuleError("already_reviewed", "Already reviewed.");
  const hit = Math.min(Math.max(Math.floor(spotted), 0), 3);
  const miss = Math.min(Math.max(Math.floor(missed), 0), 3 - hit);
  const bugs = job.bugs * Math.pow(1 - REVIEW_FIX, hit) + miss * REVIEW_MISS * job.size;
  const jobs = g.studio.jobs.map((j) => (j.id === job.id ? { ...j, bugs, reviewed: true } : j));
  return { ...g, studio: { ...g.studio, jobs } };
}

/**
 * Click an event in the room. Pizza and rush: once. Coffee: each tap fixes a bit, the
 * last one fixes the machine. Outage: `part` is the bug squashed; the last one brings
 * prod back, with a small reward.
 */
export function claimEvent(
  game: StudioGame,
  eventId: string,
  now: number,
  part?: number,
): StudioGame {
  const ev = game.studio.event;
  if (!ev || ev.id !== eventId || now >= ev.expires_at)
    throw new eco.GameRuleError("event_gone", "Too slow, it's gone.", 404);
  const done: StudioGame = { ...game, studio: { ...game.studio, event: null } };
  switch (ev.kind) {
    case "pizza": {
      const from = Math.max(now, done.studio.pizza_until);
      return {
        ...done,
        studio: { ...done.studio, pizza_until: Math.min(from + PIZZA_MS, now + 3 * PIZZA_MS) },
      };
    }
    case "rush": {
      const [next, offer] = makeOffer(done, now, true);
      return { ...next, studio: { ...next.studio, board: [offer, ...next.studio.board] } };
    }
    case "coffee": {
      const taps = (ev.taps ?? COFFEE_TAPS) - 1;
      if (taps <= 0) return done;
      return { ...game, studio: { ...game.studio, event: { ...ev, taps } } };
    }
    case "outage": {
      const crawling = (ev.crawling ?? []).filter((i) => i !== part);
      if (crawling.length === (ev.crawling ?? []).length)
        throw new eco.GameRuleError("missed", "Missed it.");
      if (crawling.length > 0)
        return { ...game, studio: { ...game.studio, event: { ...ev, crawling } } };
      return { ...done, studio: { ...done.studio, rep: done.studio.rep + 1 } };
    }
  }
}

// ---- what the UI gets -----------------------------------------------------------------------

export function toStudioState(g: StudioGame): GameState {
  const now = g.last_settled_at;
  const base = eco.toGameState(g);
  const s = speeds(g, now);
  const st = g.studio;
  const stars = starsOf(st.rep);
  const next = nextMoment(g, now, s);
  const staff = base.staff.map((row) => {
    const wage = g.tiers[row.tier_id]?.wage ?? 0;
    const tr = s.rates.tiers.find((x) => x.tier_id === row.tier_id);
    const factor = (s.quiet && wage > 0 ? eco.QUIET_QUITTING_FACTOR : 1) * s.mult;
    return { ...row, loc_per_second: (tr?.out ?? 0) * factor };
  });
  const focus = focusedJob(st);
  const jobs: JobView[] = st.jobs.map((j) => ({
    ...j,
    due_in: (j.due_at - now) / 1000,
    quality: qualityOf(j),
    focused: j.id === focus?.id,
  }));
  const net = netCash(s);
  return {
    ...base,
    staff,
    loc_per_click: s.rates.loc_per_click * s.mult,
    loc_per_second: s.lps,
    cash_per_second: net === 0 ? 0 : net,
    quiet_quitting: s.quiet,
    payroll_runs_out_in: net < 0 && g.cash > 0 ? g.cash / -net : null,
    studio: {
      rep: st.rep,
      stars,
      next_star_rep: stars < STAR_REP.length ? STAR_REP[stars] : null,
      board: st.board.map((o) => {
        const fit = planFit(g, o, now);
        return {
          ...o,
          expires_in: (o.expires_at - now) / 1000,
          locked: stars < o.min_stars,
          team_need: Number.isFinite(fit.need) ? fit.need : null,
          hurts: fit.hurts,
        };
      }),
      jobs,
      job: jobs.find((j) => j.focused) ?? null,
      slots: slotsOf(g),
      retainers: st.retainers.map((x) => ({ ...x, ends_in: (x.until - now) / 1000 })),
      income: s.income,
      event: st.event
        ? {
            id: st.event.id,
            kind: st.event.kind,
            expires_in: (st.event.expires_at - now) / 1000,
            spot: st.event.spot,
            taps: st.event.taps,
            crawling: st.event.crawling,
          }
        : null,
      pizza_in: st.pizza_until > now ? (st.pizza_until - now) / 1000 : null,
      mult: s.mult,
      bug_rate: s.bugs,
      deliveries: st.deliveries,
      delivered: st.delivered,
      autopilot: Boolean(st.autopilot),
      autopilot_in: Math.max(0, AUTOPILOT_AFTER - st.delivered),
      next_change_in: Number.isFinite(next) ? (next - now) / 1000 : null,
    },
  };
}

/** Older saves: a fresh studio before contracts, one job → a list of jobs, no bugs yet. */
export function asStudioGame(g: eco.GameModel, now: number): StudioGame {
  const s = (g as Partial<StudioGame>).studio as
    | (Partial<Studio> & { job?: Partial<Job> | null })
    | undefined;
  const ok =
    s &&
    typeof s.rep === "number" &&
    typeof s.seq === "number" &&
    Array.isArray(s.board) &&
    Array.isArray(s.deliveries) &&
    typeof s.next_event_at === "number" &&
    typeof s.pizza_until === "number";
  if (!ok) return fillBoard({ ...g, studio: newStudio(now) }, now);
  const old = (s.jobs ?? (s.job ? [s.job] : [])) as Partial<Job>[];
  const jobs: Job[] = old.map((j) => ({
    ...(j as Job),
    bugs: j.bugs ?? 0,
    tolerance: j.tolerance ?? TOLERANCE,
    reviewed: j.reviewed ?? false,
  }));
  const { job: _old, ...rest } = s;
  void _old;
  return {
    ...g,
    studio: {
      ...(rest as Studio),
      jobs,
      retainers: s.retainers ?? [],
      focus: s.focus ?? null,
    },
  };
}
