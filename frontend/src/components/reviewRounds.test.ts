import { describe, expect, it } from "vitest";
import { FIXES, LINES, makeRounds, OUTPUTS, ROUNDS, SAFE, type Round } from "./reviewRounds";

/** Runs one line of JavaScript: whether it threw and what it printed. */
function run(line: string): { threw: boolean; printed: string[] } {
  const printed: string[] = [];
  const console = { log: (x: unknown) => printed.push(String(x)) };
  try {
    // The lines are fixed strings in reviewRounds.ts, never player input.
    new Function("console", `"use strict"; ${line};`)(console);
    return { threw: false, printed };
  } catch {
    return { threw: true, printed };
  }
}

/** A seeded random, so a failing round can be replayed. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2 ** 31;
    return s / 2 ** 31;
  };
}

describe("review rounds content", () => {
  it("safe: only the first line runs without an error", () => {
    for (const [ok, ...bad] of SAFE) {
      expect(run(ok).threw, ok).toBe(false);
      for (const b of bad) expect(run(b).threw, b).toBe(true);
    }
  });

  it("output: only the first line prints the expected text", () => {
    for (const { prints, lines } of OUTPUTS) {
      const [ok, ...others] = lines;
      expect(run(ok).printed, ok).toEqual([prints]);
      for (const o of others) expect(run(o).printed, o).not.toEqual([prints]);
    }
  });

  it("fix: the fixing line runs and the two others throw or do nothing useful", () => {
    // `user` is undefined in the first error: only optional chaining survives it.
    const user = FIXES[0].lines.map((l) => run(`let user; ${l}`).threw);
    expect(user).toEqual([false, true, true]);
    // Assignment to a constant: only the `let` line runs.
    const constant = FIXES[2].lines.map((l) => run(l).threw);
    expect(constant).toEqual([false, true, true]);
    // Each fix line is different from the others.
    for (const f of FIXES) expect(new Set(f.lines).size).toBe(3);
  });

  it("bug: every clean line differs from its buggy one", () => {
    for (const [clean, buggy] of LINES) expect(clean).not.toBe(buggy);
  });
});

describe("makeRounds", () => {
  const right = (r: Round) => r.options[r.answer];

  it("gives three rounds, each of a different kind, with three options", () => {
    for (let seed = 1; seed < 200; seed++) {
      const rounds = makeRounds(seeded(seed));
      expect(rounds).toHaveLength(ROUNDS);
      expect(new Set(rounds.map((r) => r.kind)).size).toBe(ROUNDS);
      for (const r of rounds) {
        expect(r.options).toHaveLength(3);
        expect(new Set(r.options).size).toBe(3);
        expect(r.answer).toBeGreaterThanOrEqual(0);
        expect(r.answer).toBeLessThan(3);
      }
    }
  });

  it("points the answer at the right line for every kind", () => {
    for (let seed = 1; seed < 200; seed++) {
      for (const r of makeRounds(seeded(seed))) {
        if (r.kind === "bug") expect(LINES.some(([, buggy]) => buggy === right(r))).toBe(true);
        if (r.kind === "fix") expect(FIXES.some((f) => f.lines[0] === right(r))).toBe(true);
        if (r.kind === "safe") expect(SAFE.some((s) => s[0] === right(r))).toBe(true);
        if (r.kind === "output") {
          expect(OUTPUTS.find((o) => o.prints === r.snippet)?.lines[0]).toBe(right(r));
        }
      }
    }
  });

  it("puts the right answer in every position over many reviews", () => {
    const spots = new Set<number>();
    for (let seed = 1; seed < 200; seed++)
      for (const r of makeRounds(seeded(seed))) spots.add(r.answer);
    expect([...spots].sort()).toEqual([0, 1, 2]);
  });

  it("gives rounds with something to read more time", () => {
    for (const r of makeRounds(seeded(7))) {
      expect(r.ms).toBeGreaterThanOrEqual(r.kind === "bug" ? 6000 : 9000);
    }
  });
});
