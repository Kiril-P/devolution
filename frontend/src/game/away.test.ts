import { describe, expect, it } from "vitest";
import { awayText, formatAwayTime, shouldShowAway } from "./away";
import type { AwaySummary } from "./types";

// The spec §6 example: the §6 game left alone for 26 h.
const SPEC: AwaySummary = {
  elapsed_seconds: 93600,
  seconds: 28800,
  capped: true,
  loc: 93226.7,
  cash_billed: 46613.3,
  wages_paid: 47893.3,
  cash_change: -1280,
  quiet_quitting_started: true,
  payroll_ran_out_after: 853.3,
};

const SHORT: AwaySummary = {
  elapsed_seconds: 300,
  seconds: 300,
  capped: false,
  loc: 3300,
  cash_billed: 1650,
  wages_paid: 2100,
  cash_change: -450,
  quiet_quitting_started: false,
  payroll_ran_out_after: null,
};

describe("formatAwayTime", () => {
  it.each([
    [0, "0 s"],
    [59.9, "59 s"],
    [60, "1 min"],
    [3600, "1 h"],
    [7500, "2 h 5 min"],
    [86400, "1 d"],
    [93600, "1 d 2 h"],
  ])("%s s → %s", (s, text) => expect(formatAwayTime(s)).toBe(text));
});

const NOTHING: AwaySummary = {
  ...SHORT,
  loc: 0,
  cash_billed: 0,
  wages_paid: 0,
  cash_change: 0,
};

describe("shouldShowAway", () => {
  it("shows a break of at least a minute with progress", () => {
    expect(shouldShowAway(SHORT)).toBe(true);
    expect(shouldShowAway({ ...NOTHING, wages_paid: 35, cash_change: -35 })).toBe(true);
  });

  it("skips breaks under a minute, even with progress (a reload)", () => {
    expect(shouldShowAway({ ...SHORT, elapsed_seconds: 2, seconds: 2, loc: 22 })).toBe(false);
    expect(shouldShowAway({ ...SHORT, seconds: 59.9 })).toBe(false);
    expect(shouldShowAway({ ...SHORT, seconds: 60 })).toBe(true);
  });

  it("skips a settle that changed nothing", () => {
    expect(shouldShowAway(NOTHING)).toBe(false);
  });
});

describe("awayText", () => {
  it("shows the spec example", () => {
    expect(awayText(SPEC)).toEqual({
      title: "Your team worked 8 h",
      rows: [
        ["Code written", "93.2K LoC"],
        ["Cash billed", "$46,613"],
        ["Wages paid", "$47,893"],
      ],
      notes: [
        "You were gone 1 d 2 h, but your team stops after 8 hours on their own.",
        "Payroll bounced while you were away after 14 min. Your team is quietly quitting.",
      ],
    });
  });

  it("has no notes when payroll held and the cap wasn't reached", () => {
    const t = awayText(SHORT);
    expect(t.title).toBe("Your team worked 5 min");
    expect(t.notes).toEqual([]);
  });
});
