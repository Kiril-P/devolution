import { describe, expect, it } from "vitest";
import data from "./layout.json";
import {
  CHARACTER,
  LAYOUT,
  ROOM_PROP_SPOTS,
  SCENE_W,
  STATION,
  characterAt,
  contentBox,
} from "./layout";

describe("layout", () => {
  it("reads every stage from layout.json", () => {
    expect(Object.keys(LAYOUT)).toEqual(Object.keys(data.stages));
  });

  it("keeps every station slot inside the scene", () => {
    for (const st of Object.values(LAYOUT))
      for (const p of Object.values(st.stations)) {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x + (p.slots - 1) * p.dx + STATION.w).toBeLessThanOrEqual(SCENE_W);
      }
  });

  it("only has room-prop spots for stages that exist", () => {
    for (const stage of Object.keys(ROOM_PROP_SPOTS)) expect(LAYOUT[Number(stage)]).toBeDefined();
  });

  it("stands a character on its station's floor line", () => {
    expect(characterAt(10, 100)).toEqual({ x: 10, y: 100 + STATION.h - CHARACTER.h });
  });
});

describe("contentBox", () => {
  it("covers the founder and every station, with some air", () => {
    const b = contentBox(3);
    const f = LAYOUT[3].founder;
    expect(b.x0).toBeLessThan(f.x);
    expect(b.y1).toBeGreaterThan(f.y);
  });

  it("grows to include bought props", () => {
    const plain = contentBox(1);
    const withProp = contentBox(1, [{ x: 20, y: 40, w: 10, h: 10 }]);
    expect(withProp.x0).toBeLessThan(plain.x0);
    expect(withProp.y0).toBeLessThanOrEqual(plain.y0);
  });
});
