import { describe, expect, it } from "vitest";
import { appName, nextNameRoll } from "./appNames";
import { DEFAULT_CONTENT as C } from "./content";
import type { AppSpec, Save } from "./model";
import { xpFor } from "./rules";
import * as T from "./tycoon";

describe("appName", () => {
  it("is deterministic for the same seed, genre, topic and roll", () => {
    expect(appName("spreadsheet", "finance", 42, 3)).toBe(appName("spreadsheet", "finance", 42, 3));
  });

  it("gives every genre and topic pair in the content a short, non-empty name", () => {
    for (const g of C.genres)
      for (const t of C.topics)
        for (let roll = 0; roll < 20; roll++) {
          const name = appName(g.id, t.id, 7, roll);
          expect(name.trim().length).toBeGreaterThan(0);
          expect(name.length).toBeLessThanOrEqual(40);
          expect(name).not.toContain("$");
        }
  });

  it("rerolls to different names", () => {
    const names = new Set(
      Array.from({ length: 30 }, (_, i) => appName("video-game", "esports", 1, i)),
    );
    expect(names.size).toBeGreaterThan(10);
  });

  it("never rerolls to the same name twice in a row", () => {
    let roll = 0;
    for (let i = 0; i < 50; i++) {
      const next = nextNameRoll("spreadsheet", "finance", 99, roll);
      expect(appName("spreadsheet", "finance", 99, next)).not.toBe(
        appName("spreadsheet", "finance", 99, roll),
      );
      roll = next;
    }
  });

  it("still names apps of unknown (modded) genres and topics", () => {
    expect(appName("mystery-genre", "mystery-topic", 1).length).toBeGreaterThan(0);
  });
});

describe("startApp names", () => {
  const save = (): Save => ({
    ...T.newGame("g1", 123, C),
    xp: xpFor(C, C.balance.apps.small.level),
    cash: 1e9,
  });
  const spec: AppSpec = {
    size: "small",
    genre: "word-processor",
    topic: "education",
    platforms: ["windows"],
    features: [],
    model: "paid",
    sequel_of: null,
  };

  it("keeps a name the player typed", () => {
    const s = T.startApp(C, save(), spec, "  My App  ");
    expect(s.projects.at(-1)?.name).toBe("My App");
  });

  it("falls back to a generated name instead of Untitled App", () => {
    const a = T.startApp(C, save(), spec, " ");
    const b = T.startApp(C, save(), spec, "");
    const name = a.projects.at(-1)?.name;
    expect(name).toBeTruthy();
    expect(name).not.toBe("Untitled App");
    expect(b.projects.at(-1)?.name).toBe(name);
  });
});
