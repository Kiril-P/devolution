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
export const PAY_PREMIUM = 0.85;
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
}

export type EventKind = "pizza" | "rush";

export interface StudioEvent {
  id: string;
  kind: EventKind;
  expires_at: number;
  /** 0..1: where in the room it appears. */
  spot: number;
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
}

export interface Studio {
  rep: number;
  /** Counter feeding the seeded rolls: every offer and event gets the next number. */
  seq: number;
  board: Offer[];
  job: Job | null;
  event: StudioEvent | null;
  next_event_at: number;
  pizza_until: number;
  /** The latest results, newest last (the UI shows each one once). */
  deliveries: Delivery[];
  delivered: number;
  /** The team takes the best job it can finish in time, at list price, when the slot frees. */
  autopilot?: boolean;
}

export interface StudioGame extends eco.GameModel {
  studio: Studio;
}

export interface OfferView extends Offer {
  expires_in: number; // s
  locked: boolean; // not enough stars
}

export interface JobView extends Job {
  due_in: number; // s, negative when late
}

export interface StudioView {
  rep: number;
  stars: number;
  /** Reputation the next star needs, or null at 5 stars. */
  next_star_rep: number | null;
  board: OfferView[];
  job: JobView | null;
  event: { id: string; kind: EventKind; expires_in: number; spot: number } | null;
  /** Seconds of Pizza Friday left, or null. */
  pizza_in: number | null;
  mult: number;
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
    job: null,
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

interface Speeds {
  rates: eco.Rates;
  mult: number;
  quiet: boolean;
  lps: number;
  wages: number;
}

function speeds(g: StudioGame, t: number): Speeds {
  const r = eco.rates(g);
  const mult = t < g.studio.pizza_until ? PIZZA_MULT : 1;
  const quiet = g.cash <= 0 && r.wages > 0;
  return {
    rates: r,
    mult,
    quiet,
    lps: (quiet ? r.lps_quiet : r.lps_full) * mult,
    wages: quiet ? 0 : r.wages,
  };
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
  if (st.job) {
    at(st.job.due_at);
    if (s.lps > 0) at(t + ((st.job.size - st.job.progress) / s.lps) * 1000);
  }
  if (s.wages > 0 && g.cash > 0) at(t + (g.cash / s.wages) * 1000);
  return next;
}

/** Ship the job if it's done. */
function deliver(g: StudioGame, t: number): StudioGame {
  const job = g.studio.job;
  if (!job || job.progress < job.size * (1 - 1e-9)) return g;
  const late = t > job.due_at;
  const early = !late && job.due_at - t >= (job.deadline * 1000) / 2;
  const paid = job.payout * (late ? LATE_PAY : early ? 1 + EARLY_TIP : 1);
  const repChange = late ? -LATE_REP : job.rep + (early ? 1 : 0);
  const studio = log(
    {
      ...g.studio,
      job: null,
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
    },
  );
  return { ...g, cash: g.cash + paid, total_cash_earned: g.total_cash_earned + paid, studio };
}

/** Everything that happens at `t`: deliveries, events coming and going, the board. */
function happen(game: StudioGame, t: number): StudioGame {
  let g = deliver(game, t);
  let st = g.studio;
  if (st.event && t >= st.event.expires_at) st = { ...st, event: null };
  g = { ...g, studio: st };
  if (t >= st.next_event_at) {
    const [next, id, r] = nextId(g);
    const hasRush = next.studio.board.some((o) => o.rush);
    // The first event is always pizza: it teaches clicking things in the room.
    const first = g.studio.seq <= BOARD_SIZE + 2;
    const kind: EventKind = first || r() < 0.65 || hasRush ? "pizza" : "rush";
    const gap = EVENT_GAP_MS[0] + r() * (EVENT_GAP_MS[1] - EVENT_GAP_MS[0]);
    g = {
      ...next,
      studio: {
        ...next.studio,
        event: { id, kind, expires_at: t + EVENT_VISIBLE_MS, spot: r() },
        next_event_at: t + gap,
      },
    };
  }
  return autoTake(fillBoard(g, t), t);
}

/** Seconds the team (without clicks) needs for `offer`, or Infinity. */
export function teamNeeds(g: StudioGame, offer: Pick<Offer, "size">, t: number): number {
  const lps = speeds(g, t).lps;
  return lps > 0 ? offer.size / lps : Infinity;
}

/** Autopilot: with the slot free, take the best-paying job the team can finish in time. */
function autoTake(g: StudioGame, t: number): StudioGame {
  const st = g.studio;
  if (!st.autopilot || st.job || st.delivered < AUTOPILOT_AFTER) return g;
  const stars = starsOf(st.rep);
  let best: Offer | null = null;
  let bestRate = 0;
  for (const o of st.board) {
    if (o.min_stars > stars) continue;
    const need = teamNeeds(g, o, t);
    if (need > o.deadline * 0.8) continue;
    const rate = o.payout / need;
    if (rate > bestRate) {
      best = o;
      bestRate = rate;
    }
  }
  return best ? acceptOffer(g, best.id, 1, t) : g;
}

export function setAutopilot(g: StudioGame, on: boolean, now: number): StudioGame {
  if (on && g.studio.delivered < AUTOPILOT_AFTER)
    throw new eco.GameRuleError(
      "autopilot_locked",
      `Ship ${AUTOPILOT_AFTER - g.studio.delivered} more jobs first.`,
    );
  return autoTake({ ...g, studio: { ...g.studio, autopilot: on } }, now);
}

/** Write `loc` lines: into the bank (for upgrades) and into the active job. */
function write(g: StudioGame, loc: number): StudioGame {
  const job = g.studio.job;
  return {
    ...g,
    loc: g.loc + loc,
    total_loc_earned: g.total_loc_earned + loc,
    studio: job
      ? { ...g.studio, job: { ...job, progress: Math.min(job.size, job.progress + loc) } }
      : g.studio,
  };
}

/** Bring the studio up to `now`: exact, one constant-rate stretch at a time. */
export function settleStudio(game: StudioGame, now: number): StudioGame {
  const start = game.last_settled_at;
  const end = Math.min(Math.max(now, start), start + eco.OFFLINE_CAP_SECONDS * 1000);
  let g = happen(game, start);
  let t = start;
  for (let guard = 0; t < end && guard < 20_000; guard++) {
    const s = speeds(g, t);
    const next = Math.min(nextMoment(g, t, s), end);
    const dt = (next - t) / 1000;
    g = write(g, s.lps * dt);
    let cash = g.cash - s.wages * dt;
    if (cash < 1e-9) cash = 0; // the moment payroll runs out lands exactly on zero
    g = { ...g, cash };
    t = next;
    g = happen(g, t);
  }
  return { ...g, last_settled_at: Math.max(now, start) };
}

// ---- actions (call after settleStudio) ------------------------------------------------------

/** Clicks: LoC only, at the Pizza Friday multiplier. No cash. */
export function writeCodeStudio(g: StudioGame, clicks: number, now: number): StudioGame {
  const n = Math.min(Math.max(Math.floor(clicks), 0), eco.MAX_CLICKS_PER_REQUEST);
  const s = speeds(g, now);
  return happen(write(g, n * s.rates.loc_per_click * s.mult), now);
}

/** Take an offer, at `pitch` × its payout (1 = list price, no pitch). */
export function acceptOffer(g: StudioGame, offerId: string, pitch: number, now: number) {
  const st = g.studio;
  if (st.job) throw new eco.GameRuleError("slot_busy", "Finish or drop the current job first.");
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
  };
  const board = st.board.filter((o) => o.id !== offerId);
  return fillBoard({ ...g, studio: { ...st, job, board } }, now);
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

export function dropJob(g: StudioGame, now: number): StudioGame {
  const job = g.studio.job;
  if (!job) throw new eco.GameRuleError("no_job", "There's no job to drop.");
  const studio = log(
    { ...g.studio, job: null, rep: Math.max(0, g.studio.rep - DROP_REP) },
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
  return { ...g, studio };
}

/** Click a pizza box or a ringing phone while it's there. */
export function claimEvent(game: StudioGame, eventId: string, now: number): StudioGame {
  const ev = game.studio.event;
  if (!ev || ev.id !== eventId || now >= ev.expires_at)
    throw new eco.GameRuleError("event_gone", "Too slow, it's gone.", 404);
  const g: StudioGame = { ...game, studio: { ...game.studio, event: null } };
  if (ev.kind === "pizza") {
    const from = Math.max(now, g.studio.pizza_until);
    return {
      ...g,
      studio: { ...g.studio, pizza_until: Math.min(from + PIZZA_MS, now + 3 * PIZZA_MS) },
    };
  }
  const [next, offer] = makeOffer(g, now, true);
  return { ...next, studio: { ...next.studio, board: [offer, ...next.studio.board] } };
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
  return {
    ...base,
    staff,
    loc_per_click: s.rates.loc_per_click * s.mult,
    loc_per_second: s.lps,
    cash_per_second: s.wages > 0 ? -s.wages : 0,
    quiet_quitting: s.quiet,
    payroll_runs_out_in: s.wages > 0 && g.cash > 0 ? g.cash / s.wages : null,
    studio: {
      rep: st.rep,
      stars,
      next_star_rep: stars < STAR_REP.length ? STAR_REP[stars] : null,
      board: st.board.map((o) => ({
        ...o,
        expires_in: (o.expires_at - now) / 1000,
        locked: stars < o.min_stars,
      })),
      job: st.job ? { ...st.job, due_in: (st.job.due_at - now) / 1000 } : null,
      event: st.event
        ? {
            id: st.event.id,
            kind: st.event.kind,
            expires_in: (st.event.expires_at - now) / 1000,
            spot: st.event.spot,
          }
        : null,
      pizza_in: st.pizza_until > now ? (st.pizza_until - now) / 1000 : null,
      mult: s.mult,
      deliveries: st.deliveries,
      delivered: st.delivered,
      autopilot: Boolean(st.autopilot),
      autopilot_in: Math.max(0, AUTOPILOT_AFTER - st.delivered),
      next_change_in: Number.isFinite(next) ? (next - now) / 1000 : null,
    },
  };
}

/** A save from before contracts (or a broken studio part) gets a fresh studio. */
export function asStudioGame(g: eco.GameModel, now: number): StudioGame {
  const s = (g as Partial<StudioGame>).studio;
  const ok =
    s &&
    typeof s.rep === "number" &&
    typeof s.seq === "number" &&
    Array.isArray(s.board) &&
    Array.isArray(s.deliveries) &&
    typeof s.next_event_at === "number" &&
    typeof s.pizza_until === "number";
  if (ok) return g as StudioGame;
  return fillBoard({ ...g, studio: newStudio(now) }, now);
}
