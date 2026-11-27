import { describe, expect, it } from "vitest";
import {
  formatCashRate,
  formatCents,
  formatDuration,
  formatMoney,
  formatNumber,
  formatRate,
  formatShortMoney,
  monthlyFlows,
} from "./format";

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

describe("rates, money and durations", () => {
  it("formats rates", () => {
    expect(formatRate(11)).toBe("11");
    expect(formatRate(1.25)).toBe("1.25");
    expect(formatRate(12.34)).toBe("12.3");
    expect(formatRate(4500)).toBe("4.5K");
  });

  it("formats money and cash rates like the spec header", () => {
    expect(formatMoney(1280)).toBe("$1,280");
    expect(formatMoney(2_500_000)).toBe("$2.5M");
  });

  it("keeps cents for wages", () => {
    expect(formatCents(3.5)).toBe("$3.50");
    expect(formatCents(1234.5)).toBe("$1,234.50");
    expect(formatCents(2_500_000)).toBe("$2.5M");
    expect(formatCashRate(-1.5)).toBe("−$1.50/s");
    expect(formatCashRate(3)).toBe("+$3.00/s");
  });

  it("formats payroll countdowns", () => {
    expect(formatDuration(853.3)).toBe("14:13");
    expect(formatDuration(4000)).toBe("1:06:40");
  });
});

describe("formatShortMoney", () => {
  it("keeps cents only below $100", () => {
    expect(formatShortMoney(0)).toBe("$0.00");
    expect(formatShortMoney(56.7)).toBe("$56.70");
    expect(formatShortMoney(573.3)).toBe("$573");
  });

  it("uses suffixes from $1,000 and stays short", () => {
    expect(formatShortMoney(1234.5)).toBe("$1.2K");
    expect(formatShortMoney(999_960)).toBe("$999.9K");
    expect(formatShortMoney(-441)).toBe("−$441");
  });
});

describe("monthlyFlows", () => {
  it("labels app income and wages instead of netting them", () => {
    // Contracts aren't monthly: an early studio living on them still shows its wages.
    expect(monthlyFlows(0, 520)).toEqual([{ label: "wages", text: "−$520/mo wages", tone: "bad" }]);
    expect(monthlyFlows(1200.4, 800).map((f) => f.text)).toEqual([
      "+$1,200/mo apps",
      "−$800/mo wages",
    ]);
    expect(monthlyFlows(0, 0)).toEqual([]);
  });
});
