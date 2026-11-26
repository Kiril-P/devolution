// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeStorage } from "../test/storage";
import { ApiError, LocalGameApi } from "./api";
import { DEFAULT_CATALOG } from "./defaults";
import type { GameState } from "./types";
import { useGame } from "./useGame";

/** A LocalGameApi whose click requests can be held open or made to fail. */
class ControlledApi extends LocalGameApi {
  log: string[] = [];
  failNext: unknown = null;
  hold: Promise<void> | null = null;
  /** The next n loads fail as if the server were asleep. */
  loadFailures = 0;
  catalogDown = false;
  buyError: unknown = null;

  override async load(): Promise<GameState> {
    if (this.loadFailures > 0) {
      this.loadFailures--;
      throw new ApiError("unreachable", "Couldn't reach the server.", 0);
    }
    return super.load();
  }

  override async getCatalog() {
    const { catalog } = await super.getCatalog();
    return { catalog, offline: this.catalogDown };
  }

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
    if (this.buyError) throw this.buyError;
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

  it("shows what happened while away on the first load only", async () => {
    let now = 0;
    await new LocalGameApi(DEFAULT_CATALOG, () => now).load(); // saved, settled at 0
    const KEY = "devolution.localGame.v1";
    const saved = JSON.parse(localStorage.getItem(KEY)!);
    saved.tiers = {
      intern: {
        name: "Unpaid Intern",
        quantity: 1,
        lps: 1,
        wage: 0,
        home_stage: 1,
        global_mult: 1,
      },
    };
    localStorage.setItem(KEY, JSON.stringify(saved)); // one intern writing while we're away
    now = 3600 * 1000;
    const api = new ControlledApi(DEFAULT_CATALOG, () => now);
    const { result } = await start(api);
    expect(result.current.away?.loc).toBe(3600);

    act(() => result.current.dismissAway());
    now += 3600 * 1000;
    act(() => result.current.retry());
    await waitFor(() =>
      expect(result.current.state?.server_time).toBe(new Date(now).toISOString()),
    );
    expect(result.current.away).toBeNull();
  });

  it("shows no pop-up when nothing happened while away (a new game)", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    expect(result.current.away).toBeNull();
  });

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

  it("resends clicks after a 503, which the server never applied", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    api.failNext = new ApiError("db_unavailable", "The database is waking up.", 503);

    act(() => {
      for (let i = 0; i < 5; i++) result.current.writeCode();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(result.current.connection).toBe("waking");
    expect(result.current.live.unconfirmed).toBe(5);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(api.log).toEqual(["code 5", "code 5"]);
    expect(result.current.state?.loc).toBe(5);
    expect(result.current.live.unconfirmed).toBe(0);
    expect(result.current.connection).toBe("ok");
  });

  it("never resends a batch lost on the network, since it may have been applied", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    api.failNext = new ApiError("unreachable", "Couldn't reach the server.", 0);

    act(() => {
      for (let i = 0; i < 5; i++) result.current.writeCode();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(result.current.connection).toBe("waking");
    expect(result.current.live.unconfirmed).toBe(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000); // the reconnect load answers
    });
    expect(api.log).toEqual(["code 5"]);
    expect(result.current.connection).toBe("ok");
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

  it("says the servers are waking up, retries with backoff, then plays", async () => {
    const api = new ControlledApi();
    api.loadFailures = 2;
    const { result } = renderHook(() => useGame(api));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.state).toBeNull();
    expect(result.current.connection).toBe("waking");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000); // retry 1 fails
    });
    expect(result.current.state).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4_000); // retry 2 answers
    });
    expect(result.current.state).not.toBeNull();
    expect(result.current.connection).toBe("ok");
  });

  it("says offline after about 90 s, and Try again works at once", async () => {
    const api = new ControlledApi();
    api.loadFailures = 6;
    const { result } = renderHook(() => useGame(api));
    for (const wait of [0, 2_000, 4_000, 8_000, 15_000, 30_000]) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(wait); // React schedules each retry after a render
      });
    }
    expect(result.current.connection).toBe("offline");

    await act(async () => {
      result.current.retry();
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(result.current.connection).toBe("ok");
    expect(result.current.state).not.toBeNull();
  });

  it("pauses buying when progression says catalog is unavailable", async () => {
    const api = new ControlledApi();
    const { result } = await start(api);
    api.buyError = new ApiError("catalog_unavailable", "Catalog is down.", 503);

    let bought: boolean | undefined;
    await act(async () => {
      bought = await result.current.buyUpgrade("mech-keyboard");
    });
    expect(bought).toBe(false);
    expect(result.current.catalogOffline).toBe(true);
    expect(result.current.connection).toBe("ok"); // progression itself is fine
    expect(result.current.notice).toMatch(/Catalog offline/);
  });

  it("plays from a cached catalog and picks up catalog when it's back", async () => {
    const api = new ControlledApi();
    api.catalogDown = true;
    const { result } = await start(api);
    expect(result.current.catalog).not.toBeNull();
    expect(result.current.catalogOffline).toBe(true);

    api.catalogDown = false;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.catalogOffline).toBe(false);
  });
});
