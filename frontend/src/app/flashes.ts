// A card for the big moments (design §9 feedback): an app launch with its review, a
// contract payout, a level-up with what it unlocks, an achievement. Worked out from how
// the save changed, so every way of getting there shows the same card.

import { useEffect, useRef, useState } from "react";
import { formatMoney } from "../format";
import type { Content, Save } from "../game/model";
import { unlocksAt } from "../game/levels";
import { levelOf, levelTitle } from "../game/rules";
import { xpForApp } from "../game/tycoon";

export interface Flash {
  id: number;
  tone: "good" | "great" | "bad" | "info";
  title: string;
  lines: string[];
}

const SHOW_MS = 4500;

/** The level-up line: "Level 3 · Studio: opens R&D in Upgrades, Medium contracts". */
export function levelUpLine(c: Content, level: number): string {
  const opens = unlocksAt(c, level).slice(0, 2).join("; ");
  return `Level ${level} · ${levelTitle(c, level)}${opens ? `: ${opens}` : ""}.`;
}

/** What changed between two saves that deserves a card, most important first. */
export function flashFor(c: Content, prev: Save, next: Save): Omit<Flash, "id"> | null {
  const newAch = next.achievements.filter((a) => !prev.achievements.includes(a));
  const lvPrev = levelOf(c, prev.xp);
  const lvNext = levelOf(c, next.xp);
  if (next.apps.length > prev.apps.length) {
    const a = next.apps[next.apps.length - 1];
    const lump = a.earned;
    return {
      tone: a.review >= 8 ? "great" : a.review >= 5 ? "good" : "bad",
      title: `${a.name} is out: ${a.review.toFixed(1)}/10`,
      lines: [
        a.review >= 8
          ? "Reviewers love it."
          : a.review >= 5
            ? "Solid reviews."
            : a.open_bugs > 0
              ? "Reviewers hit the bugs."
              : "Reviewers aren't convinced.",
        lump > 0 ? `Launch week: ${formatMoney(lump)}.` : "Income grows over the next weeks.",
        `+${xpForApp(c, a.spec.size, a.review)} XP`,
        ...(lvNext > lvPrev ? [levelUpLine(c, lvNext)] : []),
      ],
    };
  }
  if (next.stats.contracts_done > prev.stats.contracts_done) {
    const paid = next.news.find((n) => n.text.includes(" paid $"));
    return {
      tone: "good",
      title: "Delivered",
      lines: [
        paid?.text ?? "The client paid.",
        `+${Math.max(0, next.xp - prev.xp)} XP`,
        ...(lvNext > lvPrev ? [levelUpLine(c, lvNext)] : []),
      ],
    };
  }
  if (lvNext > lvPrev)
    return {
      tone: "great",
      title: `Studio level ${lvNext} · ${levelTitle(c, lvNext)}`,
      lines: unlocksAt(c, lvNext).slice(0, 3),
    };
  if (newAch.length) {
    const a = c.achievements.find((x) => x.id === newAch[0]);
    return {
      tone: "great",
      title: `Achievement: ${a?.name ?? newAch[0]}`,
      lines: [a?.description ?? ""],
    };
  }
  return null;
}

export function useFlashes(content: Content | null, save: Save | null): Flash | null {
  const prev = useRef<Save | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!content || !save) return;
    const before = prev.current;
    prev.current = save;
    if (!before || before.id !== save.id) return;
    const f = flashFor(content, before, save);
    if (!f) return;
    const id = Date.now();
    setFlash({ id, ...f });
    // Not cleared on the next save: the clock changes the save ten times a second.
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setFlash(null), SHOW_MS);
  }, [content, save]);
  return flash;
}
