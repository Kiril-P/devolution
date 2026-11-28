import { describe, expect, it } from "vitest";
import { FOUNDER_DESK, LAYOUT, SAFE_W, SCENE_H, SCENE_W, contentBox } from "../scene/layout";
import { LEFT_UI, PAN_MAX, SIDE_UI, compactCamera, desktopCamera } from "./camera";

const laptop = { w: 1440, h: 820 };

describe("desktopCamera", () => {
  it("uses the smallest scale that covers the window above the taskbar", () => {
    for (let stage = 1; stage <= 5; stage++) {
      const c = desktopCamera(laptop, stage, true, []);
      expect(c.scale).toBeLessThan(laptop.w / SCENE_W + 0.01 + (laptop.h - 60) / SCENE_H);
      expect(SCENE_W * c.scale).toBeGreaterThanOrEqual(laptop.w);
      // The room may slide under the side windows to keep the desk in view, never further.
      expect(c.offset.x).toBeLessThanOrEqual(LEFT_UI * c.ui);
      expect(c.offset.y).toBeLessThanOrEqual(0);
      expect(c.offset.x + SCENE_W * c.scale).toBeGreaterThanOrEqual(laptop.w - SIDE_UI * c.ui);
      const closed = desktopCamera(laptop, stage, false, []);
      expect(closed.offset.x + SCENE_W * closed.scale).toBeGreaterThanOrEqual(laptop.w);
    }
  });

  it("keeps the founder's desk above the taskbar", () => {
    const c = desktopCamera(laptop, 2, true, []);
    const box = contentBox(2);
    expect(c.offset.y + box.y1 * c.scale).toBeLessThanOrEqual(laptop.h - 30 * c.ui + c.scale * 6);
  });

  it("centres the room between the side windows", () => {
    const wide = { w: 1920, h: 900 };
    const closed = desktopCamera(wide, 3, false, []);
    const open = desktopCamera(wide, 3, true, []);
    expect(open.offset.x).toBeLessThanOrEqual(closed.offset.x);
  });

  it("centres the room in the whole window when every window is hidden", () => {
    const wide = { w: 1920, h: 900 };
    for (const stage of [1, 3, 5]) {
      const box = contentBox(stage);
      const mid = (c: ReturnType<typeof desktopCamera>) =>
        c.offset.x + ((box.x0 + box.x1) / 2) * c.scale;
      const chill = desktopCamera(wide, stage, false, [], false);
      const withProjects = desktopCamera(wide, stage, false, []);
      // Closer to the middle of the screen than with the projects window on the left.
      expect(Math.abs(mid(chill) - wide.w / 2)).toBeLessThanOrEqual(
        Math.abs(mid(withProjects) - wide.w / 2),
      );
      expect(chill.scale).toBe(withProjects.scale);
    }
  });

  it("keeps the founder's desk between the windows", () => {
    for (const vp of [laptop, { w: 1280, h: 720 }, { w: 1440, h: 900 }])
      for (const stage of [1, 2, 3, 4, 5]) {
        const c = desktopCamera(vp, stage, true, []);
        const f = LAYOUT[stage].founder;
        const right = c.offset.x + (f.x + FOUNDER_DESK.w) * c.scale;
        expect(right).toBeLessThanOrEqual(vp.w - SIDE_UI * c.ui + 1);
        expect(c.offset.x + f.x * c.scale).toBeGreaterThanOrEqual(LEFT_UI * c.ui - 1);
      }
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
