// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { installFakeStorage } from "../test/storage";
import { COACH_KEY, linesFor, loadTalked, useCoach } from "./coach";
import type { Step } from "./steps";

const A: Step = { id: "a", text: "Do A.", focus: "jobs", say: ["Hello.", "Listen."] };
const B: Step = { id: "b", text: "Do B.", focus: "write" };

beforeEach(() => {
  installFakeStorage();
});

describe("linesFor", () => {
  it("says his lines once, then only the step", () => {
    expect(linesFor(A, [])).toEqual(["Hello.", "Listen.", "Do A."]);
    expect(linesFor(A, ["a"])).toEqual(["Do A."]);
    expect(linesFor(B, [])).toEqual(["Do B."]);
  });
});

describe("useCoach", () => {
  it("talks through a step, stays on it, and remembers it per game", () => {
    const { result, rerender } = renderHook(({ step }) => useCoach("g1", step), {
      initialProps: { step: A as Step | null },
    });
    expect(result.current).toMatchObject({ text: "Hello.", line: 0, count: 3, task: false });
    act(() => result.current!.next());
    expect(result.current!.text).toBe("Listen.");
    act(() => result.current!.next());
    // The task line: said everything, and saved, so it stays the only line.
    expect(result.current).toMatchObject({ text: "Do A.", task: true });
    act(() => result.current!.next());
    expect(result.current!.text).toBe("Do A.");
    expect(loadTalked("g1")).toEqual(["a"]);
    rerender({ step: null });
    expect(result.current).toBeNull();
  });

  it("counts a step as talked through when the player moves on early", () => {
    const { result, rerender } = renderHook(({ step }) => useCoach("g1", step), {
      initialProps: { step: A as Step },
    });
    expect(result.current!.line).toBe(0);
    rerender({ step: B });
    expect(result.current).toMatchObject({ text: "Do B.", task: true });
    expect(JSON.parse(localStorage.getItem(COACH_KEY)!)).toEqual({ game: "g1", talked: ["a"] });
    rerender({ step: A });
    expect(result.current).toMatchObject({ text: "Do A.", count: 1 });
  });

  it("stays minimised until a step with something new to say", () => {
    const C: Step = { id: "c", text: "Do C.", focus: "bug", say: ["Ha."] };
    const { result, rerender } = renderHook(({ step }) => useCoach("g1", step), {
      initialProps: { step: B as Step },
    });
    act(() => result.current!.minimise());
    expect(result.current!.minimised).toBe(true);
    rerender({ step: { ...B, id: "b2" } });
    expect(result.current!.minimised).toBe(true);
    rerender({ step: C });
    expect(result.current!.minimised).toBe(false);
  });

  it("starts over for another game", () => {
    localStorage.setItem(COACH_KEY, JSON.stringify({ game: "old", talked: ["a"] }));
    expect(loadTalked("g2")).toEqual([]);
    const { result } = renderHook(() => useCoach("g2", A));
    expect(result.current!.count).toBe(3);
  });
});
