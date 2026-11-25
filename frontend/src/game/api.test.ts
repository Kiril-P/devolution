import { beforeEach, describe, expect, it } from "vitest";
import { installFakeStorage } from "../test/storage";
import { ApiError, LocalGameApi } from "./api";

describe("LocalGameApi", () => {
  let t = 0;
  const now = () => t;
  beforeEach(() => {
    installFakeStorage();
    t = 0;
  });

  it("starts a new game at stage 1 with nothing", async () => {
    const s = await new LocalGameApi(undefined, now).load();
    expect(s.stage).toBe(1);
    expect(s.loc).toBe(0);
    expect(s.staff).toEqual([]);
  });

  it("writes code, hires and keeps going between loads", async () => {
    const api = new LocalGameApi(undefined, now);
    let s = await api.code(60);
    expect(s.loc).toBe(60);
    expect(s.cash).toBe(30);
    s = await api.hire("intern");
    expect(s.staff.map((x) => x.tier_id)).toEqual(["intern"]);
    // Saved: a fresh API picks up where this one left off.
    t = 10_000;
    const again = await new LocalGameApi(undefined, now).load();
    expect(again.staff[0].quantity).toBe(1);
    expect(again.total_loc_earned).toBeGreaterThan(60);
  });

  it("refuses what you can't afford, without changing anything", async () => {
    const api = new LocalGameApi(undefined, now);
    await expect(api.hire("junior-dev")).rejects.toBeInstanceOf(ApiError);
    expect((await api.load()).staff).toEqual([]);
  });

  it("refuses unknown tiers and upgrades with 404", async () => {
    const api = new LocalGameApi(undefined, now);
    await expect(api.hire("nobody")).rejects.toMatchObject({ status: 404 });
    await expect(api.buyUpgrade("nothing")).rejects.toMatchObject({ status: 404 });
  });

  it("buys upgrades and builds the next stage", async () => {
    const api = new LocalGameApi(undefined, now);
    await api.code(60);
    await api.code(60);
    await api.buyUpgrade("mech-keyboard");
    expect((await api.load()).upgrades).toContain("mech-keyboard");
    for (let i = 0; i < 20; i++) await api.code(60);
    const s = await api.expand(2);
    expect(s.stage).toBe(2);
  });

  it("starts over on reset", async () => {
    const api = new LocalGameApi(undefined, now);
    await api.code(30);
    api.reset();
    expect((await api.load()).loc).toBe(0);
  });

  it("drops a save from an incompatible build instead of crashing", async () => {
    localStorage.setItem("devolution.localGame.v1", JSON.stringify({ id: "x", stage: "two" }));
    const s = await new LocalGameApi(undefined, now).load();
    expect(s.stage).toBe(1);
  });

  it("says why a stage can't be skipped", async () => {
    const api = new LocalGameApi(undefined, now);
    await expect(api.expand(1)).rejects.toThrow("already built");
    await expect(api.expand(3)).rejects.toThrow("in order");
  });
});
