import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG } from "./defaults";
import * as eco from "./economy";
import * as st from "./studio";

const T0 = 1_000_000;
const tier = (id: string) => DEFAULT_CATALOG.tiers.find((t) => t.id === id)!;

/** A studio with `n` of `tierId` hired and `cash` in the bank. */
function withStaff(tierId: string, n: number, cash = 0, stage = 3): st.StudioGame {
  let g = st.newStudioGame("g", T0);
  g = { ...g, stage, cash: 1e12 };
  for (let i = 0; i < n; i++) g = eco.hire(g, tier(tierId)) as st.StudioGame;
  return { ...g, cash };
}

const firstOffer = (g: st.StudioGame) => g.studio.board.find((o) => !o.rush)!;

describe("studio: the board", () => {
  it("starts with three offers, the first a gentle one", () => {
    const g = st.newStudioGame("g", T0);
    expect(g.studio.board).toHaveLength(st.BOARD_SIZE);
    expect(g.studio.board[0]).toMatchObject({ title: "Fix my WordPress", size: 40, payout: 25 });
  });

  it("gives an old save that's further along a real job, not the tutorial", () => {
    const old = { ...eco.newGame("old", T0), stage: 3 };
    expect(st.asStudioGame(old, T0).studio.board[0].title).not.toBe("Fix my WordPress");
  });

  it("rolls the same offers for the same game", () => {
    const a = st.newStudioGame("same", T0).studio.board;
    const b = st.newStudioGame("same", T0).studio.board;
    const c = st.newStudioGame("other", T0).studio.board;
    expect(a).toEqual(b);
    expect(a.slice(1)).not.toEqual(c.slice(1));
  });

  it("replaces expired offers with new ones", () => {
    const g = st.newStudioGame("g", T0);
    const later = st.settleStudio(g, T0 + 11 * 60_000);
    expect(later.studio.board.filter((o) => !o.rush)).toHaveLength(st.BOARD_SIZE);
    expect(later.studio.board.map((o) => o.id)).not.toContain(g.studio.board[0].id);
    expect(later.studio.board.every((o) => o.expires_at > T0 + 11 * 60_000)).toBe(true);
  });

  it("sizes offers to what the studio can write", () => {
    const small = withStaff("intern", 1);
    const big = withStaff("junior-dev", 20);
    const [, a] = st.makeOffer(small, T0);
    const [, b] = st.makeOffer(big, T0);
    expect(b.size).toBeGreaterThan(a.size * 5);
  });
});

