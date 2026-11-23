// The camera: where the 480×270 scene sits in the window and at what whole-number
// scale. Pure functions of the viewport and the room, so they are easy to test.

import { SAFE_W, SCENE_H, SCENE_W, SCENIC, contentBox } from "../scene/layout";
import type { propRects } from "../scene/props";

export const COMPACT_MAX = 900;
// Desktop chrome sizes in UI pixels (--px); the camera keeps the stage's content clear of them.
export const HUD_UI = 30;
export const TASKBAR_UI = 30;
export const DOCK_UI = 92;

export interface Camera {
  scale: number;
  ui: number;
  offset: { x: number; y: number };
  /** A slow pan for rooms bigger than the view (screen px; see Scene). */
  pan?: { x: number; y: number };
  height?: number;
}

/**
 * Desktop camera. The room is shown close up: at most about 320×180 of it fills the window
 * (like the target mockup), at a whole-number scale, as long as the stage's content
 * (founder + stations) still fits between the top bar and the windows at the bottom.
 * The content is then centred in that free band.
 */
export function desktopCamera(
  vp: { w: number; h: number },
  stage: number,
  dockOpen: boolean,
  props: ReturnType<typeof propRects>,
  focus: { x: number; y: number; w: number; h: number } | null,
): Camera {
  const ui = vp.w >= 1800 && vp.h >= 1000 ? 3 : 2;
  const top = HUD_UI * ui;
  const bottom = (TASKBAR_UI + (dockOpen ? DOCK_UI + 6 : 0)) * ui;
  const freeH = vp.h - top - bottom;
  const box = contentBox(stage, props);
  const close = Math.max(2, Math.floor(vp.h / 180));
  const fit = Math.floor(Math.min(vp.w / (box.x1 - box.x0), freeH / (box.y1 - box.y0)));
  let scale = Math.max(1, Math.min(close, fit));
  // The scene covers the window, except that it may end behind the taskbar; that lets
  // busy late stages zoom out one step instead of cropping their wall props.
  while (SCENE_W * scale < vp.w || SCENE_H * scale < vp.h - TASKBAR_UI * ui) scale += 1;

  // Punch-in: one step closer, centred on what was just bought.
  if (focus) {
    const s = scale + 1;
    const x = clamp(vp.w / 2 - (focus.x + focus.w / 2) * s, vp.w - SCENE_W * s, 0);
    const y = clamp(top + freeH / 2 - (focus.y + focus.h / 2) * s, vp.h - SCENE_H * s, 0);
    return { scale: s, ui, offset: { x: Math.round(x), y: Math.round(y) }, pan: { x: 0, y: 0 } };
  }

  const w = SCENE_W * scale;
  const h = SCENE_H * scale;
  const cx = ((box.x0 + box.x1) / 2) * scale;
  const cy = ((box.y0 + box.y1) / 2) * scale;
  let x = clamp(vp.w / 2 - cx, vp.w - w, 0);
  // If it doesn't all fit, keep the floor (founder and stations) and let wall props crop.
  const fitsY = (box.y1 - box.y0) * scale <= freeH;
  const wantY = fitsY ? top + freeH / 2 - cy : vp.h - bottom - box.y1 * scale;
  const y = clamp(wantY, vp.h - bottom - h, 0);

  // Rooms bigger than the view (and the Earth in orbit) get a slow pan to show the rest.
  const scenic = SCENIC[stage];
  const u = scenic
    ? {
        x0: Math.min(box.x0, scenic.x),
        y0: Math.min(box.y0, scenic.y),
        x1: Math.max(box.x1, scenic.x + scenic.w),
      }
    : box;
  const panY = Math.max(0, Math.min(-y, top - u.y0 * scale - y));
  let panX = 0;
  if ((u.x1 - u.x0) * scale > vp.w) {
    x = clamp(-u.x0 * scale, vp.w - w, 0);
    panX = Math.min(0, Math.max(vp.w - w - x, vp.w - u.x1 * scale - x));
  }
  const snap = (v: number) => Math.round(v / scale) * scale;
  return {
    scale,
    ui,
    offset: { x: Math.round(x), y: Math.round(y) },
    pan: { x: snap(panX), y: snap(panY) },
  };
}

export function compactCamera(width: number): Camera {
  const scale = Math.max(1, Math.floor(width / SAFE_W));
  const w = SCENE_W * scale;
  return {
    scale,
    ui: 2,
    offset: { x: Math.round((width - w) / 2), y: 0 },
    height: SCENE_H * scale,
  };
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
