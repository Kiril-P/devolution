// The tutorial as a checklist: one "next step" at a time, worked out from the save, so it
// waits for the player to actually do each thing and survives a reload. Borja reads each
// step out in the coach box (app/coach.ts), with a few lines of his own the first time it
// comes up. App highlights what it points at (data-tour on .game, styles/tycoon.css).
//
// The opening is done by hand: the founder takes, writes, debugs and delivers
// HIRE_AFTER_CONTRACTS contracts alone, buying a keyboard on the way. Only then does Team
// open, and the rest of the game follows one part at a time as the studio level opens it.

import type { Content, Save } from "../game/model";
import { HIRE_AFTER_CONTRACTS, systemLevel, type Derived } from "../game/rules";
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
  /** Stable per step: Borja's lines for it are said once per game. */
  id: string;
  /** What to do now. */
  text: string;
  focus: StepFocus;
  /** What Borja says before the step, the first time it comes up. */
  say?: string[];
}

const STRIKE_ADVICE = "strike-recovery";

/** A strike that has survived a payday needs a visible way out for a stuck player. The
 * news list keeps only the last 40 headlines (newest first). If the strike's own headline
 * has dropped out, the strike began before the oldest headline still kept, so that day is
 * a safe lower bound on its age. With no headlines at all its age is unknown: no advice. */
function strikeAdvice(c: Content, save: Save): Step | null {
  if (!save.strike) return null;
  const started = save.news.find((n) => n.tone === "bad" && n.text.startsWith("Payroll bounced."));
  const since = started ? started.day : Math.min(...save.news.map((n) => n.day));
  if (!Number.isFinite(since) || save.day - since <= c.balance.days_per_month) return null;
  return {
    id: STRIKE_ADVICE,
    text: "The strike has lasted a payday. Let one person go in Team to cut payroll.",
    focus: "roster",
    say: [
      "The team has stopped because payroll bounced, and waiting will not fix the books.",
      "Let one person go in Team, then keep delivering work until the strike is over.",
    ],
  };
}

const KEYBOARD = "mech-keyboard";

/** The steps of the hand-coded opening, while nobody works for the studio yet. */
function opening(c: Content, save: Save): Step {
  const done = save.stats.contracts_done;
  const job = save.projects.find((p) => p.kind === "contract");
  if (job) {
    if (openBugs(save, job) > 0)
      return {
        id: "bug",
        text: "A bug crawled in! Press Fix bug and answer the question.",
        focus: "bug",
        say: [
          "Ha. A bug. They breed in unfinished code.",
          "Answer right and it's squashed. Wrong, and you sit out a few seconds.",
        ],
      };
    if (!isComplete(job))
      return done === 0
        ? {
            id: "write",
            text: "Write the code: press Space or click your desk.",
            focus: "write",
            say: ["Now write it. Every press of Space is a few lines. Watch the bar fill."],
          }
        : {
            id: "write-more",
            text: "Write it yourself: Space or click the desk.",
            focus: "write",
          };
    return {
      id: "ship",
      text: "Done. Press Deliver to get paid.",
      focus: "ship",
      say: ["Finished? Deliver it. Clients pay on delivery, less for every bug left in."],
    };
  }
  if (done >= 1 && save.upgrades.length === 0) {
    const kb = c.upgrades.find((u) => u.id === KEYBOARD);
    return {
      id: "keyboard",
      text: `Buy the ${kb?.name ?? "Mechanical Keyboard"} in Upgrades: more code per press.`,
      focus: "upgrades",
      say: [
        "Paid! Don't spend it all on energy drinks.",
        "A real developer invests in tools. Upgrades is open.",
      ],
    };
  }
  if (done === 0)
    return {
      id: "first-job",
      text: "Take the bakery job in Contracts.",
      focus: "jobs",
      say: [
        "Welcome to the Sprint Review. A basement? How... cozy.",
        "Before anyone works for you, you code with your own two hands. Like I did.",
        "Clients pay for finished code. Start with the easy one.",
      ],
    };
  return {
    id: `by-hand-${done}`,
    text: `Take another contract and write it yourself (${done}/${HIRE_AFTER_CONTRACTS} done).`,
    focus: "jobs",
    say:
      done === HIRE_AFTER_CONTRACTS - 1
        ? ["One more by hand and I'll let you hire someone. Cheap labour is a privilege."]
        : ["Nobody works for a student with one job done. Do a couple more."],
  };
}

export function nextStep(c: Content, save: Save, d: Derived): Step | null {
  const st = save.stats;
  const strike = strikeAdvice(c, save);
  if (strike) return strike;
  if (d.headcount === 0 && st.contracts_done < HIRE_AFTER_CONTRACTS) return opening(c, save);
  if (d.headcount === 0)
    return {
      id: "hire",
      text: "Hire an Intern in Team. Staff write code even while you fix bugs.",
      focus: "roster",
      say: [
        `${HIRE_AFTER_CONTRACTS} jobs by hand. Your wrists have filed a complaint.`,
        "Fine. Team is open. Interns are cheap, sloppy and paid on the 1st of every month.",
      ],
    };
  // From here on, each part of the game gets one step when its level opens it.
  const appsAt = c.balance.apps.small.level;
  if (st.apps_shipped === 0) {
    if (d.level < appsAt)
      return save.projects.length === 0
        ? {
            id: "to-apps",
            text: `Take another contract. Studio level ${appsAt} opens New App.`,
            focus: "jobs",
            say: [
              "An intern! Mostly comments, but they type while you think. Keep the jobs coming.",
            ],
          }
        : null;
    if (!save.projects.some((p) => p.kind === "app"))
      return {
        id: "apps",
        text: "New App is open: design your first app. It earns for months.",
        focus: "apps",
        say: [
          `Studio level ${appsAt}. Contracts pay once. Your own apps keep paying.`,
          "Pick a genre and a topic that fit. I'll grade the reviews.",
        ],
      };
    return null;
  }
  if (save.upgrades.length === 0)
    return {
      id: "upgrade",
      text: "Buy an office upgrade in Upgrades: a better keyboard writes more per click.",
      focus: "upgrades",
    };
  if (d.level >= systemLevel(c, "rnd") && save.unlocked.length === 0)
    return {
      id: "rnd",
      text: "R&D is open in Upgrades: unlock a new genre, topic or platform.",
      focus: "upgrades",
      say: ["R&D is open. Spend money to learn things. Novel concept, I know."],
    };
  if (d.level >= systemLevel(c, "market") && save.researched.length < 2)
    return {
      id: "market",
      text: "The Market is open: see what's trending, then research a genre in R&D.",
      focus: "market",
      say: ["The Market is open. Build what people want, not what you find interesting."],
    };
  const devops = c.upgrades.filter((u) => u.category === "devops").map((u) => u.id);
  if (d.level >= systemLevel(c, "devops") && !save.upgrades.some((id) => devops.includes(id)))
    return {
      id: "devops",
      text: "DevOps is open in Upgrades: Version Control cuts the bugs on every project.",
      focus: "upgrades",
      say: ["DevOps. Version control. I've been asking for your commit history since day one."],
    };
  return null;
}
