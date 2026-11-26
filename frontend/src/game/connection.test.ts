import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import {
  OFFLINE_AFTER_FAILURES,
  connectionState,
  isUnreachable,
  retryDelay,
  shouldResendClicks,
} from "./connection";

describe("retryDelay", () => {
  it("backs off and then stays at 30 s", () => {
    expect([1, 2, 3, 4, 5, 6, 50].map(retryDelay)).toEqual([
      2_000, 4_000, 8_000, 15_000, 30_000, 30_000, 30_000,
    ]);
  });
});

describe("connectionState", () => {
  it("is connecting before the first answer and ok after it", () => {
    expect(connectionState(0, false)).toBe("connecting");
    expect(connectionState(0, true)).toBe("ok");
  });

  it("is waking up for the first failures, then offline", () => {
    expect(connectionState(1, false)).toBe("waking");
    expect(connectionState(OFFLINE_AFTER_FAILURES - 1, true)).toBe("waking");
    expect(connectionState(OFFLINE_AFTER_FAILURES, true)).toBe("offline");
  });
});

describe("isUnreachable", () => {
  it("counts failed fetches and gateway or cold-start errors", () => {
    expect(isUnreachable(new TypeError("Failed to fetch"))).toBe(true);
    for (const status of [0, 502, 503, 504])
      expect(isUnreachable(new ApiError("x", "x", status))).toBe(true);
  });

  it("doesn't count answers from a working server", () => {
    expect(isUnreachable(new ApiError("insufficient_cash", "x", 409))).toBe(false);
    expect(isUnreachable(new ApiError("internal", "x", 500))).toBe(false);
    expect(isUnreachable(new ApiError("catalog_unavailable", "x", 503))).toBe(false);
  });
});

describe("shouldResendClicks", () => {
  it("resends only after a 503, never after a network error", () => {
    expect(shouldResendClicks(new ApiError("db_unavailable", "x", 503))).toBe(true);
    expect(shouldResendClicks(new ApiError("unreachable", "x", 0))).toBe(false);
    expect(shouldResendClicks(new ApiError("validation_error", "x", 422))).toBe(false);
    expect(shouldResendClicks(new TypeError("Failed to fetch"))).toBe(false);
  });
});
