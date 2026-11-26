import { useCallback, useMemo, useState } from "react";
import type { GameState } from "../game/types";

// The Professor: hands out an impossible assignment when a game starts, then drops by
// to taunt you at every new location and a few big milestones. What has been said is
// remembered per game in localStorage, so a reload never replays it.

/** One hexillion (short scale, 10^21). The assignment can't be finished, by design. */
export const GOAL_LOC = 1e21;

export const PROFESSOR_KEY = "devolution.professor.v1";

export interface Beat {
  id: string;
  title: string;
  lines: (s: GameState) => string[];
}

/** How far along the assignment is, e.g. "1.0e-15%". */
export function percentDone(loc: number) {
  if (loc <= 0) return "0%";
  const p = (loc / GOAL_LOC) * 100;
  return `${p >= 0.01 ? p.toFixed(2) : p.toPrecision(2)}%`;
}

const progress = (s: GameState) => `Detector progress: ${percentDone(s.total_loc_earned)}.`;

const INTRO: Beat = {
  id: "intro",
  title: "The Professor",
  lines: () => [
    "Ah, my new student. The basement? It builds character.",
    "Your assignment: a universal Halting Problem detector.",
    "Estimated size: one hexillion lines of code. That's 10^21.",
    "Yes, Turing proved it can't be done. It's due Friday anyway.",
  ],
};

const STAGES: Record<number, string[]> = {
  2: ["A garage. Very Silicon Valley of you.", "Has your detector halted yet? I'll wait."],
  3: ["A coworking space. Hot desks, cold brew, still no detector."],
  4: ["A tech campus with a slide. Cute.", "Turing didn't need a slide."],
  5: ["You went to orbit to dodge my office hours. Bold.", "Space is not an extension."],
};

const LOC_MARKS: [number, string][] = [
  [1e4, "Ten thousand lines! Only about a hexillion to go."],
  [1e6, "A million lines. Does it halt? Do you?"],
  [1e9, "A billion lines. Plan B: GTA 6 in Rust, from scratch."],
  [1e12, "A trillion. A billionth of the way there. Rounded up."],
];

/** Every beat, in the order they rank: when several are due at once, the last wins. */
export const BEATS: Beat[] = [
  INTRO,
  ...LOC_MARKS.map(
    ([n, line]): Beat => ({
      id: `loc-${n}`,
      title: "The Professor",
      lines: (s) => [line, progress(s)],
    }),
  ),
  {
    id: "quiet",
    title: "The Professor",
    lines: () => ["Payroll bounced? Classic. Put it in the retrospective."],
  },
  {
    id: "ai",
    title: "The Professor",
    lines: () => ["An AI on the team. Remember to log it in AI_USAGE.md."],
  },
  ...[2, 3, 4, 5].map(
    (n): Beat => ({
      id: `stage-${n}`,
      title: "The Professor",
      lines: (s) => [...STAGES[n], progress(s)],
    }),
  ),
];

/** The beats this game has reached, in BEATS order. */
export function reachedBeats(s: GameState): string[] {
  const hasAi = s.staff.some((r) => r.tier_id === "ai-copilot" && r.quantity > 0);
  return BEATS.filter(({ id }) => {
    if (id === "intro") return true;
    if (id === "quiet") return s.quiet_quitting;
    if (id === "ai") return hasAi;
    if (id.startsWith("stage-")) return s.stage >= Number(id.slice(6));
    return s.total_loc_earned >= Number(id.slice(4));
  }).map((b) => b.id);
}

/**
 * What to say now. `seen` is null the first time we meet this game: everything it has
 * already done counts as said, except the intro. Of the beats due, only the highest
 * ranked is shown; the rest are skipped. `seen` is what counts as said once it's closed.
 */
export function dueBeat(reached: string[], seen: string[] | null) {
  const said = seen ?? reached.filter((id) => id !== "intro");
  const marks = reached.filter((id) => !said.includes(id));
  if (!marks.length) return null;
  const beat = BEATS.find((b) => b.id === marks[marks.length - 1])!;
  return { beat, seen: [...said, ...marks] };
}

export function loadSeen(gameId: string): string[] | null {
  try {
    const raw = localStorage.getItem(PROFESSOR_KEY);
    const rec = raw ? (JSON.parse(raw) as { game?: string; seen?: unknown }) : null;
    return rec?.game === gameId && Array.isArray(rec.seen) ? (rec.seen as string[]) : null;
  } catch {
    return null;
  }
}

function saveSeen(gameId: string, seen: string[]) {
  try {
    localStorage.setItem(PROFESSOR_KEY, JSON.stringify({ game: gameId, seen }));
  } catch {
    // Blocked storage: the professor may repeat himself after a reload. Harmless.
  }
}

interface Open {
  game: string;
  beat: Beat;
  /** Saved when the visit is closed. */
  seen: string[];
  line: number;
}

/**
 * The professor's visits. Waits while `blocked` (moving day, a minigame) so he never
 * talks over them. Returns the open visit, if any, with its current line.
 */
export function useProfessor(state: GameState | null, blocked: boolean) {
  const gameId = state?.id ?? null;
  const [mem, setMem] = useState<{ game: string | null; seen: string[] | null }>({
    game: null,
    seen: null,
  });
  const [open, setOpen] = useState<Open | null>(null);
  // Adjusting state while rendering, as in milestones.ts.
  if (gameId !== mem.game) {
    setMem({ game: gameId, seen: gameId ? loadSeen(gameId) : null });
  } else if (state && gameId && !blocked && (!open || open.game !== gameId)) {
    const due = dueBeat(reachedBeats(state), mem.seen);
    if (due) setOpen({ game: gameId, ...due, line: 0 });
    else if (open) setOpen(null);
  }

  const lines = open && state ? open.beat.lines(state) : [];
  const next = useCallback(() => {
    if (!open) return;
    if (open.line + 1 < lines.length) {
      setOpen({ ...open, line: open.line + 1 });
      return;
    }
    saveSeen(open.game, open.seen);
    setMem({ game: open.game, seen: open.seen });
    setOpen(null);
  }, [open, lines.length]);

  const text = open ? (lines[open.line] ?? "") : "";
  const active = open && open.game === gameId ? open : null;
  // One object per line, so the memoised scene re-renders only when he says something.
  return useMemo(
    () =>
      active && {
        id: active.beat.id,
        title: active.beat.title,
        text,
        line: active.line,
        count: lines.length,
        next,
      },
    [active, text, lines.length, next],
  );
}