describe("studio: jobs", () => {
  it("pays nothing for clicks, and pays when the job ships", () => {
    let g = st.newStudioGame("g", T0);
    g = st.writeCodeStudio(g, 10, T0);
    expect(g.cash).toBe(0);
    expect(g.loc).toBe(10);
    g = st.acceptOffer(g, firstOffer(g).id, 1, T0);
    expect(g.studio.jobs[0]?.title).toBe("Fix my WordPress");
    g = st.writeCodeStudio(g, 39, T0 + 5_000);
    expect(g.cash).toBe(0);
    g = st.writeCodeStudio(g, 1, T0 + 6_000);
    // Shipped in the first half of the deadline: the 25% tip, and an extra star point.
    expect(g.cash).toBeCloseTo(25 * (1 + st.EARLY_TIP), 9);
    expect(g.studio.jobs).toHaveLength(0);
    expect(g.studio.rep).toBe(2);
    expect(g.studio.deliveries.at(-1)?.outcome).toBe("early");
    // The code still counts for upgrades.
    expect(g.loc).toBe(50);
  });

  it("ships a job the staff write, exactly when it's done", () => {
    let g = withStaff("junior-dev", 2, 100); // 20 LoC/s, $7/s wages
    const offer = firstOffer(g);
    g = st.acceptOffer(g, offer.id, 1, T0);
    const doneAt = T0 + (offer.size / 20) * 1000;
    const before = st.settleStudio(g, doneAt - 10);
    expect(before.studio.jobs).toHaveLength(1);
    const after = st.settleStudio(g, doneAt + 10);
    expect(after.studio.jobs).toHaveLength(0);
    expect(after.studio.delivered).toBe(1);
  });

  it("gives the same result settled in one go or in many small steps", () => {
    const g0 = st.acceptOffer(withStaff("junior-dev", 3, 50), "j2", 1, T0);
    const end = T0 + 30 * 60_000;
    const once = st.settleStudio(g0, end);
    let steps = g0;
    for (let t = T0; t <= end; t += 7_000) steps = st.settleStudio(steps, t);
    steps = st.settleStudio(steps, end);
    expect(steps.cash).toBeCloseTo(once.cash, 6);
    expect(steps.loc).toBeCloseTo(once.loc, 6);
    expect(steps.studio.rep).toBe(once.studio.rep);
    expect(steps.studio.seq).toBe(once.studio.seq);
  });

  it("catches the board and events up to now after more than 8 h away", () => {
    const g0 = st.acceptOffer(withStaff("junior-dev", 3, 50), "j2", 1, T0);
    const now = T0 + 20 * 3600_000;
    const g = st.settleStudio(g0, now);
    expect(g.last_settled_at).toBe(now);
    expect(g.studio.board.filter((o) => !o.rush)).toHaveLength(st.BOARD_SIZE);
    for (const o of g.studio.board) expect(o.expires_at).toBeGreaterThan(now);
    expect(g.studio.next_event_at).toBeGreaterThan(now);
    expect(g.studio.event?.expires_at).toBeGreaterThan(now);
    // An offer the player sees (and has the stars for) can be taken in the next request.
    const open = g.studio.board.find((o) => o.min_stars <= st.starsOf(g.studio.rep))!;
    const again = st.settleStudio(g, now + 1000);
    expect(() => st.acceptOffer(again, open.id, 1, now + 1000)).not.toThrow();
  });

  it("pays half and costs reputation when late", () => {
    let g = st.newStudioGame("g", T0);
    g = { ...g, studio: { ...g.studio, rep: 5 } };
    g = st.acceptOffer(g, firstOffer(g).id, 1, T0);
    g = st.settleStudio(g, T0 + 61_000); // the 60 s deadline passed
    g = st.writeCodeStudio(g, 40, T0 + 62_000);
    expect(g.cash).toBe(25 * st.LATE_PAY);
    expect(g.studio.rep).toBe(5 - st.LATE_REP);
    expect(g.studio.deliveries.at(-1)?.outcome).toBe("late");
  });

  it("refuses a second job while the slot is busy, and drops for a star point", () => {
    let g = st.newStudioGame("g", T0);
    g = { ...g, studio: { ...g.studio, rep: 3 } };
    g = st.acceptOffer(g, firstOffer(g).id, 1, T0);
    const other = g.studio.board.find((o) => o.min_stars <= 1)!;
    expect(() => st.acceptOffer(g, other.id, 1, T0)).toThrow(/Finish or drop/);
    g = st.dropJob(g, T0 + 1000);
    expect(g.studio.jobs).toHaveLength(0);
    expect(g.studio.rep).toBe(3 - st.DROP_REP);
  });

  it("keeps clients that want more stars locked", () => {
    let g = st.newStudioGame("g", T0);
    const locked: st.Offer = { ...firstOffer(g), id: "x", min_stars: 2 };
    g = { ...g, studio: { ...g.studio, board: [locked, ...g.studio.board] } };
    expect(() => st.acceptOffer(g, "x", 1, T0)).toThrow(/reputation/);
    g = { ...g, studio: { ...g.studio, rep: st.STAR_REP[1] } };
    expect(st.acceptOffer(g, "x", 1, T0).studio.jobs[0]?.id).toBe("x");
  });

  it("counts stars from reputation", () => {
    expect(st.starsOf(0)).toBe(0);
    expect(st.starsOf(st.STAR_REP[0])).toBe(1);
    expect(st.starsOf(st.STAR_REP[4] - 1)).toBe(4);
    expect(st.starsOf(1e6)).toBe(5);
  });
});

