// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG } from "../game/defaults";
import { newGame, toGameState } from "../game/economy";
import type { GameState } from "../game/types";
import { detectMilestone, shortPower, useMilestones, type Totals } from "./milestones";

const t = (loc: number, cash: number, tiers: string[] = []): Totals => ({ loc, cash, tiers });

describe("detectMilestone", () => {
  it("is null when nothing crossed", () => {
    expect(detectMilestone(t(120, 50), t(180, 90), DEFAULT_CATALOG)).toBeNull();
  });

  it("notices lines of code crossing a power of ten", () => {
    expect(detectMilestone(t(9_990, 0), t(10_020, 0), DEFAULT_CATALOG)).toEqual({
      title: "Milestone",
      text: "10K lines of code written.",
    });
  });

  it("prefers cash over code when both cross", () => {
    expect(detectMilestone(t(99, 990), t(101, 1_001), DEFAULT_CATALOG)?.text).toBe(
      "$1K billed, all time.",
    );
  });

  it("names the biggest power crossed in one jump", () => {
    expect(detectMilestone(t(0, 50), t(0, 2e6), DEFAULT_CATALOG)?.text).toBe(
      "$1M billed, all time.",
    );
  });

  it("celebrates the first hire of a tier above anything else", () => {
    const m = detectMilestone(t(0, 0), t(1e4, 1e4, ["junior-dev"]), DEFAULT_CATALOG);
    expect(m).toEqual({ title: "New hire", text: "Your first Junior Developer." });
    expect(detectMilestone(t(0, 0), t(0, 0, ["mike"]), DEFAULT_CATALOG)?.text).toBe("Mike.");
  });
});

describe("shortPower", () => {
  it("abbreviates", () => {
    expect([100, 1e3, 1e6, 1e9, 1e12].map(shortPower)).toEqual(["100", "1K", "1M", "1B", "1T"]);
  });
});

describe("useMilestones", () => {
  const base = toGameState(newGame("t", 0));
  const withStaff = (ids: string[]): GameState => ({
    ...base,
    staff: ids.map((tier_id) => ({
      tier_id,
      name: tier_id,
      quantity: 1,
      supervised: true,
      loc_per_second: 1,
      wages_per_second: 0,
    })),
  });

  it("announces a tier once, even after laying it off and hiring again", () => {
    const { result, rerender } = renderHook(
      ({ s }: { s: GameState }) => useMilestones(s, DEFAULT_CATALOG),
      { initialProps: { s: withStaff([]) } },
    );
    rerender({ s: withStaff(["intern"]) });
    expect(result.current?.text).toBe("Your first Unpaid Intern.");
    const first = result.current?.id;
    rerender({ s: withStaff([]) });
    rerender({ s: withStaff(["intern"]) });
    expect(result.current?.id).toBe(first);
  });
});
