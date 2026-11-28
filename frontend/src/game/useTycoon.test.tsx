// @vitest-environment jsdom
// Catalog scales to zero and can wake up slower than a request's timeout. The game then
// starts on cached definitions and keeps asking catalog in the background.

import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ContentLoad, TycoonApi } from "./api";
import { DEFAULT_CONTENT as C } from "./content";
import type { Content } from "./model";
import { newGame } from "./tycoon";
import { CONTENT_RETRY_MS, useTycoon } from "./useTycoon";

/** An engine whose catalog answers `offline` for the first `asleep` calls. */
function sleepyApi(asleep: number, fresh: Content) {
  const calls = { content: 0 };
  const api: TycoonApi = {
    kind: "local",
    persistEvery: 60_000,
    loadContent: vi.fn(async (): Promise<ContentLoad> => {
      calls.content++;
      return calls.content <= asleep
        ? { content: C, offline: true }
        : { content: fresh, offline: false };
    }),
    // Paused, so the clock doesn't tick through every simulated second.
    load: async (c) => ({ ...newGame("g1", 1, c), paused: true }),
    persist: async () => ({ ok: true }),
    persistNow: () => {},
    reset: () => {},
  };
  return { api, calls };
}

const flush = () => act(() => vi.advanceTimersByTimeAsync(0));
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useTycoon catalog retry", () => {
  it("retries with backoff while catalog is asleep, then swaps the fresh content in", async () => {
    const fresh = { ...C, roles: C.roles.slice(0, 1) };
    const { api, calls } = sleepyApi(2, fresh);
    const { result } = renderHook(() => useTycoon(api));
    await flush();
    expect(result.current.status).toBe("ready");
    expect(result.current.contentOffline).toBe(true);
    expect(calls.content).toBe(1);

    await wait(CONTENT_RETRY_MS[0] - 1);
    expect(calls.content).toBe(1);
    await wait(1);
    expect(calls.content).toBe(2); // still asleep
    expect(result.current.contentOffline).toBe(true);

    await wait(CONTENT_RETRY_MS[1]);
    expect(calls.content).toBe(3); // awake
    expect(result.current.contentOffline).toBe(false);
    expect(result.current.content).toBe(fresh);

    // Online now: no more tries.
    await wait(5 * 60_000);
    expect(calls.content).toBe(3);
  });

  it("keeps trying at the longest wait", async () => {
    const { api, calls } = sleepyApi(Infinity, C);
    renderHook(() => useTycoon(api));
    await flush();
    await wait(CONTENT_RETRY_MS.reduce((a, b) => a + b, 0));
    expect(calls.content).toBe(1 + CONTENT_RETRY_MS.length);
    await wait(CONTENT_RETRY_MS.at(-1)! * 2);
    expect(calls.content).toBe(3 + CONTENT_RETRY_MS.length);
  });

  it("doesn't retry when catalog answered at start-up", async () => {
    const { api, calls } = sleepyApi(0, C);
    const { result } = renderHook(() => useTycoon(api));
    await flush();
    expect(result.current.contentOffline).toBe(false);
    await wait(5 * 60_000);
    expect(calls.content).toBe(1);
  });
});
