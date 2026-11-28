import { useCallback, useMemo, useState } from "react";
import type { Step } from "./steps";

// Borja as a coach: he reads out the tutorial's next step (app/steps.ts) in a box at the
// bottom of the room. The first time a step comes up he says his lines for it, then the
// step itself stays on screen until the player has done it. Which steps he has already
// talked through is remembered per game in localStorage, so a reload never repeats him.

export const COACH_KEY = "devolution.coach.v1";

export function loadTalked(gameId: string): string[] {
  try {
    const raw = localStorage.getItem(COACH_KEY);
    const rec = raw ? (JSON.parse(raw) as { game?: string; talked?: unknown }) : null;
    return rec?.game === gameId && Array.isArray(rec.talked) ? (rec.talked as string[]) : [];
  } catch {
    return [];
  }
}

function saveTalked(gameId: string, talked: string[]) {
  try {
    localStorage.setItem(COACH_KEY, JSON.stringify({ game: gameId, talked }));
  } catch {
    // Blocked storage: he may repeat a line after a reload. Harmless.
  }
}

/** The lines for a step: his own the first time, then always the step itself, last. */
export function linesFor(step: Step, talked: string[]): string[] {
  const say = step.say && !talked.includes(step.id) ? step.say : [];
  return [...say, step.text];
}

export interface CoachLine {
  /** The step this is about (its id), for keys and the highlight. */
  stepId: string;
  text: string;
  line: number;
  count: number;
  /** The last line: the step itself, which stays up until it's done. */
  task: boolean;
  /** Hidden by the player; the next step with something new to say brings him back. */
  minimised: boolean;
  next(): void;
  minimise(): void;
  restore(): void;
}

/**
 * The coach for this game and step. Returns null when there is no step. Moving to a
 * new step counts the old one as talked through, even if the player acted before he
 * finished, so he never goes back to it.
 */
export function useCoach(gameId: string | null, step: Step | null): CoachLine | null {
  const [mem, setMem] = useState<{ game: string | null; talked: string[] }>({
    game: null,
    talked: [],
  });
  const [cur, setCur] = useState<{ game: string | null; id: string | null; line: number }>({
    game: null,
    id: null,
    line: 0,
  });
  const [minimised, setMinimised] = useState<string | null>(null);

  // Adjusting state while rendering, as in professor.ts.
  if (gameId !== mem.game) {
    setMem({ game: gameId, talked: gameId ? loadTalked(gameId) : [] });
  } else if (gameId && (cur.game !== gameId || cur.id !== (step?.id ?? null))) {
    // Leaving a step he had lines for: remember it as talked through.
    const left = cur.game === gameId && cur.id ? cur.id : null;
    if (left && !mem.talked.includes(left)) {
      const talked = [...mem.talked, left];
      saveTalked(gameId, talked);
      setMem({ game: gameId, talked });
    }
    setCur({ game: gameId, id: step?.id ?? null, line: 0 });
  }

  const lines = useMemo(
    () => (step ? linesFor(step, mem.talked) : []),
    // Only the step's id decides which lines it has; its text may change (a count).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step?.id, step?.text, mem.talked],
  );
  const line = Math.min(cur.line, Math.max(0, lines.length - 1));
  const task = line === lines.length - 1;

  const next = useCallback(() => {
    setCur((c) => (c.line + 1 < lines.length ? { ...c, line: c.line + 1 } : c));
    // Reaching the task means everything else has been said.
    if (gameId && step && line + 1 === lines.length - 1 && !mem.talked.includes(step.id)) {
      const talked = [...mem.talked, step.id];
      saveTalked(gameId, talked);
      setMem({ game: gameId, talked });
      setCur({ game: gameId, id: step.id, line: 0 });
    }
  }, [gameId, step, line, lines.length, mem.talked]);
  const minimise = useCallback(() => setMinimised(step?.id ?? null), [step?.id]);
  const restore = useCallback(() => setMinimised(null), []);

  if (!step || !gameId) return null;
  return {
    stepId: step.id,
    text: lines[line],
    line,
    count: lines.length,
    task,
    // He only stays minimised while there's nothing new: a step with lines brings him back.
    minimised: minimised !== null && (minimised === step.id || lines.length === 1),
    next,
    minimise,
    restore,
  };
}
