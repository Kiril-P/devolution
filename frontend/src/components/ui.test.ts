import { describe, expect, it } from "vitest";
import { DEFAULT_CONTENT as C } from "../game/content";
import { gameAndRealTime, gameTime, locProgress, meterPercent } from "./ui";

describe("meterPercent", () => {
  it("is only full when the value reaches the max", () => {
    expect(meterPercent(0, 200)).toBe(0);
    expect(meterPercent(100, 200)).toBe(50);
    expect(meterPercent(1289, 1290)).toBe(99);
    expect(meterPercent(1290 - 1e-6, 1290)).toBe(99);
    expect(meterPercent(1290, 1290)).toBe(100);
    expect(meterPercent(2000, 1290)).toBe(100);
    expect(meterPercent(5, 0)).toBe(0);
  });
});

describe("locProgress", () => {
  it("shows exact lines and what is left below a million", () => {
    // Was "1.2K / 1.2K LOC" with 40 lines to go.
    expect(locProgress(1250, 1290)).toBe("1,250 / 1,290 LOC · 40 to go");
    expect(locProgress(1289.4, 1290)).toBe("1,289 / 1,290 LOC · 1 to go");
    expect(locProgress(1290, 1290)).toBe("1,290 / 1,290 LOC");
    expect(locProgress(2_500_000, 3_000_000)).toBe("2.5M / 3.0M LOC · 500,000 to go");
  });
});

describe("gameTime", () => {
  const t = (d: number) => gameTime(C, d);

  it("formats the same days the same way, with the right plural", () => {
    expect(t(0.4)).toBe("1 day");
    expect(t(1)).toBe("1 day");
    expect(t(13)).toBe("13 days");
    expect(t(14)).toBe("2 weeks");
    // A small contract's deadline: the offer said "2 months", the card "6 weeks".
    expect(t(45)).toBe("6 weeks");
    expect(t(59)).toBe("8 weeks");
    expect(t(60)).toBe("2 months");
    expect(t(150)).toBe("5 months");
    expect(t(30 * 24)).toBe("2.0 years");
  });

  it("never goes up as a deadline counts down", () => {
    const rank = (s: string) => {
      const [n, unit] = s.split(" ");
      const per = { day: 1, days: 1, weeks: 7, months: 30, years: 360 }[unit]!;
      return Number(n) * per;
    };
    let last = Infinity;
    for (let d = 1000; d >= 0; d -= 0.5) {
      const r = rank(t(d));
      expect(r).toBeLessThanOrEqual(last);
      last = r;
    }
  });

  it("adds the real time a deadline takes", () => {
    // 1 day = 1.98 s, so 45 days is about 89 s.
    expect(gameAndRealTime(C, 45)).toBe("6 weeks (≈ 89 s)");
    expect(gameAndRealTime(C, 10)).toBe("10 days (≈ 20 s)");
  });
});
