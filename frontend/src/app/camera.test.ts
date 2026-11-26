import { describe, expect, it } from "vitest";
import { SAFE_W, SCENE_H, SCENE_W, contentBox } from "../scene/layout";
import { PAN_MAX, compactCamera, desktopCamera } from "./camera";

const laptop = { w: 1440, h: 820 };

describe("desktopCamera", () => {
  it("uses the smallest scale that covers the window above the taskbar", () => {
    for (let stage = 1; stage <= 5; stage++) {
      const c = desktopCamera(laptop, stage, true, []);
      expect(c.scale).toBeLessThan(laptop.w / SCENE_W + 0.01 + (laptop.h - 60) / SCENE_H);
      expect(SCENE_W * c.scale).toBeGreaterThanOrEqual(laptop.w);
      expect(c.offset.x).toBeLessThanOrEqual(0);
      expect(c.offset.y).toBeLessThanOrEqual(0);
      expect(c.offset.x + SCENE_W * c.scale).toBeGreaterThanOrEqual(laptop.w);
    }
  });

  it("keeps the founder's desk above the bottom windows", () => {
    const c = desktopCamera(laptop, 2, true, []);
    const box = contentBox(2);
    const bottomUi = (30 + 93 + 6) * c.ui;
    expect(c.offset.y + box.y1 * c.scale).toBeLessThanOrEqual(laptop.h - bottomUi + c.scale * 6);
  });

  it("never pans past the scene's edges", () => {
    const c = desktopCamera(laptop, 5, true, []);
    expect(c.pan!.y).toBeGreaterThanOrEqual(0);
    expect(c.offset.y + c.pan!.y).toBeLessThanOrEqual(0);
    expect(c.pan!.y).toBeLessThanOrEqual(PAN_MAX * c.scale + 1);
  });

  it("uses the bigger UI scale on big screens", () => {
    expect(desktopCamera({ w: 2560, h: 1440 }, 1, true, []).ui).toBe(3);
    expect(desktopCamera(laptop, 1, true, []).ui).toBe(2);
  });
});

describe("compactCamera", () => {
  it("fits the safe area to the phone's width", () => {
    // Never below 1×, even when the safe area is wider than the phone.
    expect(compactCamera(390).scale).toBe(Math.max(1, Math.floor(390 / SAFE_W)));
    const c = compactCamera(900);
    expect(c.scale).toBe(Math.floor(900 / SAFE_W));
    expect(c.height).toBe(SCENE_H * c.scale);
  });
});
