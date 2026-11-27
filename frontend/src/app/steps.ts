// The tutorial as a checklist: one "next step" at a time, worked out from the save, so it
// waits for the player to actually do each thing and survives a reload. App highlights
// what it points at (data-tour on .game, styles/tycoon.css).

import type { Content, Save } from "../game/model";
import { systemLevel, type Derived } from "../game/rules";
import { isComplete, openBugs } from "../game/tycoon";

export type StepFocus =
  | "jobs"
  | "write"
  | "bug"
  | "ship"
  | "roster"
  | "apps"
  | "upgrades"
  | "market";

export interface Step {
  text: string;
  focus: StepFocus;
}

export function nextStep(c: Content, save: Save, d: Derived): Step | null {
  const st = save.stats;
  const first = save.projects[0];
  if (st.contracts_done === 0) {
    if (!first) return { text: "Take the bakery job in Contracts.", focus: "jobs" };
    if (openBugs(save, first) > 0)
      return { text: "A bug crawled in! Press Fix bug and answer the question.", focus: "bug" };
    if (!isComplete(first))
      return { text: "Write the code: click the desk or press Space.", focus: "write" };
    return { text: "Done and clean. Deliver it to get paid.", focus: "ship" };
  }
  if (d.headcount === 0)
    return { text: "Hire an Intern in Team. Staff code even while you fix bugs.", focus: "roster" };
  // From here on, each part of the game gets one step when its level opens it.
  const appsAt = c.balance.apps.small.level;
  if (st.apps_shipped === 0) {
    if (d.level < appsAt)
      return save.projects.length === 0
        ? { text: `Take another contract. Studio level ${appsAt} opens New App.`, focus: "jobs" }
        : null;
    if (!save.projects.some((p) => p.kind === "app"))
      return {
        text: "New App is open: design your first app. It earns for months.",
        focus: "apps",
      };
    return null;
  }
  if (save.upgrades.length === 0)
    return {
      text: "Buy an office upgrade in Upgrades: a better keyboard writes more per click.",
      focus: "upgrades",
    };
  if (d.level >= systemLevel(c, "rnd") && save.unlocked.length === 0)
    return {
      text: "R&D is open in Upgrades: unlock a new genre, topic or platform.",
      focus: "upgrades",
    };
  if (d.level >= systemLevel(c, "market") && save.researched.length < 2)
    return {
      text: "The Market is open: see what's trending, then research a genre in R&D.",
      focus: "market",
    };
  const devops = c.upgrades.filter((u) => u.category === "devops").map((u) => u.id);
  if (d.level >= systemLevel(c, "devops") && !save.upgrades.some((id) => devops.includes(id)))
    return {
      text: "DevOps is open in Upgrades: Version Control cuts the bugs on every project.",
      focus: "upgrades",
    };
  return null;
}
