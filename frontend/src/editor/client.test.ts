import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogClient, CatalogError, readAdminKey, saveAdminKey } from "./client";

function reply(status: number, body?: unknown) {
  return { status, ok: status >= 200 && status < 300, json: async () => body } as Response;
}

afterEach(() => vi.unstubAllGlobals());

describe("CatalogClient", () => {
  it("lists one kind without an admin key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200, [{ id: "intern" }]));
    vi.stubGlobal("fetch", fetchMock);
    expect(await new CatalogClient("http://cat").list("role")).toEqual([{ id: "intern" }]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://cat/definitions/role");
    expect(init.method).toBe("GET");
    expect(init.headers).toEqual({});
  });

  it("sends writes as JSON with X-Admin-Key and an encoded id in the path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(200, {}));
    vi.stubGlobal("fetch", fetchMock);
    await new CatalogClient("http://cat").update("upgrade", "a/b", { id: "a/b" }, "k1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://cat/definitions/upgrade/a%2Fb");
    expect(init.method).toBe("PUT");
    expect(init.headers).toEqual({ "Content-Type": "application/json", "X-Admin-Key": "k1" });
    expect(JSON.parse(init.body)).toEqual({ id: "a/b" });
  });

  it("creates with POST to the kind", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(201, { id: "x1" }));
    vi.stubGlobal("fetch", fetchMock);
    await new CatalogClient("http://cat").create("genre", { id: "x1" }, "k");
    const [url, init] = fetchMock.mock.calls[0];
    expect([url, init.method]).toEqual(["http://cat/definitions/genre", "POST"]);
  });

  it("returns null for 204 deletes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(204));
    vi.stubGlobal("fetch", fetchMock);
    expect(await new CatalogClient("http://cat").remove("rival", "x", "k")).toBeNull();
    expect(fetchMock.mock.calls[0][0]).toBe("http://cat/definitions/rival/x");
    expect(fetchMock.mock.calls[0][1].method).toBe("DELETE");
  });

  it("turns the spec §3 error body into a CatalogError", async () => {
    const body = { error: "validation_error", message: "lps must be a number >= 0." };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply(422, body)));
    const err = await new CatalogClient("http://cat").create("role", {}, "k").catch((e) => e);
    expect(err).toBeInstanceOf(CatalogError);
    expect(err).toMatchObject({ code: "validation_error", status: 422, message: body.message });
  });

  it("copes with an error that has no JSON body", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue({ status: 502, ok: false, json: () => Promise.reject(new Error()) }),
    );
    const err = await new CatalogClient("http://cat").list("role").catch((e) => e);
    expect(err).toMatchObject({ code: "http_error", status: 502 });
  });

  it("reports offline when the request fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    const err = await new CatalogClient("http://cat").list("role").catch((e) => e);
    expect(err).toMatchObject({ code: "offline", status: 0 });
  });
});

describe("admin key storage", () => {
  it("keeps the key in sessionStorage and clears it", () => {
    const data = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    });
    expect(readAdminKey()).toBe("");
    saveAdminKey("secret");
    expect(readAdminKey()).toBe("secret");
    saveAdminKey("");
    expect(readAdminKey()).toBe("");
  });

  it("works without storage", () => {
    vi.stubGlobal("sessionStorage", undefined);
    expect(readAdminKey()).toBe("");
    expect(() => saveAdminKey("x")).not.toThrow();
  });
});