describe("studio: the pitch", () => {
  it("pays the pitched price up to the client's patience", () => {
    const g = st.newStudioGame("g", T0);
    const o = firstOffer(g); // patience 1.3
    expect(st.acceptOffer(g, o.id, 1.25, T0).studio.jobs[0]?.payout).toBe(Math.round(25 * 1.25));
    expect(() => st.acceptOffer(g, o.id, 1.31, T0)).toThrow(/walked/);
  });

  it("loses the offer when the client walks", () => {
    const g = st.newStudioGame("g", T0);
    const o = firstOffer(g);
    const after = st.walkAway(g, o.id, T0);
    expect(after.studio.board.map((x) => x.id)).not.toContain(o.id);
    expect(after.studio.board).toHaveLength(st.BOARD_SIZE);
    expect(after.studio.deliveries.at(-1)?.outcome).toBe("walked");
  });
});

describe("studio: wages", () => {
  it("drains cash to zero, then the team quietly quits", () => {
    const g = withStaff("junior-dev", 2, 70); // $7/s: 10 s of payroll
    const later = st.settleStudio(g, T0 + 20_000);
    expect(later.cash).toBe(0);
    const s = st.toStudioState(later);
    expect(s.quiet_quitting).toBe(true);
    expect(s.loc_per_second).toBeCloseTo(20 * eco.QUIET_QUITTING_FACTOR);
    expect(s.cash_per_second).toBe(0);
  });

  it("shows wages as the only cash rate", () => {
    const s = st.toStudioState(withStaff("junior-dev", 2, 1000));
    expect(s.cash_per_second).toBeCloseTo(-7);
    expect(s.payroll_runs_out_in).toBeCloseTo(1000 / 7);
  });
});

describe("studio: events", () => {
  it("spawns the first event after a short while, and it leaves again", () => {
    const g = st.newStudioGame("g", T0);
    const at = st.settleStudio(g, T0 + st.FIRST_EVENT_MS + 1);
    expect(at.studio.event).not.toBeNull();
    const gone = st.settleStudio(at, T0 + st.FIRST_EVENT_MS + st.EVENT_VISIBLE_MS + 1);
    expect(gone.studio.event).toBeNull();
    expect(gone.studio.next_event_at).toBeGreaterThan(
      T0 + st.FIRST_EVENT_MS + st.EVENT_GAP_MS[0] - 1,
    );
  });

  it("Pizza Friday: more code for a minute", () => {
    let g = withStaff("junior-dev", 1, 1e6);
    g = {
      ...g,
      studio: { ...g.studio, event: { id: "e", kind: "pizza", expires_at: T0 + 5000, spot: 0.5 } },
    };
    expect(() => st.claimEvent(g, "e", T0 + 6000)).toThrow(/gone/);
    g = st.claimEvent(g, "e", T0);
    const M = st.PIZZA_MULT;
    expect(st.toStudioState(st.settleStudio(g, T0 + 1000)).loc_per_second).toBe(10 * M);
    const clicks = st.writeCodeStudio(g, 1, T0 + 1000);
    expect(clicks.loc - g.loc).toBe(M);
    const over = st.settleStudio(g, T0 + st.PIZZA_MS + 1000);
    expect(st.toStudioState(over).loc_per_second).toBe(10);
    // The pizza minute at 10·M LoC/s, plus 1 s at 10.
    expect(over.loc - g.loc).toBeCloseTo((st.PIZZA_MS / 1000) * 10 * M + 10, 6);
  });

  it("Rush job: a well-paid offer on the board for 30 s", () => {
    let g = withStaff("junior-dev", 2);
    g = {
      ...g,
      studio: { ...g.studio, event: { id: "e", kind: "rush", expires_at: T0 + 5000, spot: 0.5 } },
    };
    g = st.claimEvent(g, "e", T0);
    const rush = g.studio.board.find((o) => o.rush)!;
    expect(rush.expires_at).toBe(T0 + 30_000);
    expect(st.settleStudio(g, T0 + 31_000).studio.board.some((o) => o.rush)).toBe(false);
  });
});

