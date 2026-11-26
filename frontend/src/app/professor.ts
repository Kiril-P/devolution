import { useCallback, useEffect, useMemo, useState } from "react";
import type { GameState } from "../game/types";

// The Professor, called Borja in the game: hands out an impossible assignment when a game
// starts, then drops by to taunt you at every new location and a few big milestones. What has been said is
// remembered per game in localStorage, so a reload never replays it.

export const PROFESSOR_KEY = "devolution.professor.v1";

export interface Beat {
  id: string;
  title: string;
  lines: string[];
  /** Per line, the part of the screen it talks about (highlighted by App), if any. */
  focus?: (Focus | null)[];
  /** Where the tutorial ends and the assignment starts: Skip jumps here. */
  skipTo?: number;
}

export type Focus = "jobs" | "write" | "roster" | "upgrades" | "build";

const TITLE = "Borja";

const TASK = [
  "One hexillion lines of code should do it. That's 10^21. Start typing.",
  "Yes, Turing proved it can't be done. Due Friday anyway. Don't be late.",
];

const INTRO: Beat = {
  id: "intro",
  title: TITLE,
  lines: [
    "Ah, my new student. A basement? How... character-building.",
    "Your assignment: a universal Halting Problem detector.",
    ...TASK,
  ],
};

/** The tutorial, for contracts mode (a job board) or classic billing. */
const TOUR: Record<"contracts" | "classic", [string, Focus | null][]> = {
  contracts: [
    ["Ah, my new student. Crash course first. Take a job from the Jobs board.", "jobs"],
    ["Click the desk or press Space to write it. It only pays once it ships.", "write"],
  ],
  classic: [
    ["Ah, my new student. Crash course first. Click the desk or press Space.", "write"],
    ["Every line you write bills as cash. Cash is the point. Of the game.", "write"],
  ],
};
const TOUR_REST: [string, Focus | null][] = [
  ["Hire staff in Roster. They code while you nap, and want wages every second.", "roster"],
  ["Hit $0 and payroll bounces. Then they quietly quit. Relatable.", "roster"],
  ["Spare lines of code buy Upgrades. Spend them, don't frame them.", "upgrades"],
  ["Save up and Build to move somewhere less... damp.", "build"],
];

/**
 * The intro for this game. A brand-new game gets the tour of the controls first (which
 * Skip jumps over); an old save that never met him gets only the assignment.
 */
export function introBeat(s: GameState): Beat {
  if (s.total_loc_earned > 0 || s.stage > 1) return INTRO;
  const tour = [...TOUR[s.studio ? "contracts" : "classic"], ...TOUR_REST];
  return {
    ...INTRO,
    lines: [
      ...tour.map(([line]) => line),
      "Now, your actual assignment: a universal Halting Problem detector.",
      ...TASK,
    ],
    focus: tour.map(([, f]) => f),
    skipTo: tour.length,
  };
}

const STAGES: Record<number, string[]> = {
  2: ["A garage. How very Silicon Valley.", "The oil stains are the best-documented thing here."],
  3: ["A coworking space! Now strangers can watch you not finish."],
  4: [
    "A tech campus with a slide. Turing managed without one.",
    "Has it halted yet? No? Slide on.",
  ],
  5: [
    "You went to orbit to dodge my office hours. Bold.",
    "Space is not an extension. Neither is the Moon.",
  ],
};

const LOC_MARKS: [number, string][] = [
  [1e4, "Ten thousand lines! Adorable. Keep going."],
  [1e6, "A million lines. Does it halt? Do you?"],
  [1e9, "A billion lines. Have you considered deleting some?"],
  [1e12, "A trillion lines. I'd review them, but I'd like to retire first."],
];

/** Unprompted visits, every few minutes of play. */
export const DROP_INS: string[][] = [
  ["Just passing by. Still no detector? Shocking."],
  ["I see you're writing code. Bold of you to call it that."],
  ["Have you tried turning the Halting Problem off and on again?"],
  ["My office hours are on Tuesdays.", "You have attended zero Tuesdays."],
  ["Is that a semicolon or a cry for help?"],
  ["If you get bored: Plan B is GTA 6 in Rust, from scratch."],
  ["If it compiles on the first try, be very afraid."],
  ["The cat's keyboard walks have better test coverage than you."],
  ["Don't mind me. Just checking whether your loop ever ends."],
  ["I'd say 'good work', but I don't like to lie to students."],
];

/** Between unprompted visits: 4 to 7 minutes. */
export const DROP_MIN_MS = 4 * 60_000;
export const DROP_JITTER_MS = 3 * 60_000;

