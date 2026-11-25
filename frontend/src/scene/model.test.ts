import { describe, expect, it } from "vitest";
import { stateWith } from "../test/states";
import { LAYOUT, STATION } from "./layout";
import { seating, tvLayout } from "./model";
import { propArt } from "./props";

const tv = propArt("tv")!;

describe("seating", () => {
  it("puts supervised staff in their row's slots, in draw order", () => {
    // Stage 3: juniors have desks (home 3), interns too (home 2).
    const { seats } = seating(stateWith(3, { intern: 2, "junior-dev": 1 }));
    expect(seats.map((s) => `${s.tier}:${s.i}`)).toEqual(["intern:0", "intern:1", "junior-dev:0"]);
    expect(seats.map((s) => s.n)).toEqual([0, 1, 2]);
    const row = LAYOUT[3].stations.intern;
    expect(seats[1]).toMatchObject({ x: row.x + row.dx, y: row.y, cy: row.y - 8 });
  });

  it("leaves remote staff out, and tags a full row with +N", () => {
    const { seats, overflow } = seating(stateWith(2, { intern: 6, "junior-dev": 3 }));
    expect(seats.every((s) => s.tier === "intern")).toBe(true); // juniors are remote in stage 2
    const row = LAYOUT[2].stations.intern;
    expect(seats).toHaveLength(row.slots);
    expect(overflow).toEqual([
      {
        tier: "intern",
        extra: 6 - row.slots,
        x: row.x + (row.slots - 1) * row.dx + STATION.w - 14,
        y: row.y + STATION.h - 10,
      },
    ]);
  });

  it("marks who is paid", () => {
    const { seats } = seating(stateWith(3, { intern: 1, "junior-dev": 1 }));
    expect(seats.find((s) => s.tier === "intern")!.paid).toBe(false);
    expect(seats.find((s) => s.tier === "junior-dev")!.paid).toBe(true);
  });
});

describe("tvLayout", () => {
  const noLarge = () => false;

  it("is empty when nobody works remotely", () => {
    const l = tvLayout(tv, 0, 0, stateWith(2, { intern: 2 }), noLarge);
    expect(l.tiles).toEqual([]);
    expect(l.more).toBeNull();
  });

  it("gives one small tile per remote hire, centred in the screen", () => {
    const l = tvLayout(tv, 100, 50, stateWith(1, { intern: 3 }), noLarge);
    expect(l.tile).toBe(10);
    expect(l.tiles).toHaveLength(3);
    // Tiles 11 px apart on one row, the row centred in the screen.
    expect(l.tiles[1].x - l.tiles[0].x).toBe(11);
    const left = l.tiles[0].x - l.screen.x;
    const right = l.screen.x + l.screen.w - (l.tiles[2].x + 10);
    expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
  });

  it("shows big faces for one or two people when the art exists", () => {
    const l = tvLayout(tv, 0, 0, stateWith(1, { intern: 2 }), () => true);
    expect(l.big).toBe(true);
    expect(l.tile).toBe(21);
  });

  it("turns the last tile into +N past the screen's capacity", () => {
    const l = tvLayout(tv, 0, 0, stateWith(1, { intern: 9, "junior-dev": 3 }), noLarge);
    const capacity = l.tiles.length + 1;
    expect(l.more!.extra).toBe(12 - (capacity - 1));
    expect(capacity).toBeLessThanOrEqual(8);
  });
});