describe("studio: autopilot", () => {
  it("unlocks after enough deliveries", () => {
    const g = withStaff("junior-dev", 3, 1e6);
    expect(() => st.setAutopilot(g, true, T0)).toThrow(/more jobs/);
  });

  it("takes the best job the team can finish, at list price, whenever the slot frees", () => {
    let g = withStaff("junior-dev", 5, 1e6);
    g = { ...g, studio: { ...g.studio, delivered: st.AUTOPILOT_AFTER } };
    g = st.setAutopilot(g, true, T0);
    const job = g.studio.jobs[0];
    expect(job).not.toBeNull();
    expect(st.teamNeeds(g, job, T0)).toBeLessThanOrEqual(job.deadline * 0.8);
    const offer = withStaff("junior-dev", 5, 1e6).studio.board.find((o) => o.id === job.id);
    if (offer) expect(job.payout).toBe(offer.payout);
    // An hour away: the team keeps shipping on its own.
    const later = st.settleStudio(g, T0 + 3600_000);
    expect(later.studio.delivered).toBeGreaterThan(st.AUTOPILOT_AFTER + 10);
    expect(later.total_cash_earned).toBeGreaterThan(g.total_cash_earned);
  });
});

describe("studio: saves", () => {
  it("gives a save from before contracts a fresh studio, keeping the rest", () => {
    const old = { ...eco.newGame("old", T0), cash: 42, loc: 7 };
    const g = st.asStudioGame(old, T0);
    expect(g.cash).toBe(42);
    expect(g.studio.board).toHaveLength(st.BOARD_SIZE);
  });

  it("caps time away at the offline limit", () => {
    const g = withStaff("junior-dev", 1, 1e9);
    const later = st.settleStudio(g, T0 + 48 * 3600_000);
    expect(later.loc).toBeCloseTo(10 * eco.OFFLINE_CAP_SECONDS, 3);
  });
});

describe("nice", () => {
  it("rounds to two significant digits", () => {
    expect(st.nice(0.4)).toBe(1);
    expect(st.nice(87)).toBe(87);
    expect(st.nice(1234)).toBe(1200);
    expect(st.nice(56_789)).toBe(57_000);
  });
});

describe("studio: slots and focus", () => {
  it("adds slots with bigger offices and a Scrum Team", () => {
    const g = st.newStudioGame("g", T0);
    expect(st.slotsOf(g)).toBe(1);
    expect(st.slotsOf({ ...g, stage: 3 })).toBe(2);
    const scrum = withStaff("scrum-team", 1, 0, 3);
    expect(st.slotsOf(scrum)).toBe(3);
  });

  it("splits the team over the running jobs; clicks go to the focused one", () => {
    let g = withStaff("junior-dev", 2, 1e6); // 20 LoC/s, two slots at stage 3
    const [a, b] = g.studio.board.filter((o) => o.min_stars === 0);
    g = st.acceptOffer(g, a.id, 1, T0);
    g = st.acceptOffer(g, b.id, 1, T0);
    expect(() => st.acceptOffer(g, g.studio.board[0].id, 1, T0)).toThrow(/slot/);
    const later = st.settleStudio(g, T0 + 1000);
    const live = later.studio.jobs.filter((j) => j.progress < j.size);
    for (const j of live) expect(j.progress).toBeCloseTo(10, 6);
    const focused = st.writeCodeStudio(st.focusJob(later, b.id), 5, T0 + 1000);
    expect(focused.studio.jobs.find((j) => j.id === b.id)!.progress).toBeCloseTo(15, 6);
    expect(focused.studio.jobs.find((j) => j.id === a.id)!.progress).toBeCloseTo(10, 6);
  });

  it("warns when a new job would make a running one late", () => {
    let g = withStaff("junior-dev", 1, 1e6, 3);
    const big: st.Offer = { ...firstOffer(g), id: "big", size: 1000, deadline: 110 };
    g = { ...g, studio: { ...g.studio, board: [big, ...g.studio.board] } };
    g = st.acceptOffer(g, "big", 1, T0);
    const another = g.studio.board.find((o) => o.min_stars === 0)!;
    expect(st.planFit(g, another, T0).hurts).toBe(big.title);
  });
});

