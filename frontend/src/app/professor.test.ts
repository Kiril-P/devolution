// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newGame, toGameState } from "../game/economy";
import type { GameState } from "../game/types";
import { installFakeStorage } from "../test/storage";
import {
  DROP_INS,
  dropInOverride,
  dueBeat,
  loadSeen,
  PROFESSOR_KEY,
  reachedBeats,
  BEATS,
  useProfessor,
} from "./professor";

const fresh = (patch: Partial<GameState> = {}): GameState => ({
  ...toGameState(newGame("g1", 0)),
  ...patch,
});

beforeEach(() => {
  installFakeStorage();
});

describe("dropInOverride", () => {
  it("reads ?professor=N as every N seconds", () => {
    expect(dropInOverride("?professor=10")).toBe(10_000);
    expect(dropInOverride("")).toBeNull();
    expect(dropInOverride("?professor=nope")).toBeNull();
  });
});

describe("lines", () => {
  it("never report progress: the task is impossible", () => {
    const all = [...BEATS.flatMap((b) => b.lines), ...DROP_INS.flat()];
    expect(all.some((l) => /progress|%/i.test(l))).toBe(false);
  });
});

describe("reachedBeats", () => {
  it("is only the intro for a new game", () => {
    expect(reachedBeats(fresh())).toEqual(["intro"]);
  });

  it("adds every stage up to the current one and every LoC mark passed", () => {
    expect(reachedBeats(fresh({ stage: 3, total_loc_earned: 2e6 }))).toEqual([
      "intro",
      "loc-10000",
      "loc-1000000",
      "stage-2",
      "stage-3",
    ]);
  });

  it("notices payroll bouncing and the first AI hire", () => {
    const ai = {
      tier_id: "ai-copilot",
      name: "AI",
      quantity: 1,
      supervised: true,
      loc_per_second: 1,
      wages_per_second: 0,
    };
    expect(reachedBeats(fresh({ quiet_quitting: true, staff: [ai] }))).toEqual([
      "intro",
      "quiet",
      "ai",
    ]);
  });
});

describe("dueBeat", () => {
  it("opens a new game with the intro", () => {
    expect(dueBeat(["intro"], null)?.beat.id).toBe("intro");
  });

  it("gives an old save the intro only, not its whole history", () => {
    const due = dueBeat(["intro", "loc-10000", "stage-2"], null)!;
    expect(due.beat.id).toBe("intro");
    expect(due.seen).toEqual(["loc-10000", "stage-2", "intro"]);
  });

  it("shows the highest ranked beat when several are due, and marks all of them", () => {
    const due = dueBeat(["intro", "loc-10000", "stage-2"], ["intro"])!;
    expect(due.beat.id).toBe("stage-2");
    expect(due.seen).toEqual(["intro", "loc-10000", "stage-2"]);
  });

  it("is null when everything was said", () => {
    expect(dueBeat(["intro", "stage-2"], ["intro", "stage-2"])).toBeNull();
  });
});

/** useProfessor plus what the scene does: he has walked in as soon as a visit opens. */
function useWalkedIn(s: GameState, blocked: boolean, everyMs: number | null) {
  const p = useProfessor(s, blocked, { everyMs, random: () => 0 });
  useEffect(() => {
    p?.arrived();
  }, [p]);
  return p;
}

