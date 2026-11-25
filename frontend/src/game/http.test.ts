import { beforeEach, describe, expect, it } from "vitest";
import { installFakeStorage } from "../test/storage";
import { stateWith } from "../test/states";
import { ApiError } from "./api";
import { DEFAULT_CATALOG } from "./defaults";
import { HttpGameApi } from "./http";

const URLS = { progressionUrl: "http://prog", catalogUrl: "http://cat" };

interface Call {
  method: string;
  url: string;
  body?: unknown;
}

/** A fetch that answers from a queue of responses and records every call. */
function fakeFetch(...answers: (Response | Error)[]) {
  const calls: Call[] = [];
  const fn = async (url: string, init?: RequestInit) => {
    calls.push({
      method: init?.method ?? "GET",
      url,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const next = answers.shift();
    if (!next) throw new Error(`unexpected call ${url}`);
    if (next instanceof Error) throw next;
    return next;
  };
  return { fn, calls };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const game = (id = "g1") => ({ ...stateWith(1), id });

describe("HttpGameApi", () => {
  beforeEach(() => {
    installFakeStorage();
  });

  it("creates a game on first load and remembers its id", async () => {
    const f = fakeFetch(json(201, game("g1")));
    const s = await new HttpGameApi(URLS, f.fn).load();
    expect(s.id).toBe("g1");
    expect(f.calls).toEqual([{ method: "POST", url: "http://prog/games", body: undefined }]);
    expect(localStorage.getItem("devolution.gameId.v1")).toBe("g1");
  });

  it("loads the remembered game", async () => {
    localStorage.setItem("devolution.gameId.v1", "g1");
    const f = fakeFetch(json(200, game("g1")));
    await new HttpGameApi(URLS, f.fn).load();
    expect(f.calls).toEqual([{ method: "GET", url: "http://prog/games/g1", body: undefined }]);
  });

  it("starts a new game when the remembered one is gone", async () => {
    localStorage.setItem("devolution.gameId.v1", "old");
    const f = fakeFetch(
      json(404, { error: "game_not_found", message: "No such game." }),
      json(201, game("new")),
    );
    const s = await new HttpGameApi(URLS, f.fn).load();
    expect(s.id).toBe("new");
    expect(localStorage.getItem("devolution.gameId.v1")).toBe("new");
  });

  it("creates only one game when load runs twice at once", async () => {
    const f = fakeFetch(json(201, game("g1")));
    const api = new HttpGameApi(URLS, f.fn);
    const [a, b] = await Promise.all([api.load(), api.load()]);
    expect(a.id).toBe(b.id);
    expect(f.calls).toHaveLength(1);
  });

  it("sends each action to its endpoint with the spec's body", async () => {
    localStorage.setItem("devolution.gameId.v1", "g1");
    const f = fakeFetch(...Array.from({ length: 5 }, () => json(200, game())));
    const api = new HttpGameApi(URLS, f.fn);
    await api.code(7);
    await api.hire("intern", 2);
    await api.layOff("intern", 3);
    await api.buyUpgrade("mech-keyboard");
    await api.expand(2);
    expect(f.calls.map((c) => [c.url.replace("http://prog/games/g1/", ""), c.body])).toEqual([
      ["code", { clicks: 7 }],
      ["hires", { tier_id: "intern", owned: 2 }],
      ["layoffs", { tier_id: "intern", owned: 3 }],
      ["upgrades", { upgrade_id: "mech-keyboard" }],
      ["expansions", { stage: 2 }],
    ]);
    expect(f.calls.every((c) => c.method === "POST")).toBe(true);
  });

  it("turns the error body into an ApiError", async () => {
    localStorage.setItem("devolution.gameId.v1", "g1");
    const f = fakeFetch(json(409, { error: "insufficient_cash", message: "Not enough cash." }));
    await expect(new HttpGameApi(URLS, f.fn).hire("intern", 0)).rejects.toMatchObject({
      code: "insufficient_cash",
      message: "Not enough cash.",
      status: 409,
    });
  });

  it("reports a failed fetch as status 0", async () => {
    localStorage.setItem("devolution.gameId.v1", "g1");
    const f = fakeFetch(new TypeError("Failed to fetch"));
    const err = await new HttpGameApi(URLS, f.fn).code(1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ code: "unreachable", status: 0 });
  });

  it("handles a non-JSON error page and a non-JSON 200", async () => {
    localStorage.setItem("devolution.gameId.v1", "g1");
    const f = fakeFetch(
      new Response("<html>Bad gateway</html>", { status: 502 }),
      new Response("<html>index</html>", { status: 200 }),
    );
    const api = new HttpGameApi(URLS, f.fn);
    await expect(api.code(1)).rejects.toMatchObject({ code: "http_error", status: 502 });
    await expect(api.code(1)).rejects.toMatchObject({ code: "bad_response", status: 502 });
  });

  it("refuses actions before a game exists", async () => {
    const f = fakeFetch();
    await expect(new HttpGameApi(URLS, f.fn).code(1)).rejects.toMatchObject({ status: 404 });
  });

  it("caches the catalog and shows the cache when catalog is down", async () => {
    const live = { ...DEFAULT_CATALOG, stages: DEFAULT_CATALOG.stages.slice(0, 2) };
    const f = fakeFetch(json(200, live), new TypeError("Failed to fetch"));
    const api = new HttpGameApi(URLS, f.fn);
    expect(await api.getCatalog()).toEqual({ catalog: live, offline: false });
    expect(await api.getCatalog()).toEqual({ catalog: live, offline: true });
    expect(f.calls.map((c) => c.url)).toEqual(["http://cat/catalog", "http://cat/catalog"]);
  });

  it("falls back to the built-in catalog when there is no cache", async () => {
    const f = fakeFetch(json(503, { error: "db_unavailable", message: "Waking up." }));
    expect(await new HttpGameApi(URLS, f.fn).getCatalog()).toEqual({
      catalog: DEFAULT_CATALOG,
      offline: true,
    });
  });

  it("forgets the game on reset", async () => {
    localStorage.setItem("devolution.gameId.v1", "g1");
    new HttpGameApi(URLS, fakeFetch().fn).reset();
    expect(localStorage.getItem("devolution.gameId.v1")).toBeNull();
  });
});
