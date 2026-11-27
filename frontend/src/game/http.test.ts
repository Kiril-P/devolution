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
  it("says so when a save is too big for the server, and keeps it locally", async () => {
    const save = newGame("g1", 5, C);
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) =>
      init.method === "PUT"
        ? json(413, { error: "payload_too_large", message: "big" })
        : json(201, { id: "g1", revision: 1, save }),
    );
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    await api.load(C);
    const r = await api.persist({ ...save, cash: 9 });
    expect(r).toMatchObject({ ok: false, reason: "offline" });
    if (!r.ok) expect(r.message).toMatch(/too big/);
    expect(api.backup(C)?.cash).toBe(9);
  });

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
    localStorage.setItem("devolution.v3.backup", JSON.stringify({ revision: 1, save: backup }));
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) =>
      init.method === "PUT"
        ? json(200, { id: "g1", revision: 2 })
        : json(200, { id: "g1", revision: 1, save: server }),
    );
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect((await api.load(C)).day).toBe(40);
  });

  it("sends a backup made while paused (same day, one more hire)", async () => {
    const server = newGame("g1", 5, C);
    const backup = { ...server, paused: true, staff: { intern: 1 } };
    localStorage.setItem("devolution.v3.gameId", "g1");
    localStorage.setItem("devolution.v3.backup", JSON.stringify({ revision: 1, save: backup }));
    const puts: number[] = [];
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
      if (init.method !== "PUT") return json(200, { id: "g1", revision: 1, save: server });
      puts.push(JSON.parse(String(init.body)).revision);
      return json(200, { id: "g1", revision: 2 });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect((await api.load(C)).staff).toEqual({ intern: 1 });
    expect(puts).toEqual([1]);
  });

  it("keeps an unsent backup when the server can't be reached to take it", async () => {
    const server = newGame("g1", 5, C);
    const backup = { ...server, day: 9 };
    localStorage.setItem("devolution.v3.gameId", "g1");
    localStorage.setItem("devolution.v3.backup", JSON.stringify({ revision: 1, save: backup }));
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
      if (init.method === "PUT") throw new TypeError("network");
      return json(200, { id: "g1", revision: 1, save: server });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect((await api.load(C)).day).toBe(9);
  });

  it("drops a backup built on an older revision (another tab saved since)", async () => {
    const server = { ...newGame("g1", 5, C), day: 20 };
    const backup = { ...server, day: 30 };
    localStorage.setItem("devolution.v3.gameId", "g1");
    localStorage.setItem("devolution.v3.backup", JSON.stringify({ revision: 7, save: backup }));
    const fetcher = vi.fn(async () => json(200, { id: "g1", revision: 8, save: server }));
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    expect((await api.load(C)).day).toBe(20);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("sends work from an offline start on the backup's own revision", async () => {
    const save = newGame("g1", 5, C);
    localStorage.setItem("devolution.v3.backup", JSON.stringify({ revision: 7, save }));
    const puts: number[] = [];
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
      puts.push(JSON.parse(String(init.body)).revision);
      return json(409, { error: "stale_revision", message: "x", revision: 8, save });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    api.backup(C);
    const r = await api.persist({ ...save, day: 3 });
    expect(puts).toEqual([7]);
    expect(r).toMatchObject({ ok: false, reason: "stale" });
  });

  it("treats a regular save that timed out but landed as its own, not another tab's", async () => {
    const start = newGame("g1", 5, C);
    let stored = { revision: 1, save: start as unknown };
    let drop = true;
    const fetcher = vi.fn(async (_url: string, init: RequestInit = {}) => {
      if (init.method === "POST") return json(201, { id: "g1", ...stored });
      const body = JSON.parse(String(init.body ?? "{}"));
      if (body.revision !== stored.revision)
        return json(409, { error: "stale_revision", message: "x", ...stored });
      stored = { revision: stored.revision + 1, save: body.save };
      if (drop) {
        drop = false;
        throw new TypeError("timed out after the server stored it");
      }
      return json(200, { id: "g1", revision: stored.revision });
    });
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    await api.load(C);
    expect(await api.persist({ ...start, day: 2 })).toMatchObject({ reason: "offline" });
    expect(await api.persist({ ...start, day: 4 })).toEqual({ ok: true });
    expect(stored.revision).toBe(3);
  });

  it("writes nothing after reset, so a reload starts a new game", async () => {
    const save = newGame("g1", 5, C);
    const fetcher = vi.fn(async () => json(201, { id: "g1", revision: 1, save }));
    const api = new HttpTycoonApi(config, fetcher as unknown as typeof fetch);
    await api.load(C);
    api.reset();
    api.persistNow({ ...save, day: 3 });
    expect(await api.persist({ ...save, day: 4 })).toEqual({ ok: true });
    expect(localStorage.getItem("devolution.v3.backup")).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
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

  it("doesn't overwrite a save another tab wrote, and loads it instead", async () => {
    const api = new LocalTycoonApi(C);
    const s = await api.load(C);
    const other = { ...s, cash: 4242 };
    localStorage.setItem(LOCAL_KEY, JSON.stringify(other));
    window.dispatchEvent(
      new StorageEvent("storage", { key: LOCAL_KEY, newValue: JSON.stringify(other) }),
    );
    api.persistNow({ ...s, cash: 1 });
    const r = await api.persist({ ...s, cash: 1 });
    expect(r).toMatchObject({ ok: false, reason: "stale" });
    if (!r.ok && r.reason === "stale") expect(r.save.cash).toBe(4242);
    expect(JSON.parse(localStorage.getItem(LOCAL_KEY)!).cash).toBe(4242);
    expect(await api.persist({ ...other, cash: 5 })).toEqual({ ok: true });
  });

  it("writes nothing after reset", async () => {
    const api = new LocalTycoonApi(C);
    const s = await api.load(C);
    api.reset();
    api.persistNow(s);
    await api.persist(s);
    expect(localStorage.getItem(LOCAL_KEY)).toBeNull();
  });

  it("drops saves from older builds and fills new fields", () => {
    expect(normalizeSave({ stage: 1, cash: 5 }, C)).toBeNull();
    const old = { ...newGame("x", 1, C) } as Record<string, unknown>;
    delete old.known_pairs;
    expect(normalizeSave(old, C)?.known_pairs).toEqual([]);
  });

  it("turns the old focused project into High priority and the rest into Normal", () => {
    const base = newGame("g1", 1, C);
    const bare = (id: string) => ({
      id,
      kind: "app",
      name: id,
      loc: 10,
      done: 0,
      bugs: 0,
      fixed: 0,
      start_day: 0,
      locked_until: 0,
      contract: null,
      app: null,
    });
    const old = {
      ...base,
      focus: "p2",
      projects: [bare("p1"), bare("p2"), { ...bare("p3"), priority: 0 }],
    };
    const s = normalizeSave(old, C)!;
    expect(s.projects.map((p) => p.priority)).toEqual([2, 3, 0]);
    expect(s.focus).toBeNull();
  });
});
