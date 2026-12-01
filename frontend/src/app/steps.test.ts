import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT as C } from "../game/content";
import type { Save } from "../game/model";
import { HIRE_AFTER_CONTRACTS, xpFor } from "../game/rules";
import * as T from "../game/tycoon";
import { nextStep } from "./steps";
import { openingCalm } from "./unlocks";

const fresh = () => T.advance(C, T.newGame("g1", 42, C), 2);
const step = (s: Save) => nextStep(C, s, T.derive(C, s));
const done = (s: Save, n: number): Save => ({ ...s, stats: { ...s.stats, contracts_done: n } });

/** Take the first offer and write all of it. */
function written(s: Save): Save {
  s = T.acceptOffer(C, s, s.offers[0].id);
  const p = s.projects[s.projects.length - 1];
  return T.writeCode(C, s, Math.ceil(p.loc / T.derive(C, s).locPerClick));
}

describe("the hand-coded opening", () => {
  it("walks the first contract: take it, write it, fix its bug, deliver it", () => {
    let s = fresh();
    expect(step(s)).toMatchObject({ id: "first-job", focus: "jobs" });
    s = T.acceptOffer(C, s, s.offers[0].id);
    expect(step(s)).toMatchObject({ id: "write", focus: "write" });
    s = T.writeCode(C, s, 200);
    expect(step(s)).toMatchObject({ id: "bug", focus: "bug" });
    s = T.answerBug(C, s, s.projects[0].id, true);
    expect(step(s)).toMatchObject({ id: "ship", focus: "ship" });
    s = T.ship(C, s, s.projects[0].id);
    expect(s.stats.contracts_done).toBe(1);
    expect(step(s)).toMatchObject({ id: "keyboard", focus: "upgrades" });
  });

  it("asks for more contracts by hand before Team opens, then for an Intern", () => {
    let s = { ...done(fresh(), 1), upgrades: ["mech-keyboard"] };
    expect(step(s)).toMatchObject({ id: "by-hand-1", focus: "jobs" });
    expect(step(s)!.text).toMatch(`1/${HIRE_AFTER_CONTRACTS}`);
    // While a job is open, the step is about that job, without a fresh speech.
    expect(step(written(s))).toMatchObject({ focus: expect.stringMatching(/bug|ship/) });
    s = done(s, HIRE_AFTER_CONTRACTS - 1);
    expect(step(s)!.say?.[0]).toMatch(/One more/);
    s = done(s, HIRE_AFTER_CONTRACTS);
    expect(step(s)).toMatchObject({ id: "hire", focus: "roster" });
    s = { ...s, cash: 1e4 };
    s = T.hire(C, s, "intern");
    expect(step(s)).toMatchObject({ id: "to-apps", focus: "jobs" });
  });

  it("says something new at most once per step id, and every line is short", () => {
    const ids = new Set<string>();
    let s = fresh();
    for (const n of [0, 1, 2, 3]) {
      const st = step({ ...done(s, n), upgrades: n > 1 ? ["mech-keyboard"] : [] })!;
      ids.add(st.id);
      for (const line of [...(st.say ?? []), st.text]) expect(line.length).toBeLessThan(100);
    }
    expect(ids.size).toBe(4);
    s = { ...done(s, 3), staff: { intern: 1 }, xp: xpFor(C, C.balance.apps.small.level) };
    expect(step(s)).toMatchObject({ id: "apps", focus: "apps" });
  });
});

describe("strike recovery", () => {
  it("asks the player to reduce payroll after a strike lasts a payday", () => {
    const started = {
      day: 10,
      tone: "bad" as const,
      text: "Payroll bounced. The team is on strike.",
    };
    const s = {
      ...done(fresh(), HIRE_AFTER_CONTRACTS),
      staff: { intern: 3 },
      strike: true,
      day: 10 + C.balance.days_per_month + 0.1,
      news: [started],
    };
    expect(step(s)).toMatchObject({ id: "strike-recovery", focus: "roster" });
    expect(step(s)!.text).toMatch(/Let one person go/);
  });

  it("still gives the advice when an old strike's headline has scrolled out of the news", () => {
    // 40 newer headlines, the oldest from day 300: the strike began before that.
    const news = Array.from({ length: 40 }, (_, i) => ({
      day: 399 - i * 2.5,
      tone: "info" as const,
      text: "A rival shipped an app.",
    }));
    const s = {
      ...done(fresh(), HIRE_AFTER_CONTRACTS),
      staff: { intern: 3 },
      strike: true,
      day: 400,
      news,
    };
    expect(step(s)?.id).toBe("strike-recovery");
  });

  it("waits when a recent strike's headline is missing", () => {
    // The oldest headline left is 5 days old, so the strike may be only days old.
    const s = {
      ...done(fresh(), HIRE_AFTER_CONTRACTS),
      staff: { intern: 3 },
      strike: true,
      day: 400,
      news: [
        { day: 399, tone: "info" as const, text: "A rival shipped an app." },
        { day: 395, tone: "info" as const, text: "A rival shipped an app." },
      ],
    };
    expect(step(s)?.id).not.toBe("strike-recovery");
  });

  it("waits when there are no headlines to date the strike", () => {
    const s = {
      ...done(fresh(), HIRE_AFTER_CONTRACTS),
      staff: { intern: 3 },
      strike: true,
      day: 400,
      news: [],
    };
    expect(step(s)?.id).not.toBe("strike-recovery");
  });

  it("does not give the recovery advice before the extra payday", () => {
    const s = {
      ...done(fresh(), HIRE_AFTER_CONTRACTS),
      staff: { intern: 3 },
      strike: true,
      day: C.balance.days_per_month,
      news: [{ day: 0, tone: "bad" as const, text: "Payroll bounced. The team is on strike." }],
    };
    expect(step(s)?.id).not.toBe("strike-recovery");
  });
});

describe("openingCalm", () => {
  it("opens the screen one part at a time", () => {
    const s = fresh();
    expect(openingCalm(s)).toEqual({
      opening: true,
      hidden: ["apps", "portfolio", "market", "roster", "upgrades"],
      hideMove: true,
      oneRole: true,
    });
    expect(openingCalm(done(s, 1)).hidden).toEqual(["apps", "portfolio", "market", "roster"]);
    expect(openingCalm(done(s, HIRE_AFTER_CONTRACTS)).hidden).toEqual([
      "apps",
      "portfolio",
      "market",
    ]);
    // The first hire ends it; so does an old save that has shipped an app.
    expect(openingCalm({ ...s, staff: { intern: 1 } })).toMatchObject({
      opening: false,
      hidden: [],
    });
    const shipped = { ...s, stats: { ...s.stats, apps_shipped: 1 } };
    expect(openingCalm(shipped).opening).toBe(false);
  });
});
