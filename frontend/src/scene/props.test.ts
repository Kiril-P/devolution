import { describe, expect, it } from "vitest";
import { stateWith } from "../test/states";
import { LAYOUT, ROOM_PROP_SPOTS, STATION } from "./layout";
import { deskProps, hasTv, propArt, propRects, purchaseRect, roomProps } from "./props";

describe("roomProps", () => {
  it("hangs the TV once someone works remotely", () => {
    expect(hasTv(stateWith(1))).toBe(false);
    const s = stateWith(1, { intern: 1 });
    expect(hasTv(s)).toBe(true);
    expect(roomProps(s).map((r) => r.id)).toContain("tv");
  });

  it("places room upgrades at the stage's spot", () => {
    const s = stateWith(4, {}, ["invoice-template", "ci-pipeline", "kubernetes"]);
    const placed = Object.fromEntries(roomProps(s).map((r) => [r.id, r]));
    expect(placed["invoice-template"]).toMatchObject(ROOM_PROP_SPOTS[4].invoice!);
    expect(placed["kubernetes"]).toMatchObject(ROOM_PROP_SPOTS[4].rack!);
  });

  it("skips props a stage has no spot for", () => {
    const s = stateWith(1, {}, ["four-day-week"]); // the calendar only hangs in stage 5
    expect(roomProps(s).map((r) => r.id)).not.toContain("four-day-week");
  });
});

describe("purchaseRect", () => {
  it("points at the newest station for a hire with a desk", () => {
    const s = stateWith(2, { intern: 2 });
    const row = LAYOUT[2].stations.intern;
    expect(purchaseRect({ kind: "hire", id: "intern", n: 1 }, s)).toEqual({
      x: row.x + row.dx,
      y: row.y,
      w: STATION.w,
      h: STATION.h,
    });
  });

  it("points at the TV for a remote hire", () => {
    const s = stateWith(1, { intern: 1 });
    const tv = roomProps(s).find((r) => r.id === "tv")!;
    expect(purchaseRect({ kind: "hire", id: "intern", n: 1 }, s)).toMatchObject({
      x: tv.x,
      y: tv.y,
    });
  });

  it("points at a desk prop relative to the founder", () => {
    const s = stateWith(1, {}, ["mech-keyboard"]);
    const a = propArt("mech-keyboard")!;
    const f = LAYOUT[1].founder;
    expect(purchaseRect({ kind: "upgrade", id: "mech-keyboard", n: 1 }, s)).toEqual({
      x: f.x + (a.x ?? 0),
      y: f.y + (a.y ?? 0),
      w: a.w,
      h: a.h,
    });
  });

  it("is null before anything is bought", () => {
    expect(purchaseRect(null, stateWith(1))).toBeNull();
  });
});

describe("propRects", () => {
  it("covers room and desk props, for the camera", () => {
    const s = stateWith(1, { intern: 1 }, ["mech-keyboard", "invoice-template"]);
    expect(propRects(s)).toHaveLength(
      roomProps(s).length + deskProps(s, "under").length + deskProps(s, "over").length,
    );
  });
});