describe("studio: bugs and reviews", () => {
  it("interns write buggier code than seniors", () => {
    expect(st.BUG_RATE.intern).toBeGreaterThan(st.BUG_RATE["senior-10x"] * 5);
    const interns = st.toStudioState(withStaff("intern", 5, 1e6)).studio!;
    const seniors = st.toStudioState(withStaff("senior-10x", 1, 1e6)).studio!;
    expect(interns.bug_rate).toBeCloseTo(st.BUG_RATE.intern);
    expect(seniors.bug_rate).toBeCloseTo(st.BUG_RATE["senior-10x"]);
  });

  it("pays less for buggy code, and costs a star point when it's bad", () => {
    expect(st.qualityOf({ bugs: 10, tolerance: 0.025, size: 1000 })).toBe(1);
    expect(st.qualityOf({ bugs: 50, tolerance: 0.025, size: 1000 })).toBeCloseTo(0.7);
    expect(st.qualityOf({ bugs: 500, tolerance: 0.025, size: 1000 })).toBe(0.4);
    let g = withStaff("intern", 20, 1e6, 3);
    g = { ...g, studio: { ...g.studio, rep: 10 } };
    const o = firstOffer(g);
    g = st.acceptOffer(g, o.id, 1, T0);
    const job = g.studio.jobs[0];
    g = { ...g, studio: { ...g.studio, jobs: [{ ...job, bugs: job.size * 0.2 }] } };
    const done = st.settleStudio(g, T0 + 600_000);
    const d = done.studio.deliveries.find((x) => x.id === o.id)!;
    expect(d.quality).toBeLessThan(st.BUGGY_QUALITY);
    expect(d.rep).toBe(-1);
  });

  it("a review cleans up a job once", () => {
    let g = st.acceptOffer(st.newStudioGame("g", T0), "j1", 1, T0);
    g = { ...g, studio: { ...g.studio, jobs: [{ ...g.studio.jobs[0], bugs: 10 }] } };
    const r = st.reviewJob(g, "j1", 2, 1);
    expect(r.studio.jobs[0].bugs).toBeCloseTo(
      10 * (1 - st.REVIEW_FIX) ** 2 + st.REVIEW_MISS * 40,
      9,
    );
    expect(() => st.reviewJob(r, "j1", 3, 0)).toThrow(/Already/);
  });
});

describe("studio: retainers", () => {
  it("a happy client may keep paying for a while", () => {
    // Find a seed whose first job's client signs a retainer.
    for (let k = 0; k < 40; k++) {
      let g = st.newStudioGame(`r${k}`, T0);
      g = st.acceptOffer(g, firstOffer(g).id, 1, T0);
      g = st.writeCodeStudio(st.settleStudio(g, T0 + 1000), 40, T0 + 1000);
      const d = g.studio.deliveries.at(-1)!;
      if (!d.retainer) continue;
      const r = g.studio.retainers[0];
      expect(r.per_s).toBeCloseTo((25 * st.RETAINER_SHARE) / (st.RETAINER_MS / 1000));
      const later = st.settleStudio(g, T0 + 1000 + st.RETAINER_MS + 5000);
      expect(later.cash - g.cash).toBeCloseTo(25 * st.RETAINER_SHARE, 6);
      expect(later.studio.retainers).toHaveLength(0);
      return;
    }
    throw new Error("no seed signed a retainer");
  });
});

