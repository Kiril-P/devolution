// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeStorage } from "../test/storage";
import { ApiError, LocalGameApi } from "./api";
import type { GameState } from "./types";
import { useGame } from "./useGame";

/** A LocalGameApi whose click requests can be held open or made to fail. */
class ControlledApi extends LocalGameApi {
  log: string[] = [];
  failNext: unknown = null;
  hold: Promise<void> | null = null;

  override async code(clicks: number): Promise<GameState> {
    this.log.push(`code ${clicks}`);
    if (this.hold) await this.hold;
    if (this.failNext) {
      const e = this.failNext;
      this.failNext = null;
      throw e;
    }
    return super.code(clicks);
  }

  override async buyUpgrade(id: string): Promise<GameState> {
    this.log.push(`buy ${id}`);
    return super.buyUpgrade(id);
  }
}

describe("useGame", () => {
  beforeEach(() => {
    installFakeStorage();
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  async function start(api: ControlledApi) {
    const hook = renderHook(() => useGame(api));
    await waitFor(() => expect(hook.result.current.state).not.toBeNull());
    return hook;
  }

  it("makes a purchase wait for clicks that are already in flight", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    let release!: () => void;
    api.hold = new Promise((r) => (release = r));

    act(() => {
      for (let i = 0; i < 60; i++) result.current.writeCode(); // 60 clicks flush at once
    });
    let bought: Promise<boolean> | undefined;
    act(() => {
      bought = result.current.buyUpgrade("mech-keyboard");
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(api.log).toEqual(["code 60"]); // the purchase hasn't been sent yet

    api.hold = null;
    await act(async () => {
      release();
      expect(await bought).toBe(true);
    });
    expect(api.log).toEqual(["code 60", "buy mech-keyboard"]);
    expect(result.current.state?.upgrades).toContain("mech-keyboard");
  });

  it("keeps clicks for the next flush when the server can't be reached", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    api.failNext = new TypeError("Failed to fetch");

    act(() => {
      for (let i = 0; i < 5; i++) result.current.writeCode();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(result.current.notice).toMatch(/Trying again soon/);
    expect(result.current.live.unconfirmed).toBe(5);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(api.log).toEqual(["code 5", "code 5"]);
    expect(result.current.state?.loc).toBe(5);
    expect(result.current.live.unconfirmed).toBe(0);
  });

  it("drops clicks the server refused", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    api.failNext = new ApiError("validation_error", "Bad clicks.", 422);

    act(() => result.current.writeCode());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000);
    });
    expect(api.log).toEqual(["code 1"]);
    expect(result.current.live.unconfirmed).toBe(0);
  });
});
