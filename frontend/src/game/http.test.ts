// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFakeStorage } from "../test/storage";
import { LocalTycoonApi, LOCAL_KEY, normalizeSave } from "./api";
import { DEFAULT_CONTENT as C } from "./content";
import { HttpTycoonApi } from "./http";
import { newGame } from "./tycoon";

const config = { progressionUrl: "http://prog", catalogUrl: "http://cat" };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  installFakeStorage();
});

describe("HttpTycoonApi", () => {
  it("loads content from catalog and falls back to the bundled copy", async () => {
    const ok = new HttpTycoonApi(
      config,
      vi.fn(async () => json(200, C)) as unknown as typeof fetch,
    );
    expect((await ok.loadContent()).offline).toBe(false);
    const down = new HttpTycoonApi(
      config,
      vi.fn(async () => {
        throw new TypeError("network");
      }) as unknown as typeof fetch,
    );
    const r = await down.loadContent();
    expect(r.offline).toBe(true);
    expect(r.content.roles.length).toBe(C.roles.length);
  });

  it("creates a game, remembers its id and sends the revision back", async () => {
    const save = newGame("g1", 5, C);
    const calls: { url: string; method: string; body?: string }[] = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? "GET", body: init.body as string });
      if (init.method === "POST") return json(201, { id: "g1", revision: 1, save });
      if (init.method === "PUT") return json(200, { id: "g1", revision: 2 });
      return json(200, { id: "g1", revision: 2, save });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect((await api.load(C)).id).toBe("g1");
    expect(calls[0].method).toBe("POST"); // no id remembered yet
    expect(localStorage.getItem("devolution.v3.gameId")).toBe("g1");
    expect(await api.persist({ ...save, cash: 10 })).toEqual({ ok: true });
    const put = calls.find((c) => c.method === "PUT")!;
    expect(put.url).toBe("http://prog/saves/g1");
    expect(JSON.parse(put.body!).revision).toBe(1);
    // The next load reads the remembered game.
    await api.load(C);
    expect(calls.at(-1)!.url).toBe("http://prog/saves/g1");
  });

  it("rolls back to the server's copy when a save is rejected", async () => {
    const stored = newGame("g1", 5, C);
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) =>
      init.method === "PUT"
        ? json(422, {
            error: "rejected_save",
            message: "no",
            problems: ["cash: too much"],
            revision: 3,
            save: stored,
          })
        : json(201, { id: "g1", revision: 1, save: stored }),
    );
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    await api.load(C);
    const r = await api.persist({ ...stored, cash: 1e12 });
    expect(r.ok).toBe(false);
    if (!r.ok && r.reason === "rejected") {
      expect(r.save.cash).toBe(C.balance.start_cash);
      expect(r.message).toMatch(/cash: too much/);
    } else throw new Error("expected a rejection");
  });

  it("keeps playing locally when the server is unreachable", async () => {
    const save = newGame("g1", 5, C);
    let up = true;
    const fetcher = vi.fn(async () => {
      if (!up) throw new TypeError("network");
      return json(201, { id: "g1", revision: 1, save });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    await api.load(C);
    up = false;
    const r = await api.persist({ ...save, cash: 99 });
    expect(r).toMatchObject({ ok: false, reason: "offline" });
    expect(api.backup(C)?.cash).toBe(99);
  });
});

describe("HttpTycoonApi saving", () => {
  it("treats a 409 for its own earlier save as a catch-up, not another tab", async () => {
    const start = newGame("g1", 5, C);
    const hidden = { ...start, day: 3, cash: 2100 };
    let stored = { revision: 1, save: start as unknown };
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
      if (init.method === "POST") return json(201, { id: "g1", ...stored });
      const body = JSON.parse(String(init.body ?? "{}"));
      if (body.revision !== stored.revision)
        return json(409, { error: "stale_revision", message: "x", ...stored });
      stored = { revision: stored.revision + 1, save: body.save };
      return json(200, { id: "g1", revision: stored.revision });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    await api.load(C);
    api.persistNow(hidden); // the tab is hidden: fire and forget
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(stored.revision).toBe(2);
    const r = await api.persist({ ...hidden, day: 5 });
    expect(r).toEqual({ ok: true });
    expect(stored.revision).toBe(3);
  });

  it("learns the revision before saving a game started from the backup", async () => {
    const save = newGame("g1", 5, C);
    const puts: number[] = [];
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
      if (init.method === "PUT") {
        puts.push(JSON.parse(String(init.body)).revision);
        return json(200, { id: "g1", revision: 8 });
      }
      return json(200, { id: "g1", revision: 7, save });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect(await api.persist(save)).toEqual({ ok: true });
    expect(puts).toEqual([7]);
  });

  it("offers a newer local backup to the server on load", async () => {
    const server = newGame("g1", 5, C);
    const backup = { ...server, day: 40, cash: 3000 };
    localStorage.setItem("devolution.v3.gameId", "g1");
    localStorage.setItem("devolution.v3.backup", JSON.stringify(backup));
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) =>
      init.method === "PUT"
        ? json(200, { id: "g1", revision: 2 })
        : json(200, { id: "g1", revision: 1, save: server }),
    );
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect((await api.load(C)).day).toBe(40);
  });
});

describe("LocalTycoonApi", () => {
  it("starts a new game, saves it and reads it back", async () => {
    const api = new LocalTycoonApi(C);
    const s = await api.load(C);
    expect(s.day).toBe(0);
    await api.persist({ ...s, cash: 7 });
    expect((await api.load(C)).cash).toBe(7);
    api.reset();
    expect(localStorage.getItem(LOCAL_KEY)).toBeNull();
  });

  it("drops saves from older builds and fills new fields", () => {
    expect(normalizeSave({ stage: 1, cash: 5 }, C)).toBeNull();
    const old = { ...newGame("x", 1, C) } as Record<string, unknown>;
    delete old.known_pairs;
    expect(normalizeSave(old, C)?.known_pairs).toEqual([]);
  });
});
