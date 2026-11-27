// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CodeReview } from "./CodeReview";
import { makeRounds } from "./reviewRounds";

// A fixed Math.random, so the test knows the rounds and their answers.
const ROUNDS = makeRounds(() => 0.42);

beforeEach(() => {
  // The round clock reads performance.now(), so that is faked too.
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"],
  });
  vi.spyOn(Math, "random").mockReturnValue(0.42);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Clicks option `i` of the current round and waits for the next one to show. */
function pick(i: number) {
  const buttons = screen.getAllByRole("button");
  fireEvent.click(buttons[i]);
  act(() => vi.advanceTimersByTime(800));
}

describe("CodeReview", () => {
  it("shows each round's question and snippet, and scores right and wrong picks", () => {
    const onDone = vi.fn();
    render(<CodeReview title="Landing page" onDone={onDone} onClose={() => {}} />);

    expect(screen.getByText(ROUNDS[0].prompt)).toBeTruthy();
    if (ROUNDS[0].snippet) expect(screen.getByText(ROUNDS[0].snippet)).toBeTruthy();
    pick(ROUNDS[0].answer);
    pick(ROUNDS[1].answer);
    pick((ROUNDS[2].answer + 1) % 3);
    act(() => vi.advanceTimersByTime(900));

    expect(onDone).toHaveBeenCalledWith(2, 1);
    expect(screen.getByText("Got 2 of 3 right.")).toBeTruthy();
  });

  it("counts a round that runs out of time as a miss", () => {
    const onDone = vi.fn();
    render(<CodeReview title="Landing page" onDone={onDone} onClose={() => {}} />);
    const total = ROUNDS.reduce((sum, r) => sum + r.ms + 800, 900);
    for (let t = 0; t < total + 500; t += 100) act(() => vi.advanceTimersByTime(100));
    expect(onDone).toHaveBeenCalledWith(0, 3);
  });
});
