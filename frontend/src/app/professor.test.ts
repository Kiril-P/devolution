// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { newGame, toGameState } from "../game/economy";
import type { GameState } from "../game/types";
import { installFakeStorage } from "../test/storage";
import {
  dueBeat,
  GOAL_LOC,
  loadSeen,
  percentDone,
  PROFESSOR_KEY,
  reachedBeats,
  useProfessor,
} from "./professor";

const fresh = (patch: Partial<GameState> = {}): GameState => ({
  ...toGameState(newGame("g1", 0)),
  ...patch,
});

beforeEach(() => {
  installFakeStorage();
});

describe("percentDone", () => {
  it("is tiny, by design", () => {
    expect(percentDone(0)).toBe("0%");
    expect(percentDone(1e4)).toBe("1.0e-15%");
    expect(percentDone(GOAL_LOC / 2)).toBe("50.00%");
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

describe("useProfessor", () => {
  const hook = (s: GameState, blocked = false) =>
    renderHook(({ s, b }: { s: GameState; b: boolean }) => useProfessor(s, b), {
      initialProps: { s, b: blocked },
    });

  const finish = (r: { current: ReturnType<typeof useProfessor> }) => {
    while (r.current) act(() => r.current!.next());
  };

  it("walks through the intro line by line and remembers it", () => {
    const { result } = hook(fresh());
    expect(result.current?.text).toMatch(/new student/);
    expect(result.current?.count).toBe(4);
    act(() => result.current!.next());
    expect(result.current?.text).toMatch(/universal Halting Problem detector/);
    act(() => result.current!.next());
    expect(result.current?.text).toMatch(/hexillion/);
    finish(result);
    expect(result.current).toBeNull();
    expect(loadSeen("g1")).toEqual(["intro"]);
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
