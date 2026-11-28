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
/** The projects window on the left (styles/tycoon.css). */
export const LEFT_UI = 158;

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
 * Desktop camera. The room is a still stage the windows float over:
 * - It always covers the whole window above the taskbar, at the smallest scale that does
 *   (usually fractional on a high-DPI screen), so no bare backdrop ever shows at an edge.
 * - It doesn't move when a tab window opens, closes or switches. Sliding the room clear of
 *   a window either leaves an empty strip or needs a zoom, and both read as a glitch.
 * Within that, the stage's content (founder + stations) is centred between the projects
 * window and the right edge, and between the top bar and the taskbar; if it doesn't fit
 * vertically, the floor is kept in view. `projectsOpen` false (Hide UI) frees the left
 * edge too, so the room centres in the window.
 */
export function desktopCamera(
  vp: { w: number; h: number },
  stage: number,
  props: ReturnType<typeof propRects>,
  projectsOpen = true,
): Camera {
  const ui = vp.w >= 1800 && vp.h >= 1000 ? 3 : 2;
  const top = HUD_UI * ui;
  const bottom = TASKBAR_UI * ui;
  const left = (projectsOpen ? LEFT_UI : 0) * ui;
  const midX = vp.w - left > 360 ? (left + vp.w) / 2 : vp.w / 2;
  const freeH = vp.h - top - bottom;
  const box = contentBox(stage, props);
  const cover = Math.max(vp.w / SCENE_W, (vp.h - bottom) / SCENE_H);
  const scale = Math.max(1, Math.ceil(cover * 100) / 100);

  const w = SCENE_W * scale;
  const h = SCENE_H * scale;
  const cx = ((box.x0 + box.x1) / 2) * scale;
  const cy = ((box.y0 + box.y1) / 2) * scale;
  // The founder's desk is what you click: keep it clear of the projects window and on
  // screen (in a tall window the room is wider than the screen, so the content box can
  // be too). Covering the window comes last and always wins.
  const f = (LAYOUT[stage] ?? LAYOUT[1]).founder;
  const pad = 8 * ui;
  const deskMax = vp.w - pad - (f.x + FOUNDER_DESK.w) * scale;
  const deskMin = Math.min(left + pad - f.x * scale, deskMax);
  const x = clamp(clamp(midX - cx, deskMin, deskMax), vp.w - w, 0);
  // If it doesn't all fit, keep the floor (founder and stations) and let wall props crop.
  const fitsY = (box.y1 - box.y0) * scale <= freeH;
  const wantY = fitsY ? top + freeH / 2 - cy : vp.h - bottom - box.y1 * scale;
  // Rounded up: x and y are ≤ 0, so both edges stay covered (rounding down could open
  // a 1 px gap at the right or bottom).
  const offset = { x: Math.ceil(x), y: Math.ceil(clamp(wantY, vp.h - bottom - h, 0)) };

  // A very slight drift up to show a little more of the room (never past its top edge).
  const panY = Math.max(0, Math.min(-offset.y, Math.floor(PAN_MAX * scale)));
  return { scale, ui, offset, pan: { x: 0, y: panY } };
}

export function compactCamera(width: number): Camera {
  // Whole steps where they fill the width; otherwise just enough to cover it (no side bars).
  const scale = Math.max(1, Math.floor(width / SAFE_W), Math.ceil((width / SCENE_W) * 100) / 100);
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
