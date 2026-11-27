// The tutorial as a checklist: one "next step" at a time, worked out from the save, so it
// waits for the player to actually do each thing and survives a reload. App highlights
// what it points at (data-tour on .game, styles/tycoon.css).

import type { Content, Save } from "../game/model";
import type { Derived } from "../game/rules";
import { isComplete, openBugs } from "../game/tycoon";

export type StepFocus = "jobs" | "write" | "bug" | "ship" | "roster" | "apps" | "upgrades";

export interface Step {
  text: string;
  focus: StepFocus;
}

export function nextStep(_c: Content, save: Save, d: Derived): Step | null {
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
  if (st.apps_shipped === 0) {
    if (st.contracts_done < 3 && save.projects.length === 0)
      return { text: "Take another contract or two to build up cash.", focus: "jobs" };
    if (!save.projects.some((p) => p.kind === "app"))
      return { text: "Design your first app in New App. It earns for months.", focus: "apps" };
    return null;
  }
  if (save.upgrades.length === 0 && save.unlocked.length === 0)
    return {
      text: "Spend on Upgrades: R&D unlocks new genres, platforms and features.",
      focus: "upgrades",
    };
  return null;
}
