// Where things stand in each stage's 480×270 scene (spec §9).
// x/y are the top-left corner in native pixels. A supervised tier gets up to `slots`
// copies of its station, each `dx` pixels to the right of the previous one.

export const SCENE_W = 480;
export const SCENE_H = 270;
/** The UI may crop up to this many pixels off each side; keep stations inside. */
export const SAFE_MARGIN = 40;
export const SAFE_W = SCENE_W - 2 * SAFE_MARGIN;

export const FOUNDER_DESK = { w: 80, h: 64 };
export const STATION = { w: 48, h: 40 };
export const CHARACTER = { w: 32, h: 48 };

export interface Placement {
  x: number;
  y: number;
  slots: number;
  dx: number;
}

export interface StageLayout {
  founder: { x: number; y: number };
  stations: Record<string, Placement>;
}

const row = (x: number, y: number, slots: number, dx = 52): Placement => ({ x, y, slots, dx });

// Everything sits in the band x = 92..392 so the camera can show a stage at 3× on a
// laptop with the roster window open. Back rows first, so front rows overlap them.
export const LAYOUT: Record<number, StageLayout> = {
  1: { founder: { x: 200, y: 172 }, stations: {} },
  2: {
    founder: { x: 308, y: 172 },
    stations: { intern: row(96, 196, 4, 50) },
  },
  3: {
    founder: { x: 308, y: 168 },
    stations: { "junior-dev": row(96, 176, 3, 50), intern: row(110, 216, 3, 50) },
  },
  4: {
    founder: { x: 312, y: 186 },
    stations: {
      "dev-farm": row(92, 150, 2, 50),
      "senior-10x": row(196, 150, 1),
      "scrum-team": row(250, 150, 1),
      "junior-dev": row(92, 190, 2, 50),
      "ai-copilot": row(196, 190, 2, 50),
      intern: row(120, 226, 3, 50),
    },
  },
  5: {
    founder: { x: 312, y: 190 },
    stations: {
      singularity: row(180, 112, 1),
      mike: row(250, 112, 1),
      "agent-swarm": row(92, 150, 2, 50),
      "quantum-farm": row(196, 150, 1),
      alien: row(250, 150, 1),
      "senior-10x": row(92, 190, 2, 50),
      "ai-copilot": row(196, 190, 2, 50),
      "junior-dev": row(120, 226, 3, 50),
    },
  },
};

/** Where the founder's sheet frame sits on the desk sprite (art/sprites/founder.py). */
export const FOUNDER_OFFSET = { x: 12, y: 16 };
/** Cat (6 frames of 24×16) and mug steam (6 frames of 8×12), relative to the desk sprite. */
export const CAT = { x: 33, y: 0, w: 24, h: 16 };
export const MUG_STEAM = { x: 55, y: 24, w: 8, h: 12 };
export const ZZZ = { x: 42, y: -6, w: 8, h: 8 };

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
export const WINDOW_RAIN: Record<number, { x: number; y: number; w: number; h: number }> = {
  1: { x: 73, y: 65, w: 79, h: 33 },
};

// ---- upgrade props (art/props/CONTRACT.md) ---------------------------------------------
// Every upgrade puts something in the room. Desk props, TV overlays and station overlays
// are placed by offsets in assets/props/props.json (the artist owns those). Room props
// have a fixed size and a spot per stage, below; the stage art keeps those spots as plain
// wall (or clear floor for the rack).

export type RoomProp = "tv" | "invoice" | "calendar" | "neon" | "ci-lamp" | "rack";

export const ROOM_PROP_SIZE: Record<RoomProp, { w: number; h: number }> = {
  tv: { w: 56, h: 36 }, // remote staff on video; always there once anyone works remotely
  invoice: { w: 20, h: 24 }, // Invoice Template: framed first invoice with the logo
  calendar: { w: 20, h: 24 }, // Four-Day Week: wall calendar, Fridays crossed out
  neon: { w: 56, h: 16 }, // Hourly Rates: "BILLABLE" neon sign
  "ci-lamp": { w: 12, h: 24 }, // CI Pipeline: build status light, red/green
  rack: { w: 28, h: 56 }, // Kubernetes: server rack on the floor
};

/** Top-left of each room prop, per stage. A prop only shows in stages listed here. */
export const ROOM_PROP_SPOTS: Record<
  number,
  Partial<Record<RoomProp, { x: number; y: number }>>
> = {
  1: { tv: { x: 284, y: 128 }, invoice: { x: 160, y: 122 } },
  2: { tv: { x: 140, y: 124 }, invoice: { x: 284, y: 146 } },
  3: { tv: { x: 140, y: 100 }, invoice: { x: 104, y: 106 }, "ci-lamp": { x: 214, y: 104 } },
  4: {
    invoice: { x: 96, y: 100 },
    tv: { x: 124, y: 94 },
    "ci-lamp": { x: 190, y: 104 },
    neon: { x: 210, y: 100 },
    rack: { x: 398, y: 194 },
  },
  5: {
    tv: { x: 96, y: 92 },
    invoice: { x: 156, y: 100 },
    "ci-lamp": { x: 306, y: 100 },
    neon: { x: 326, y: 116 },
    calendar: { x: 392, y: 150 },
    rack: { x: 400, y: 198 },
  },
};

/** Scenery worth panning to when the room doesn't fit (the Earth from orbit). */
export const SCENIC: Record<number, { x: number; y: number; w: number; h: number }> = {
  5: { x: 96, y: 16, w: 300, h: 70 },
};