/** Every beat, in the order they rank: when several are due at once, the last wins. */
export const BEATS: Beat[] = [
  INTRO,
  ...LOC_MARKS.map(([n, line]): Beat => ({ id: `loc-${n}`, title: TITLE, lines: [line] })),
  {
    id: "quiet",
    title: TITLE,
    lines: ["Payroll bounced? Put it in the retrospective. In big letters."],
  },
  { id: "ai", title: TITLE, lines: ["An AI on the team? Log it in AI_USAGE.md. I will check."] },
  ...[2, 3, 4, 5].map((n): Beat => ({ id: `stage-${n}`, title: TITLE, lines: STAGES[n] })),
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

/** `?professor=10` in the address bar: an unprompted visit every 10 s, for testing. */
export function dropInOverride(search: string): number | null {
  const n = Number(new URLSearchParams(search).get("professor"));
  return n > 0 ? n * 1000 : null;
}

interface Open {
  game: string;
  id: string;
  title: string;
  lines: string[];
  focus?: (Focus | null)[];
  skipTo?: number;
  /** Saved when the visit ends; null for an unprompted visit (nothing to remember). */
  seen: string[] | null;
  line: number;
  /** Standing in the room and talking (the scene says when he has walked in). */
  talking: boolean;
  /** Said his piece and is walking out. */
  leaving: boolean;
}

/**
 * The professor's visits: the beats above, and now and then an unprompted one. Waits
 * while `blocked` (moving day, a minigame) so he never talks over them. Returns the
 * current visit, if any: `next` moves to the next line (after the last he walks out),
 * and the scene calls `done` once he is out of the room.
 */
export function useProfessor(
  state: GameState | null,
  blocked: boolean,
  opts: { everyMs?: number | null; random?: () => number } = {},
) {
  const gameId = state?.id ?? null;
  const [mem, setMem] = useState<{ game: string | null; seen: string[] | null }>({
    game: null,
    seen: null,
  });
  const [open, setOpen] = useState<Open | null>(null);
  const [drops, setDrops] = useState({ due: false, n: 0, retry: 0 });
  const [first] = useState(() => Math.floor((opts.random ?? Math.random)() * DROP_INS.length));
  // Adjusting state while rendering, as in milestones.ts.
  if (gameId !== mem.game) {
    setMem({ game: gameId, seen: gameId ? loadSeen(gameId) : null });
  } else if (state && gameId && !blocked && !open) {
    const due = dueBeat(reachedBeats(state), mem.seen);
    if (due) {
      const beat = due.beat.id === "intro" ? introBeat(state) : due.beat;
      setOpen({ game: gameId, ...beat, seen: due.seen, line: 0, talking: false, leaving: false });
    } else if (drops.due) {
      setDrops({ ...drops, due: false, n: drops.n + 1 });
      setOpen({
        game: gameId,
        id: `drop-${drops.n}`,
        title: TITLE,
        lines: DROP_INS[(first + drops.n) % DROP_INS.length],
        seen: null,
        line: 0,
        talking: false,
        leaving: false,
      });
    }
  }

  // The next unprompted visit: a few minutes after the last time he left, counted only
  // while the game is on screen and nothing else is going on.
  const idle = Boolean(state) && !open && !blocked && !drops.due;
  const { everyMs, random } = opts;
  useEffect(() => {
    if (!idle) return;
    const ms = everyMs ?? DROP_MIN_MS + (random ?? Math.random)() * DROP_JITTER_MS;
    const t = window.setTimeout(
      () => setDrops((d) => (document.hidden ? { ...d, retry: d.retry + 1 } : { ...d, due: true })),
      ms,
    );
    return () => window.clearTimeout(t);
  }, [idle, everyMs, random, drops.retry]);

  const next = useCallback(() => {
    // Nothing to move on from until he has walked in and started talking.
    if (!open || !open.talking || open.leaving) return;
    if (open.line + 1 < open.lines.length) {
      setOpen({ ...open, line: open.line + 1 });
      return;
    }
    // Remembered now, so a reload while he walks out doesn't bring him back.
    if (open.seen) {
      saveSeen(open.game, open.seen);
      setMem({ game: open.game, seen: open.seen });
    }
    setOpen({ ...open, leaving: true });
  }, [open]);
  const done = useCallback(() => setOpen(null), []);
  const arrived = useCallback(
    () => setOpen((o) => (o && !o.talking ? { ...o, talking: true } : o)),
    [],
  );
  const skip = useCallback(() => {
    if (open?.talking && open.skipTo !== undefined && open.line < open.skipTo)
      setOpen({ ...open, line: open.skipTo });
  }, [open]);

  const active = open && open.game === gameId ? open : null;
  // One object per line, so the memoised scene re-renders only when he says something.
  return useMemo(
    () =>
      active && {
        id: active.id,
        title: active.title,
        text: active.lines[active.line] ?? "",
        line: active.line,
        count: active.lines.length,
        leaving: active.leaving,
        /** In the room and talking: only then do clicks and Space move him on. */
        talking: active.talking && !active.leaving,
        /** What this line is about, for the highlight. */
        focus: active.leaving ? null : (active.focus?.[active.line] ?? null),
        /** Only during the tour: jump straight to the assignment. */
        skip: active.skipTo !== undefined && active.line < active.skipTo ? skip : undefined,
        next,
        arrived,
        done,
      },
    [active, next, arrived, done, skip],
  );
}
