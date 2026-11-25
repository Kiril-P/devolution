import { afterEach, describe, expect, it, vi } from "vitest";
import { checkHealth, healthFromResponse } from "./health";

describe("healthFromResponse", () => {
  it("maps status codes", () => {
    expect(healthFromResponse(200)).toBe("ok");
    expect(healthFromResponse(503)).toBe("degraded");
    expect(healthFromResponse(null)).toBe("offline");
  });
});

describe("checkHealth", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("calls /health on the given base URL", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    expect(await checkHealth("http://svc")).toBe("ok");
    expect(fetchMock.mock.calls[0][0]).toBe("http://svc/health");
  });

  it("reports offline when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    expect(await checkHealth("http://svc")).toBe("offline");
  });
});
