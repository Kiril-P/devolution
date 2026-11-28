// Which windows a studio has opened yet (docs/game-design-v3.md §6.8): the taskbar shows
// the open ones, the next one to open greyed out with its level, and hides the rest, so
// a new player meets the game one part at a time. Worked out from the save, so it never
// needs remembering.

import type { Content, Save, UpgradeCategory } from "../game/model";
import {
  CATEGORY_SYSTEM,
  HIRE_AFTER_CONTRACTS,
  headcount,
  levelOf,
  systemLevel,
} from "../game/rules";
import type { Tab } from "./shell";

/** The level each window opens at; the rest are open from the start. */
export function tabLevels(c: Content): Partial<Record<Tab, number>> {
  const apps = c.balance.apps.small.level;
  return { apps, portfolio: apps, market: systemLevel(c, "market") };
}

/** Windows still locked, with their level: the taskbar greys the next ones, hides the rest. */
export function lockedTabs(c: Content, save: Save): Partial<Record<Tab, number>> {
  const level = levelOf(c, save.xp);
  const out: Partial<Record<Tab, number>> = {};
  for (const [tab, need] of Object.entries(tabLevels(c)) as [Tab, number][])
    if (level < need) out[tab] = need;
  return out;
}

/** The level an upgrade category opens at (office upgrades: from the start). */
export function categoryLevel(c: Content, cat: UpgradeCategory): number {
  const system = CATEGORY_SYSTEM[cat];
  return system ? systemLevel(c, system) : 1;
}

/**
 * Parts that are open but not used yet: they carry a NEW mark until the player does the
 * first thing there. Upgrade categories count for the Upgrades window.
 */
export function freshParts(c: Content, save: Save): { tabs: Tab[]; categories: UpgradeCategory[] } {
  const level = levelOf(c, save.xp);
  const owns = (cat: UpgradeCategory) =>
    save.upgrades.some((id) => c.upgrades.find((u) => u.id === id)?.category === cat);
  const categories = (["rnd", "devops", "training"] as UpgradeCategory[]).filter(
    (cat) =>
      level >= categoryLevel(c, cat) && !owns(cat) && (cat !== "rnd" || save.unlocked.length === 0),
  );
  const tabs: Tab[] = [];
  const startedApp = save.stats.apps_shipped > 0 || save.projects.some((p) => p.kind === "app");
  if (level >= c.balance.apps.small.level && !startedApp) tabs.push("apps");
  if (categories.length) tabs.push("upgrades");
  return { tabs, categories };
}

/**
 * What the hand-coded opening (app/steps.ts) keeps off the screen, so a new player sees
 * the room, Contracts and the Write key, and each part arrives when Borja introduces it:
 * Upgrades after the first delivery, Team once hiring opens, everything else (even the
 * greyed "opens at level N" tabs and the Move office button) after the first hire. A
 * studio that has shipped an app is past it, staff or not.
 */
export function openingCalm(save: Save): {
  opening: boolean;
  hidden: Tab[];
  hideMove: boolean;
  oneRole: boolean;
} {
  const opening = headcount(save) === 0 && save.stats.apps_shipped === 0;
  if (!opening) return { opening, hidden: [], hideMove: false, oneRole: false };
  const hidden: Tab[] = ["apps", "portfolio", "market"];
  if (save.stats.contracts_done < HIRE_AFTER_CONTRACTS) hidden.push("roster");
  if (save.stats.contracts_done === 0 && save.upgrades.length === 0) hidden.push("upgrades");
  return { opening, hidden, hideMove: save.office === 1, oneRole: true };
}
