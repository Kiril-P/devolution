// Where things stand in each stage's 480×270 scene (spec §9). The numbers live in
// layout.json, which the art scripts read too (art/stages/guides/build.py and others),
// so code and art can't disagree. x/y are top-left corners in native pixels. A supervised
// tier gets up to `slots` copies of its station, each `dx` pixels to the right.

import data from "./layout.json";

type Rect = { x: number; y: number; w: number; h: number };
type Spot = { x: number; y: number };

export interface Placement {
  x: number;
  y: number;
  slots: number;
  dx: number;
}

export interface StageLayout {
  founder: Spot;
  stations: Record<string, Placement>;
}

export type RoomProp = "tv" | "invoice" | "calendar" | "neon" | "ci-lamp" | "rack";

export const SCENE_W = data.scene.w;
export const SCENE_H = data.scene.h;
/** The UI may crop up to this many pixels off each side; keep stations inside. */
export const SAFE_MARGIN = data.scene.safeMargin;
export const SAFE_W = SCENE_W - 2 * SAFE_MARGIN;

export const FOUNDER_DESK = data.sizes.founderDesk;
export const STATION = data.sizes.station;
export const CHARACTER = data.sizes.character;

/**
 * Per stage: the founder's desk and every tier's station row. Everything sits in the band
 * x = 92..392 so the camera can show a stage at 3× with the roster window open. Back rows
 * come first, so front rows overlap them.
 */
export const LAYOUT: Record<number, StageLayout> = data.stages;

/** Where the founder's sheet frame sits on the desk sprite (art/sprites/founder.py). */
export const FOUNDER_OFFSET: Spot = data.founderDeskParts.founder;
/** Cat (6 frames of 24×16) and mug steam (6 frames of 8×12), relative to the desk sprite. */
export const CAT: Rect = data.founderDeskParts.cat;
export const MUG_STEAM: Rect = data.founderDeskParts.mugSteam;
export const ZZZ: Rect = data.founderDeskParts.zzz;

/** Animated rain strip over a stage's window (4 frames side by side), if the stage has one. */
export const WINDOW_RAIN: Record<number, Rect> = data.windowRain;

// ---- upgrade props (art/props/CONTRACT.md) ---------------------------------------------
// Every upgrade puts something in the room. Desk props, TV overlays and station overlays
// are placed by offsets in assets/props/props.json (the artist owns those). Room props
// have a fixed size and a spot per stage; the stage art keeps those spots as plain wall
// (or clear floor for the rack).

export const ROOM_PROP_SIZE: Record<RoomProp, { w: number; h: number }> = data.roomPropSize;

/** Top-left of each room prop, per stage. A prop only shows in stages listed here. */
export const ROOM_PROP_SPOTS: Record<number, Partial<Record<RoomProp, Spot>>> = data.roomPropSpots;

/** Scenery worth panning to when the room doesn't fit (the Earth from orbit). */
export const SCENIC: Record<number, Rect> = data.scenic;

/**
 * Every desk spot in a stage, in draw order (back rows first): the station slots its art
 * was drawn around. Anyone at a desk sits at the next free spot, whatever their tier
 * (design §3.2); the tier keys in layout.json only say where the art put the rows.
 */
export function deskSpots(layout: StageLayout): Spot[] {
  return Object.values(layout.stations).flatMap((p) =>
    Array.from({ length: p.slots }, (_, i) => ({ x: p.x + i * p.dx, y: p.y })),
  );
}

/** Character position for a station: same left and bottom edge (art/sprites/people.py). */
export function characterAt(stationX: number, stationY: number) {
  return { x: stationX, y: stationY + STATION.h - CHARACTER.h };
}

/** The part of a stage the camera must keep in view: the founder and every station slot. */
export function contentBox(
  stage: number,
  extra: readonly { x: number; y: number; w: number; h: number }[] = [],
) {
  const l = LAYOUT[stage] ?? LAYOUT[1];
  let x0 = l.founder.x;
  let y0 = l.founder.y;
  let x1 = l.founder.x + FOUNDER_DESK.w;
  let y1 = l.founder.y + FOUNDER_DESK.h;
  // Props bought so far (TV, wall signs, desk gadgets) stay in view too.
  for (const r of extra) {
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y + 34);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  for (const p of Object.values(l.stations)) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y - (CHARACTER.h - STATION.h));
    x1 = Math.max(x1, p.x + (p.slots - 1) * p.dx + STATION.w);
    y1 = Math.max(y1, p.y + STATION.h);
  }
  // A little air around it, so the scene reads as a room and not a crop.
  return { x0: x0 - 6, y0: y0 - 34, x1: x1 + 6, y1: y1 + 6 };
}

/** Animated rain strip over a stage's window (4 frames side by side), if the stage has one. */
