// @vitest-environment jsdom
// Issue #100: the production breakdown at the top of the Stats window.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CONTENT as C } from "../game/content";
import * as T from "../game/tycoon";
import { Production } from "./Production";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Production", () => {
  it("says every line is yours before the first hire", () => {
    render(<Production content={C} save={T.newGame("g1", 1, C)} />);
    expect(screen.getByText(/No staff yet/)).toBeTruthy();
    expect(screen.getByText(/needs QA Automation/)).toBeTruthy();
  });

  it("lists each role, the strike loss and the payroll", () => {
    const save = { ...T.newGame("g1", 1, C), staff: { "junior-dev": 2 }, strike: true, cash: -5 };
    render(<Production content={C} save={save} />);
    expect(screen.getByText("2 × Junior Dev")).toBeTruthy();
    expect(screen.getByText(/Lost to the strike/)).toBeTruthy();
    expect(screen.getAllByText("−$800")).toHaveLength(2);
  });

  it("measures the founder's clicks per second", () => {
    const save = T.newGame("g1", 1, C);
    const { rerender } = render(<Production content={C} save={save} />);
    act(() => vi.advanceTimersByTime(1000));
    rerender(<Production content={C} save={T.writeCode(C, save, 6)} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText(/You \(3 clicks\/s/)).toBeTruthy();
  });
});
