// @vitest-environment jsdom
// Issue #119: the track record in the Stats window.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { publish } from "../game/apps";
import { DEFAULT_CONTENT as C } from "../game/content";
import type { AppSpec, Save } from "../game/model";
import * as T from "../game/tycoon";
import { TrackRecord } from "./TrackRecord";

afterEach(cleanup);

const spec = (over: Partial<AppSpec>): AppSpec => ({
  size: "small",
  genre: "word-processor",
  topic: "education",
  platforms: ["windows"],
  features: [],
  model: "paid",
  sequel_of: null,
  ...over,
});

describe("TrackRecord", () => {
  it("says contracts paid for everything before the first app", () => {
    const s = T.newGame("g1", 1, C);
    render(<TrackRecord content={C} save={s} />);
    expect(screen.getByText(/No apps shipped yet/)).toBeTruthy();
    expect(screen.getByText("Contracts")).toBeTruthy();
  });

  it("shows where the money came from, the best apps and each genre", () => {
    const base = T.newGame("g1", 1, C);
    const s: Save = {
      ...base,
      apps: [
        { ...publish(C, base, "a1", "Typo", spec({}), 0), earned: 3000 },
        {
          ...publish(C, base, "a2", "Ledger", spec({ genre: "spreadsheet", model: "ads" }), 0),
          earned: 1000,
        },
      ],
      stats: { ...base.stats, earned: 8000, contracts_done: 2 },
    };
    render(<TrackRecord content={C} save={s} />);
    expect(screen.getByText("Contracts (2 delivered, avg $2,000)")).toBeTruthy();
    expect(screen.getByText("Typo")).toBeTruthy();
    expect(screen.getByText("Ledger")).toBeTruthy();
    expect(screen.getByRole("rowheader", { name: "Word Processor" })).toBeTruthy();
    expect(screen.getByText(/Best combo: Word Processor × Education/)).toBeTruthy();
  });
});
