// @vitest-environment jsdom
// Issue #65: the stage fanfare respects mute. Runs AudioEngine.play with its mute guard in
// place, against a stand-in AudioContext that records which audio nodes get created.

import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioEngine } from "./engine";
import { createMuteStore } from "./prefs";

/** Any property is another stub and any call is recorded: enough to run the node graphs. */
function stub(calls: string[], name = "ctx"): unknown {
  const fixed: Record<PropertyKey, unknown> = {
    state: "running",
    currentTime: 1,
    sampleRate: 44_100,
    then: undefined, // not a promise
    [Symbol.toPrimitive]: () => 0,
    [Symbol.iterator]: undefined,
  };
  return new Proxy(function () {}, {
    get: (_t, key) => (key in fixed ? fixed[key] : stub(calls, String(key))),
    set: () => true,
    apply: () => {
      calls.push(name);
      return stub(calls, `${name}()`);
    },
    construct: () => stub(calls) as object,
  });
}

function engineWith(calls: string[]) {
  vi.stubGlobal("AudioContext", stub(calls));
  vi.stubGlobal("AudioNode", class {});
  const engine = new AudioEngine(createMuteStore(null));
  window.dispatchEvent(new Event("pointerdown")); // the first gesture creates the context
  return engine;
}

const sources = (calls: string[]) =>
  calls.filter((c) => c === "createOscillator" || c === "createBufferSource").length;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("stage fanfare and mute", () => {
  it("makes sound when not muted", () => {
    const calls: string[] = [];
    const engine = engineWith(calls);
    calls.length = 0;
    engine.play("stage");
    expect(sources(calls)).toBeGreaterThan(0);
  });

  it("makes no sound while muted", () => {
    const calls: string[] = [];
    const engine = engineWith(calls);
    engine.setMuted(true);
    calls.length = 0;
    engine.play("stage");
    expect(sources(calls)).toBe(0);
  });
});

describe("boot screen theme and mute", () => {
  it("tries to start before any gesture (a suspended context resumes on the first one)", () => {
    const calls: string[] = [];
    vi.stubGlobal("AudioContext", stub(calls));
    vi.stubGlobal("AudioNode", class {});
    const engine = new AudioEngine(createMuteStore(null));
    engine.setBoot(true);
    expect(engine.state().unlocked).toBe(true);
    expect(sources(calls)).toBeGreaterThan(0);
  });

  it("stays silent while muted: no audio until a gesture, and none then", () => {
    const calls: string[] = [];
    vi.stubGlobal("AudioContext", stub(calls));
    vi.stubGlobal("AudioNode", class {});
    const store = createMuteStore(null);
    store.set(true);
    const engine = new AudioEngine(store);
    engine.setBoot(true);
    expect(engine.state().unlocked).toBe(false);
    expect(calls).toEqual([]);
  });
});
