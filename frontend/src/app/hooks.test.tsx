// @vitest-environment jsdom
// Issue #65: the stage-up celebration (moving day + fanfare) plays once per new stage,
// and never just because the game loaded on a stage it was already on (a reload).

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { audio } from "../audio";
import { DEFAULT_CATALOG } from "../game/defaults";
import { newGame, toGameState } from "../game/economy";
import type { GameState } from "../game/types";
import { useSoundtrack, useStageTransition } from "./hooks";

const onStage = (stage: number): GameState => {
  const g = newGame("t", Date.now());
  g.stage = stage;
  return toGameState(g);
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useStageTransition", () => {
  it("shows nothing when the game loads on a stage it already reached (reload)", () => {
    const { result } = renderHook(() => useStageTransition(onStage(2), DEFAULT_CATALOG));
    expect(result.current).toBeNull();
  });

  it("shows moving day once when the stage goes up, then hides it for good", () => {
    const { result, rerender } = renderHook(
      ({ state }) => useStageTransition(state, DEFAULT_CATALOG),
      { initialProps: { state: onStage(1) } },
    );
    expect(result.current).toBeNull();

    rerender({ state: onStage(2) });
    expect(result.current?.number).toBe(2);

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(result.current).toBeNull();

    // New state objects on the same stage (every server update) don't replay it.
    rerender({ state: onStage(2) });
    expect(result.current).toBeNull();
  });

  it("gives a second stage up its own full moving day", () => {
    const { result, rerender } = renderHook(
      ({ state }) => useStageTransition(state, DEFAULT_CATALOG),
      { initialProps: { state: onStage(1) } },
    );
    rerender({ state: onStage(2) });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    rerender({ state: onStage(3) });
    expect(result.current?.number).toBe(3);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current?.number).toBe(3);
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current).toBeNull();
  });

  it("waits for the state before deciding where the player starts", () => {
    const { result, rerender } = renderHook(
      ({ state }) => useStageTransition(state, DEFAULT_CATALOG),
      { initialProps: { state: null as GameState | null } },
    );
    rerender({ state: onStage(3) });
    expect(result.current).toBeNull();
  });
});

describe("useSoundtrack", () => {
  it("plays the fanfare once per stage up, never on load", () => {
    const play = vi.spyOn(audio, "play").mockImplementation(() => undefined);
    vi.spyOn(audio, "setStage").mockImplementation(() => undefined);
    vi.spyOn(audio, "setQuiet").mockImplementation(() => undefined);
    const fanfares = () => play.mock.calls.filter(([name]) => name === "stage").length;

    const { rerender } = renderHook(({ stage }) => useSoundtrack(stage, false, null), {
      initialProps: { stage: 2 as number | null },
    });
    expect(fanfares()).toBe(0);

    rerender({ stage: 3 });
    expect(fanfares()).toBe(1);

    rerender({ stage: 3 });
    expect(fanfares()).toBe(1);
  });
});