describe("useProfessor", () => {
  const hook = (s: GameState, blocked = false, everyMs: number | null = 60_000) =>
    renderHook(({ s, b }: { s: GameState; b: boolean }) => useWalkedIn(s, b, everyMs), {
      initialProps: { s, b: blocked },
    });

  it("ignores next() and skip() until he has walked in", () => {
    const { result } = renderHook(() => useProfessor(fresh(), false, { everyMs: null }));
    act(() => result.current!.next());
    act(() => result.current!.skip!());
    expect(result.current?.line).toBe(0);
    expect(result.current?.talking).toBe(false);
    act(() => result.current!.arrived());
    expect(result.current?.talking).toBe(true);
    act(() => result.current!.next());
    expect(result.current?.line).toBe(1);
  });

  /** Clicks through every line, then lets him walk out. */
  const finish = (r: { current: ReturnType<typeof useProfessor> }) => {
    while (r.current && !r.current.leaving) act(() => r.current!.next());
    if (r.current) act(() => r.current!.done());
  };

  it("tours a new game's controls, then gives the assignment, and remembers it", () => {
    const { result } = hook(fresh());
    expect(result.current?.text).toMatch(/crash course/i);
    expect(result.current?.focus).toBe(fresh().studio ? "jobs" : "write");
    expect(result.current?.leaving).toBe(false);
    const seen: (string | null)[] = [];
    while (result.current?.skip) {
      seen.push(result.current.focus);
      act(() => result.current!.next());
    }
    expect(seen).toContain("roster");
    expect(seen).toContain("upgrades");
    expect(seen.at(-1)).toBe("build");
    expect(result.current?.text).toMatch(/universal Halting Problem detector/);
    expect(result.current?.focus).toBeNull();
    finish(result);
    expect(result.current).toBeNull();
    expect(loadSeen("g1")).toEqual(["intro"]);
  });

  it("skips the tour straight to the assignment", () => {
    const { result } = hook(fresh());
    act(() => result.current!.skip!());
    expect(result.current?.text).toMatch(/universal Halting Problem detector/);
    expect(result.current?.skip).toBeUndefined();
  });

  it("gives an old save the assignment without the tour", () => {
    const { result } = hook(fresh({ total_loc_earned: 500 }));
    expect(result.current?.text).toMatch(/character-building/);
    expect(result.current?.skip).toBeUndefined();
    expect(result.current?.count).toBe(4);
  });

  it("does not replay after a reload", () => {
    localStorage.setItem(PROFESSOR_KEY, JSON.stringify({ game: "g1", seen: ["intro"] }));
    const { result } = hook(fresh());
    expect(result.current).toBeNull();
  });

  it("comes back for a new stage, but waits while blocked", () => {
    localStorage.setItem(PROFESSOR_KEY, JSON.stringify({ game: "g1", seen: ["intro"] }));
    const { result, rerender } = hook(fresh());
    rerender({ s: fresh({ stage: 2 }), b: true });
    expect(result.current).toBeNull();
    rerender({ s: fresh({ stage: 2 }), b: false });
    expect(result.current?.id).toBe("stage-2");
    finish(result);
    expect(loadSeen("g1")).toEqual(["intro", "stage-2"]);
  });

  it("starts over with the intro for a different game", () => {
    localStorage.setItem(PROFESSOR_KEY, JSON.stringify({ game: "old", seen: ["intro"] }));
    const { result } = hook(fresh());
    expect(result.current?.id).toBe("intro");
  });

  it("still closes when storage is blocked", () => {
    localStorage.setItem = () => {
      throw new Error("blocked");
    };
    const { result } = hook(fresh());
    finish(result);
    expect(result.current).toBeNull();
  });
});

describe("unprompted visits", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.setItem(PROFESSOR_KEY, JSON.stringify({ game: "g1", seen: ["intro"] }));
  });
  afterEach(() => vi.useRealTimers());

  const hook = (everyMs: number | null) =>
    renderHook(({ s, b }: { s: GameState; b: boolean }) => useWalkedIn(s, b, everyMs), {
      initialProps: { s: fresh(), b: false },
    });

  it("drops in after a few minutes of play, then waits again", () => {
    const { result } = hook(null);
    act(() => vi.advanceTimersByTime(4 * 60_000 - 1));
    expect(result.current).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(result.current?.id).toBe("drop-0");
    expect(result.current?.text).toBe(DROP_INS[0][0]);
    while (result.current && !result.current.leaving) act(() => result.current!.next());
    act(() => result.current!.done());
    expect(result.current).toBeNull();
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBeNull();
    act(() => vi.advanceTimersByTime(3 * 60_000));
    expect(result.current?.id).toBe("drop-1");
    // Nothing about drop-ins is saved, so a reload doesn't replay one.
    expect(loadSeen("g1")).toEqual(["intro"]);
  });

  it("doesn't count time while something else is on", () => {
    const { result, rerender } = hook(10_000);
    rerender({ s: fresh(), b: true });
    act(() => vi.advanceTimersByTime(60_000));
    expect(result.current).toBeNull();
    rerender({ s: fresh(), b: false });
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current?.id).toBe("drop-0");
  });

  it("lets a milestone go first", () => {
    const { result, rerender } = hook(10_000);
    act(() => vi.advanceTimersByTime(10_000));
    expect(result.current?.id).toBe("drop-0");
    rerender({ s: fresh({ stage: 2 }), b: false });
    act(() => result.current!.next());
    act(() => result.current!.done());
    expect(result.current?.id).toBe("stage-2");
  });
});
