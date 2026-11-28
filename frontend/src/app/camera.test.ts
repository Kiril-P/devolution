import { describe, expect, it } from "vitest";
import { FOUNDER_DESK, LAYOUT, SAFE_W, SCENE_H, SCENE_W, contentBox } from "../scene/layout";
import { PAN_MAX, TASKBAR_UI, compactCamera, desktopCamera } from "./camera";

const laptop = { w: 1440, h: 820 };

const screens = [
  laptop,
  { w: 1000, h: 548 },
  { w: 1280, h: 720 },
  { w: 1440, h: 900 },
  { w: 1920, h: 1080 },
  { w: 2560, h: 1440 },
  { w: 1200, h: 1000 },
];

describe("desktopCamera", () => {
  it("uses the smallest scale that covers the window above the taskbar", () => {
    for (let stage = 1; stage <= 5; stage++) {
      const c = desktopCamera(laptop, stage, []);
      expect(c.scale).toBeLessThan(laptop.w / SCENE_W + 0.01 + (laptop.h - 60) / SCENE_H);
      expect(SCENE_W * c.scale).toBeGreaterThanOrEqual(laptop.w);
    }
  });

  it("never leaves a bare edge, even while the room drifts", () => {
    for (const vp of screens)
      for (let stage = 1; stage <= 5; stage++)
        for (const projectsOpen of [true, false]) {
          const c = desktopCamera(vp, stage, [], projectsOpen);
          const bottom = vp.h - TASKBAR_UI * c.ui;
          expect(c.offset.x).toBeLessThanOrEqual(0);
          expect(c.offset.x + SCENE_W * c.scale).toBeGreaterThanOrEqual(vp.w);
          expect(c.offset.y + c.pan!.y).toBeLessThanOrEqual(0);
          expect(c.offset.y + SCENE_H * c.scale).toBeGreaterThanOrEqual(bottom);
        }
  });

  it("keeps the founder's desk on screen and above the taskbar", () => {
    for (const vp of screens)
      for (let stage = 1; stage <= 5; stage++) {
        const c = desktopCamera(vp, stage, []);
        const f = LAYOUT[stage].founder;
        expect(c.offset.x + f.x * c.scale).toBeGreaterThanOrEqual(0);
        expect(c.offset.x + (f.x + FOUNDER_DESK.w) * c.scale).toBeLessThanOrEqual(vp.w);
        const box = contentBox(stage);
        expect(c.offset.y + box.y1 * c.scale).toBeLessThanOrEqual(
          vp.h - TASKBAR_UI * c.ui + c.scale * 6,
        );
      }
  });

  it("centres the room in the whole window when every window is hidden", () => {
    const wide = { w: 1920, h: 900 };
    for (const stage of [1, 3, 5]) {
      const box = contentBox(stage);
      const mid = (c: ReturnType<typeof desktopCamera>) =>
        c.offset.x + ((box.x0 + box.x1) / 2) * c.scale;
      const chill = desktopCamera(wide, stage, [], false);
      const withProjects = desktopCamera(wide, stage, []);
      // Closer to the middle of the screen than with the projects window on the left.
      expect(Math.abs(mid(chill) - wide.w / 2)).toBeLessThanOrEqual(
        Math.abs(mid(withProjects) - wide.w / 2),
      );
      expect(chill.scale).toBe(withProjects.scale);
    }
  });

  it("never pans past the scene's edges", () => {
    const c = desktopCamera(laptop, 5, []);
    expect(c.pan!.y).toBeGreaterThanOrEqual(0);
    expect(c.offset.y + c.pan!.y).toBeLessThanOrEqual(0);
    expect(c.pan!.y).toBeLessThanOrEqual(PAN_MAX * c.scale + 1);
  });

  it("uses the bigger UI scale on big screens", () => {
    expect(desktopCamera({ w: 2560, h: 1440 }, 1, []).ui).toBe(3);
    expect(desktopCamera(laptop, 1, []).ui).toBe(2);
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

  it("covers the width with no side bars", () => {
    for (let width = 320; width <= 900; width += 10) {
      const c = compactCamera(width);
      expect(c.offset.x).toBeLessThanOrEqual(0);
      expect(c.offset.x + SCENE_W * c.scale).toBeGreaterThanOrEqual(width);
    }
  });
});
