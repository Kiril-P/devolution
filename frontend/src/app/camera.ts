// The camera: where the 480×270 scene sits in the window and at what scale. Pure
// functions of the viewport and the room, so they are easy to test.
//
// The desktop scale is fractional on purpose (rounded up to 0.01): a whole-number scale
// would zoom in by up to one step on most windows and crop the room. The cost is that
// scene pixels can differ by one screen pixel in size. The UI chrome (--px) stays whole.

import { FOUNDER_DESK, LAYOUT, SAFE_W, SCENE_H, SCENE_W, contentBox } from "../scene/layout";
import type { propRects } from "../scene/props";

export const COMPACT_MAX = 900;
// Desktop chrome sizes in UI pixels (--px); the camera keeps the stage's content clear of them.
export const HUD_UI = 30;
export const TASKBAR_UI = 30;
export const DOCK_UI = 93;
/** The projects window on the left and the tab window on the right (styles/tycoon.css). */
export const LEFT_UI = 158;
export const SIDE_UI = 244;

export interface Camera {
  scale: number;
  ui: number;
  offset: { x: number; y: number };
  /** A slow pan for rooms bigger than the view (screen px; see Scene). */
  pan?: { x: number; y: number };
  height?: number;
}

/** How far the idle pan may drift, in scene pixels: just enough to feel alive. */
export const PAN_MAX = 6;

/**
 * Desktop camera. The scene is shown as wide as it can be: the smallest scale at which
 * the 480×270 room still covers the window (above the taskbar), so nothing is cropped
 * that doesn't have to be. On a high-DPI screen that is usually a fractional scale.
 * The stage's content (founder + stations) is centred between the top bar and the
 * windows at the bottom; if it doesn't fit there, the floor is kept in view.
 * `projectsOpen` false (Hide UI) frees the left edge too, so the room centres in the window.
 */
export function desktopCamera(
  vp: { w: number; h: number },
  stage: number,
  sideOpen: boolean,
  props: ReturnType<typeof propRects>,
  projectsOpen = true,
): Camera {
  const ui = vp.w >= 1800 && vp.h >= 1000 ? 3 : 2;
  const top = HUD_UI * ui;
  const bottom = TASKBAR_UI * ui;
  // Centre the room between the projects window and the tab window, when there's room.
  const left = (projectsOpen ? LEFT_UI : 0) * ui;
  const right = (sideOpen ? SIDE_UI : 0) * ui;
  const midX = vp.w - left - right > 360 ? (left + vp.w - right) / 2 : vp.w / 2;
  const freeH = vp.h - top - bottom;
  const box = contentBox(stage, props);
  const cover = Math.max(vp.w / SCENE_W, (vp.h - TASKBAR_UI * ui) / SCENE_H);
  const scale = Math.max(1, Math.ceil(cover * 100) / 100);

  const w = SCENE_W * scale;
  const h = SCENE_H * scale;
  const cx = ((box.x0 + box.x1) / 2) * scale;
  const cy = ((box.y0 + box.y1) / 2) * scale;
  let x = clamp(midX - cx, vp.w - w, 0);
  // The founder's desk is what you click: keep it between the windows even when the
  // whole room doesn't fit there.
  const f = (LAYOUT[stage] ?? LAYOUT[1]).founder;
  const deskL = x + f.x * scale;
  const deskR = x + (f.x + FOUNDER_DESK.w) * scale;
  // It may slide the room under the windows (they hide the empty edge it leaves).
  const pad = 8 * ui;
  if (deskR > vp.w - right - pad)
    x = clamp(x - (deskR - (vp.w - right - pad)), vp.w - w - right, left);
  else if (deskL < left + pad) x = clamp(x + (left + pad - deskL), vp.w - w - right, left);
  // If it doesn't all fit, keep the floor (founder and stations) and let wall props crop.
  const fitsY = (box.y1 - box.y0) * scale <= freeH;
  const wantY = fitsY ? top + freeH / 2 - cy : vp.h - bottom - box.y1 * scale;
  const y = clamp(wantY, vp.h - bottom - h, 0);

  // A very slight drift up to show a little more of the room (never past its top edge).
  const panY = Math.max(0, Math.min(-y, PAN_MAX * scale));
  return {
    scale,
    ui,
    offset: { x: Math.round(x), y: Math.round(y) },
    pan: { x: 0, y: Math.round(panY) },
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
