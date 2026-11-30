import { describe, expect, it } from "vitest";
import { freshParts, lockedTabs } from "../app/unlocks";
import { nextStep } from "../app/steps";
import { flashFor, levelUpLine } from "../app/flashes";
import { DEFAULT_CONTENT as C } from "./content";
import { levelRoadmap, unlocksAt } from "./levels";
import type { Content, Save } from "./model";
import { levelTitle, xpFor } from "./rules";
import * as T from "./tycoon";

const atLevel = (level: number): Save => ({ ...T.newGame("g1", 42, C), xp: xpFor(C, level) });
const step = (s: Save) => nextStep(C, s, T.derive(C, s));

describe("level roadmap", () => {
  it("lists every level with its title, XP and what it opens", () => {
    const steps = levelRoadmap(C);
    // Up to the highest level a role, upgrade or office needs (the Singularity).
    expect(steps).toHaveLength(19);
    expect(steps.map((s) => s.title).slice(0, 3)).toEqual(["Freelancer", "Side Project", "Studio"]);
    expect(steps[1].xp).toBe(xpFor(C, 2));
    expect(steps[0].unlocks).toEqual([]);
    expect(unlocksAt(C, 2)[0]).toBe("Opens Apps");
    expect(unlocksAt(C, 2).join(" ")).toMatch(/The Garage/);
    expect(unlocksAt(C, 3).join(" ")).toMatch(/R&D in Upgrades.*Medium apps.*Senior Dev/);
    expect(unlocksAt(C, 3).join(" ")).toMatch(/Medium contracts/);
    expect(unlocksAt(C, 4).join(" ")).toMatch(/Market/);
    expect(unlocksAt(C, 4).join(" ")).not.toMatch(/Medium apps/);
    // No dates: the level is the only gate.
    expect(unlocksAt(C, 5).join(" ")).toMatch(/iOS,/);
    expect(unlocksAt(C, 5).join(" ")).not.toMatch(/\d{4}\)/);
    expect(unlocksAt(C, 16).join(" ")).toMatch(/Orbital/);
    expect(unlocksAt(C, 8).join(" ")).toMatch(/3% cheaper/);
    expect(unlocksAt(C, 12).join(" ")).toMatch(/AI Autocomplete/);
  });

  it("every definition above level 1 shows up on exactly one level", () => {
    const all = levelRoadmap(C, C.balance.max_level)
      .flatMap((s) => s.unlocks)
      .join(" | ");
    for (const r of C.roles.filter((x) => x.level > 1)) expect(all).toContain(r.name);
    for (const d of [...C.genres, ...C.platforms].filter((x) => !x.start))
      expect(all).toContain(d.name);
  });

  it("names levels past the list after the last title", () => {
    expect(levelTitle(C, 15)).toBe("Antitrust Case");
    const bare: Content = { ...C, balance: { ...C.balance, level_titles: [] } };
    expect(levelTitle(bare, 3)).toBe("Level 3");
  });
});

describe("windows open with the level", () => {
  it("locks New App, Apps and the Market until their level", () => {
    expect(lockedTabs(C, atLevel(1))).toEqual({ apps: 2, portfolio: 2, market: 4 });
    expect(lockedTabs(C, atLevel(2))).toEqual({ market: 4 });
    expect(lockedTabs(C, atLevel(4))).toEqual({});
  });

  it("marks a part NEW until it is used", () => {
    expect(freshParts(C, atLevel(1))).toEqual({ tabs: [], categories: [] });
    expect(freshParts(C, atLevel(2)).tabs).toEqual(["apps"]);
    const rnd = freshParts(C, atLevel(3));
    expect(rnd.categories).toEqual(["rnd"]);
    expect(rnd.tabs).toContain("upgrades");
    const used = { ...atLevel(3), unlocked: ["topic:travel"] };
    expect(freshParts(C, used).categories).toEqual([]);
  });
});

describe("onboarding steps", () => {
  // Past the scripted first contract and the first hire.
  const going = (level: number, over: Partial<Save> = {}): Save => {
    const s = atLevel(level);
    return { ...s, staff: { intern: 1 }, stats: { ...s.stats, contracts_done: 1 }, ...over };
  };
  const shipped = (level: number, over: Partial<Save> = {}) => {
    const s = going(level, over);
    return { ...s, stats: { ...s.stats, apps_shipped: 1 } };
  };

  it("points at each part once its level opens it", () => {
    expect(step(going(1))?.text).toMatch(/level 2 opens New App/);
    expect(step(going(2))?.focus).toBe("apps");
    expect(step(shipped(2))?.text).toMatch(/office upgrade/);
    const keyboard = { upgrades: ["mech-keyboard"] };
    expect(step(shipped(2, keyboard))).toBeNull();
    expect(step(shipped(3, keyboard))?.text).toMatch(/R&D is open/);
    const rnd = { ...keyboard, unlocked: ["topic:travel"] };
    expect(step(shipped(4, { ...rnd, researched: ["spreadsheet"] }))?.focus).toBe("market");
    const market = { ...rnd, researched: ["spreadsheet", "accounting"] };
    expect(step(shipped(5, market))?.text).toMatch(/DevOps/);
    expect(
      step(shipped(5, { ...market, upgrades: ["mech-keyboard", "version-control"] })),
    ).toBeNull();
  });
});

describe("level-up card", () => {
  it("says what the new level opens", () => {
    expect(levelUpLine(C, 3)).toMatch(/^Level 3 · Studio: Opens R&D in Upgrades/);
    const f = flashFor(C, atLevel(2), { ...atLevel(3) });
    expect(f?.title).toBe("Studio level 3 · Studio");
    expect(f?.lines.join(" ")).toMatch(/Medium contracts/);
  });
});
