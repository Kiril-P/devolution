import { describe, expect, it } from "vitest";
import { AudioEngine } from "./engine";
import { createMuteStore } from "./prefs";
import { audio } from "./index";

describe("without Web Audio (SSR, tests)", () => {
  it("turns every call into a safe no-op", () => {
    expect(() => {
      audio.play("click", { mech: true });
      audio.play("stage");
      audio.setStage(3);
      audio.setQuiet(true);
      audio.setQuiet(false);
      audio.setVolume(2);
    }).not.toThrow();
    expect(audio.getVolume()).toBe(1);
    expect(audio.state().available).toBe(false);
    expect(audio.state().stage).toBe(3);
  });

  it("still tracks the mute preference", () => {
    const engine = new AudioEngine(createMuteStore(null));
    expect(engine.isMuted()).toBe(false);
    engine.setMuted(true);
    expect(engine.isMuted()).toBe(true);
  });
});
