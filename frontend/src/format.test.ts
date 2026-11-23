import { describe, expect, it } from "vitest";
import { formatNumber } from "./format";

describe("formatNumber", () => {
  it("shows whole numbers below 1000", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(999.9)).toBe("999");
  });

  it("uses K, M, B, T suffixes", () => {
    expect(formatNumber(1234)).toBe("1.2K");
    expect(formatNumber(3_500_000)).toBe("3.5M");
    expect(formatNumber(8.7e9)).toBe("8.7B");
    expect(formatNumber(1.1e12)).toBe("1.1T");
  });

  it("never rounds up into the next unit's digits", () => {
    expect(formatNumber(999_960)).toBe("999.9K");
  });

  it("handles negatives and infinity", () => {
    expect(formatNumber(-1500)).toBe("-1.5K");
    expect(formatNumber(Infinity)).toBe("∞");
  });
});
