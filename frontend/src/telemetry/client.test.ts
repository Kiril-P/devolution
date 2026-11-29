// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { IDLE_AFTER_MS, Telemetry, buildId, setTelemetry, track } from "./client";

type Call = { url: string; init: RequestInit };

function setup(status = 202) {
  const calls: Call[] = [];
  let now = 1_000_000;
  let visible = true;
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  const t = new Telemetry({
    url: "https://prog.example",
    fetcher,
    now: () => now,
    visible: () => visible,
  });
  return {
    t,
    calls,
    body: (i: number) => JSON.parse(String(calls[i].init.body)),
    advance: (ms: number) => (now += ms),
    hide: () => (visible = false),
  };
}

afterEach(() => setTelemetry(null));

describe("Telemetry", () => {
  it("does nothing before start", () => {
    const { t, calls } = setup();
    t.track("window_opened", { window: "jobs" });
    t.flush();
    expect(calls).toHaveLength(0);
  });

  it("sends a session_start and later events in one batch, with their age", () => {
    const { t, calls, body, advance } = setup();
    t.start("save-1");
    advance(4000);
    t.track("window_opened", { window: "upgrades" });
    advance(1000);
    t.flush();
    expect(calls[0].url).toBe("https://prog.example/telemetry/client");
    const b = body(0);
    expect(b.save_id).toBe("save-1");
    expect(b.session).toBe(t.session);
    expect(b.events.map((e: { type: string }) => e.type)).toEqual([
      "session_start",
      "window_opened",
    ]);
    expect(b.events[1]).toEqual({
      type: "window_opened",
      ms_ago: 1000,
      data: { window: "upgrades" },
    });
    expect(calls[0].init.keepalive).toBe(false);
    t.stop();
  });

  it("names this bundle's build in every batch, 'dev' without VITE_BUILD", () => {
    const { t, body } = setup();
    t.start("save-1");
    t.flush();
    expect(body(0).build).toBe("dev");
    t.stop();

    const calls: Call[] = [];
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(null, { status: 202 });
    }) as unknown as typeof fetch;
    const built = new Telemetry({ url: "https://prog.example", fetcher, build: "1a2b3c4" });
    built.start("save-2");
    built.flush();
    expect(JSON.parse(String(calls[0].init.body)).build).toBe("1a2b3c4");
    built.stop();
  });

  it("only sends build ids the server accepts", () => {
    expect(buildId("1a2b3c4")).toBe("1a2b3c4");
    expect(buildId("v1.2_rc-3")).toBe("v1.2_rc-3");
    for (const bad of [undefined, "", "a b", "x".repeat(41), "<b>", 7]) {
      expect(buildId(bad)).toBe("dev");
    }
  });

  it("splits time into active, idle and hidden", () => {
    const { t, body, advance, hide } = setup();
    t.start("save-1");
    advance(10_000);
    t.tick(); // input at start: active
    advance(IDLE_AFTER_MS);
    t.tick(); // no input for 30 s: idle
    hide();
    advance(20_000);
    t.ping(); // hidden
    t.flush();
    const ping = body(0).events.find((e: { type: string }) => e.type === "session_ping");
    expect(ping.data).toEqual({ active: 10, idle: 30, hidden: 20 });
    t.stop();
  });

  it("ends the session with totals on a keepalive request", () => {
    const { t, calls, body, advance } = setup();
    t.start("save-1");
    advance(5000);
    t.ping();
    advance(5000);
    t.end();
    const end = body(0).events.at(-1);
    expect(end).toMatchObject({ type: "session_end", data: { active: 10, idle: 0, hidden: 0 } });
    expect(calls[0].init.keepalive).toBe(true);
    t.stop();
  });

  it("keeps a batch for the next flush when the server is down", async () => {
    const { t, calls } = setup(503);
    t.start("save-1");
    t.flush();
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 0));
    t.flush();
    expect(calls).toHaveLength(2);
    t.stop();
  });

  it("reports each uncaught error once", () => {
    const { t, body } = setup();
    t.start("save-1");
    const err = () =>
      window.dispatchEvent(
        new ErrorEvent("error", { message: "boom", filename: "a.js", lineno: 3 }),
      );
    err();
    err();
    t.flush();
    const errors = body(0).events.filter((e: { type: string }) => e.type === "client_error");
    expect(errors).toEqual([
      { type: "client_error", ms_ago: 0, data: { message: "boom", where: "a.js:3" } },
    ]);
    t.stop();
  });

  it("track() goes to the current instance only", () => {
    const { t, calls, body } = setup();
    track("window_opened", { window: "x" }); // no instance: ignored
    setTelemetry(t);
    t.start("save-1");
    track("save_problem", { reason: "offline" });
    t.flush();
    expect(calls).toHaveLength(1);
    expect(body(0).events.at(-1)).toMatchObject({
      type: "save_problem",
      data: { reason: "offline" },
    });
  });
});
