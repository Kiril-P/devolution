// The rounds of REVIEW.EXE. Each round shows three lines and one is the answer. Four kinds:
// spot the bug, fix the error, the one line that runs, and predict the output. Every round
// is a plain JavaScript question, so the answers can be checked by running them.

export type RoundKind = "bug" | "fix" | "safe" | "output";

export interface Round {
  kind: RoundKind;
  /** The question above the options. */
  prompt: string;
  /** An error message or expected output, shown above the options (not for "bug"). */
  snippet?: string;
  options: string[];
  /** Index of the right option. */
  answer: number;
  /** Time to answer, in ms. Reading an error takes a little longer than spotting a typo. */
  ms: number;
}

/** [clean, buggy] versions of one line. */
export const LINES: [string, string][] = [
  ["if (user == admin)", "if (user = admin)"],
  ["for (i = 0; i < n; i++)", "for (i = 0; i <= n; i++)"],
  ["total += price * qty", "total = price * qty"],
  ["await save(user)", "save(user) // fire and forget"],
  ["last = items[items.length - 1]", "last = items[items.length]"],
  ["if (!token) return 401", "if (token) return 401"],
  ["tax = price * 0.2", "tax = price * 20"],
  ["catch (e) { log(e) }", "catch (e) {}"],
  ["DELETE FROM users WHERE id = ?", "DELETE FROM users"],
  ["sleep(1000) // one second", "sleep(1) // one second"],
  ["nums.sort((a, b) => a - b)", "nums.sort() // numbers"],
  ["while (queue.length > 0)", "while (true)"],
  ["retries = 3", "retries = -1"],
  ["git push origin feature", "git push --force origin main"],
  ["timeout = 30_000 // ms", "timeout = 30 // ms"],
  ["return cache.get(key) ?? load(key)", "return cache.get(key) || load(key) || null"],
  ["if (age >= 18)", "if (age > 18) // adults"],
  ["chmod 644 config.yml", "chmod 777 config.yml"],
];

/** An error message and three candidate lines; the first one fixes it. */
export const FIXES: { error: string; lines: [string, string, string] }[] = [
  {
    error: "TypeError: Cannot read properties of undefined (reading 'name')",
    lines: ["user?.name", "user.name()", "user[name]"],
  },
  {
    error: "ReferenceError: total is not defined",
    lines: ["let total = 0", "total == 0", "delete total"],
  },
  {
    error: "TypeError: Assignment to constant variable.",
    lines: ["let n = 1; n = 2", "const n = 1; n += 1", "const n = 1; n = n + 1"],
  },
  {
    error: "RangeError: Maximum call stack size exceeded",
    lines: ["f = n => n <= 0 ? 0 : f(n - 1)", "f = n => f(n + 1)", "f = n => f(n) - 1"],
  },
  {
    error: "TypeError: items.map is not a function",
    lines: ["Object.values(items).map(f)", "items.map[f]", "items.forEach.map(f)"],
  },
  {
    error: "TypeError: str.toUpper is not a function",
    lines: ["str.toUpperCase()", "str.toUpper(true)", "String.toUpper(str)"],
  },
];

/** Three lines and the one that runs without throwing (the first). */
export const SAFE: [string, string, string][] = [
  ["[].length", "null.length", "undefined[0]"],
  ['JSON.parse("{}")', 'JSON.parse("{a:1}")', 'JSON.parse("")'],
  ['"abc".toUpperCase()', '"abc".toUpper()', "(5).toUpperCase()"],
  ["new Array(3)", "new Array(-1)", "Array(-5)"],
  ["({}).x?.y", "({}).x.y", "({}).x.y()"],
  ["BigInt(1) + 1n", "BigInt(1) + 1", "1n + 1"],
  ["[1, 2].reduce((a, b) => a + b)", "[].reduce((a, b) => a + b)", "[].reduce()"],
];

/** What should be printed, and three lines; the first prints it. */
export const OUTPUTS: { prints: string; lines: [string, string, string] }[] = [
  { prints: "3", lines: ["console.log(1 + 2)", 'console.log("1" + 2)', "console.log([1] + [2])"] },
  {
    prints: "2",
    lines: [
      "console.log([1, 10, 2].sort((a, b) => a - b)[1])",
      "console.log([1, 10, 2].sort()[1])",
      "console.log([1, 10, 2][1])",
    ],
  },
  {
    prints: "true",
    lines: [
      "console.log(Math.abs(0.1 + 0.2 - 0.3) < 1e-9)",
      "console.log(0.1 + 0.2 === 0.3)",
      "console.log(NaN === NaN)",
    ],
  },
  {
    prints: "number",
    lines: ["console.log(typeof NaN)", "console.log(typeof null)", 'console.log(typeof "5")'],
  },
  {
    prints: "undefined",
    lines: [
      "console.log([1, 2][2])",
      "console.log([1, 2].at(-1))",
      "console.log([1, 2].indexOf(3))",
    ],
  },
  {
    prints: "10",
    lines: ['console.log(parseInt("10px"))', 'console.log(Number("10px"))', 'console.log(+"0x10")'],
  },
  {
    prints: "ab",
    lines: [
      'console.log(["a", "b"].join(""))',
      'console.log(["a", "b"].join())',
      'console.log(["a", "b"].toString())',
    ],
  },
];

export const ROUNDS = 3;
export const BUG_MS = 6000;
export const READ_MS = 9000;

function shuffle<T>(xs: readonly T[], random: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Put the right line (always given first) at a random spot among three. */
function place(
  lines: readonly [string, string, string],
  random: () => number,
): { options: string[]; answer: number } {
  const order = shuffle([0, 1, 2], random);
  return { options: order.map((i) => lines[i]), answer: order.indexOf(0) };
}

function makeRound(kind: RoundKind, random: () => number): Round {
  switch (kind) {
    case "bug": {
      const [a, b, c] = shuffle(LINES, random);
      const answer = Math.floor(random() * 3);
      const options = [a, b, c].map((pair, i) => (i === answer ? pair[1] : pair[0]));
      return { kind, prompt: "One of these lines has a bug. Which?", options, answer, ms: BUG_MS };
    }
    case "fix": {
      const f = FIXES[Math.floor(random() * FIXES.length)];
      return {
        kind,
        prompt: "Which line fixes this error?",
        snippet: f.error,
        ...place(f.lines, random),
        ms: READ_MS,
      };
    }
    case "safe": {
      const s = SAFE[Math.floor(random() * SAFE.length)];
      return {
        kind,
        prompt: "Only one of these runs without an error. Which?",
        ...place(s, random),
        ms: READ_MS,
      };
    }
    case "output": {
      const o = OUTPUTS[Math.floor(random() * OUTPUTS.length)];
      return {
        kind,
        prompt: "Which line prints this?",
        snippet: o.prints,
        ...place(o.lines, random),
        ms: READ_MS,
      };
    }
  }
}

/** One review: three rounds, each of a different kind. */
export function makeRounds(random: () => number = Math.random): Round[] {
  const kinds = shuffle<RoundKind>(["bug", "fix", "safe", "output"], random).slice(0, ROUNDS);
  return kinds.map((k) => makeRound(k, random));
}