describe("studio: bad events", () => {
  const present = (g: st.StudioGame, t: number) => st.seen(g, t);

  it("coffee: half speed until it's fixed", () => {
    let g = withStaff("junior-dev", 1, 1e6);
    g = {
      ...g,
      studio: {
        ...g.studio,
        event: { id: "c", kind: "coffee", expires_at: T0 + st.COFFEE_MS, spot: 0, taps: 2 },
      },
    };
    expect(st.toStudioState(g).loc_per_second).toBe(10 * st.COFFEE_MULT);
    g = st.claimEvent(g, "c", T0);
    expect(g.studio.event?.taps).toBe(1);
    g = st.claimEvent(g, "c", T0);
    expect(g.studio.event).toBeNull();
    expect(st.toStudioState(g).loc_per_second).toBe(10);
  });

  it("outage: squash every bug for a star point; ignore it and pay", () => {
    let g = st.acceptOffer(withStaff("junior-dev", 1, 1e6), "j1", 1, T0);
    // A long job, so it's still running when the outage ends.
    const long = { ...g.studio.jobs[0], size: 1e6, due_at: T0 + 3600_000 };
    g = { ...g, studio: { ...g.studio, rep: 10, jobs: [long] } };
    const ev: st.StudioEvent = {
      id: "o",
      kind: "outage",
      expires_at: T0 + st.OUTAGE_MS,
      spot: 0.3,
      crawling: [0, 1],
    };
    const on = { ...g, studio: { ...g.studio, event: ev } };
    let fixed = st.claimEvent(on, "o", T0, 0);
    expect(() => st.claimEvent(fixed, "o", T0, 0)).toThrow(/Missed/);
    fixed = st.claimEvent(fixed, "o", T0, 1);
    expect(fixed.studio.rep).toBe(11);
    const ignored = st.settleStudio(on, T0 + st.OUTAGE_MS + 1);
    const calm = st.settleStudio(g, T0 + st.OUTAGE_MS + 1);
    expect(ignored.studio.rep).toBe(calm.studio.rep - st.OUTAGE_REP);
    expect(ignored.studio.jobs[0].bugs).toBeGreaterThan(on.studio.jobs[0].bugs);
  });

  it("only hits a player who's there", () => {
    const away = st.settleStudio(withStaff("junior-dev", 3, 1e9), T0 + 8 * 3600_000);
    const kinds = new Set<string>();
    let g = withStaff("junior-dev", 3, 1e9);
    for (let t = T0; t < T0 + 3 * 3600_000; t += 10_000) {
      g = st.settleStudio(g, t);
      if (g.studio.event) kinds.add(g.studio.event.kind);
    }
    expect(kinds.has("coffee")).toBe(false);
    expect(kinds.has("outage")).toBe(false);
    expect(away.loc).toBeGreaterThan(0);
    let here = withStaff("junior-dev", 3, 1e9);
    here = st.acceptOffer(here, here.studio.board[0].id, 1, T0);
    const seenKinds = new Set<string>();
    for (let t = T0; t < T0 + 3 * 3600_000; t += 10_000) {
      here = st.settleStudio(present(here, t), t);
      if (here.studio.event) seenKinds.add(here.studio.event.kind);
      if (here.studio.jobs.length === 0) {
        const o = here.studio.board.find((x) => x.min_stars <= st.starsOf(here.studio.rep));
        if (o) here = st.acceptOffer(here, o.id, 1, t);
      }
    }
    expect(seenKinds.has("coffee") || seenKinds.has("outage")).toBe(true);
  });
});

describe("studio: older saves", () => {
  it("turns a save with one job into the list of jobs", () => {
    const g = st.newStudioGame("old", T0);
    const job = { ...g.studio.board[0], progress: 5, due_at: T0 + 60_000 };
    const { jobs: _jobs, ...rest } = g.studio;
    void _jobs;
    const old = { ...g, studio: { ...rest, job } } as unknown as eco.GameModel;
    const back = st.asStudioGame(old, T0);
    expect(back.studio.jobs).toHaveLength(1);
    expect(back.studio.jobs[0]).toMatchObject({ progress: 5, bugs: 0, reviewed: false });
    expect(back.studio.retainers).toEqual([]);
  });
});
