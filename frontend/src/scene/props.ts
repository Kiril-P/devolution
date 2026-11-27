// What every purchase puts in the room (art/props/CONTRACT.md). Pure functions of the
// game state, so the scene and the camera agree on what is visible.

import type { GameState, StaffRow } from "../game/types";
import { asset } from "./assets";
import {
  LAYOUT,
  ROOM_PROP_SIZE,
  ROOM_PROP_SPOTS,
  STATION,
  deskSpots,
  type RoomProp,
} from "./layout";

export type Anchor = "desk" | "room" | "tv" | `station:${string}`;

export interface PropArt {
  file: string;
  w: number;
  h: number;
  frames?: number;
  ms?: number;
  anchor?: Anchor;
  x?: number;
  y?: number;
  layer?: "under" | "over";
  room?: RoomProp;
  screen?: { x: number; y: number; w: number; h: number };
  idle?: { file: string; frames?: number; ms?: number };
}

const manifests = import.meta.glob<Record<string, PropArt>>("../assets/props/props.json", {
  eager: true,
  import: "default",
});
const MANIFEST: Record<string, PropArt> = Object.values(manifests)[0] ?? {};

/** Used until the art lands: the contract's sizes and anchors, drawn as labelled boxes. */
const FALLBACK: Record<string, PropArt> = {
  "mech-keyboard": { file: "", w: 20, h: 6, anchor: "desk", x: 36, y: 40, layer: "under" },
  "second-monitor": { file: "", w: 22, h: 24, anchor: "desk", x: 62, y: 18, layer: "over" },
  "standing-desk": { file: "", w: 64, h: 10, anchor: "desk", x: 4, y: 52, layer: "under" },
  "payroll-software": { file: "", w: 20, h: 24, anchor: "desk", x: -20, y: 40, layer: "under" },
  "slack-huddles": { file: "", w: 30, h: 6, anchor: "tv", x: 13, y: 30 },
  "zoom-license": { file: "", w: 12, h: 12, anchor: "tv", x: 44, y: -6 },
  "stack-overflow": { file: "", w: 8, h: 5, anchor: "station:junior-dev", x: 30, y: 12 },
  "invoice-template": { file: "", ...ROOM_PROP_SIZE.invoice, anchor: "room", room: "invoice" },
  "ci-pipeline": { file: "", ...ROOM_PROP_SIZE["ci-lamp"], anchor: "room", room: "ci-lamp" },
  "hourly-rates": { file: "", ...ROOM_PROP_SIZE.neon, anchor: "room", room: "neon" },
  kubernetes: { file: "", ...ROOM_PROP_SIZE.rack, anchor: "room", room: "rack" },
  "four-day-week": { file: "", ...ROOM_PROP_SIZE.calendar, anchor: "room", room: "calendar" },
  tv: {
    file: "",
    ...ROOM_PROP_SIZE.tv,
    anchor: "room",
    room: "tv",
    screen: { x: 6, y: 5, w: 43, h: 21 },
  },
  sparkle: { file: "", w: 16, h: 16, frames: 1 },
};

export function propArt(id: string): PropArt | undefined {
  return MANIFEST[id] ?? FALLBACK[id];
}

export function propUrl(file: string | undefined): string | undefined {
  return file ? asset(`props/${file}`) : undefined;
}

export const faceUrl = (tierId: string) => asset(`props/faces/${tierId}.png`);
export const grainUrl = () => asset("props/faces/grain.png");

/** Staff who work from home: one video tile per person on the TV. */
export function remoteStaff(state: GameState): StaffRow[] {
  return state.staff.filter((s) => !s.supervised && s.quantity > 0);
}

export const TV_TILE = 10;
export const TV_GAP = 1;
export const TV_MAX_TILES = 8;

/** Whether the TV hangs on the wall: someone works remotely, or a TV upgrade was bought. */
export function hasTv(state: GameState): boolean {
  const owned = new Set(state.upgrades);
  return remoteStaff(state).length > 0 || owned.has("slack-huddles") || owned.has("zoom-license");
}

export interface PlacedRoomProp {
  id: string;
  art: PropArt;
  x: number;
  y: number;
}

/** Room props visible in this stage: the TV, plus every owned room-anchored upgrade. */
export function roomProps(state: GameState): PlacedRoomProp[] {
  const spots = ROOM_PROP_SPOTS[state.stage] ?? {};
  const ids = [...(hasTv(state) ? ["tv"] : []), ...state.upgrades];
  const out: PlacedRoomProp[] = [];
  for (const id of ids) {
    const art = propArt(id);
    if (!art || art.anchor !== "room" || !art.room) continue;
    const spot = spots[art.room];
    if (spot) out.push({ id, art, x: spot.x, y: spot.y });
  }
  return out;
}

/** Owned upgrades drawn on or around the founder's desk, by layer. */
export function deskProps(state: GameState, layer: "under" | "over") {
  return state.upgrades
    .map((id) => ({ id, art: propArt(id) }))
    .filter(
      (p): p is { id: string; art: PropArt } =>
        p.art?.anchor === "desk" && (p.art.layer ?? "under") === layer,
    );
}

/** Owned upgrades drawn over a tier's stations ("station:junior-dev"). */
export function stationProps(state: GameState, tierId: string) {
  return state.upgrades
    .map((id) => ({ id, art: propArt(id) }))
    .filter((p): p is { id: string; art: PropArt } => p.art?.anchor === `station:${tierId}`);
}

/** Owned upgrades drawn on the TV (headset bar, ring light). */
export function tvProps(state: GameState) {
  return state.upgrades
    .map((id) => ({ id, art: propArt(id) }))
    .filter((p): p is { id: string; art: PropArt } => p.art?.anchor === "tv");
}

/** Scene rectangles of every visible prop, for the camera. */
export function propRects(state: GameState) {
  const founder = (LAYOUT[state.stage] ?? LAYOUT[1]).founder;
  return [
    ...roomProps(state).map((p) => ({ x: p.x, y: p.y, w: p.art.w, h: p.art.h })),
    ...[...deskProps(state, "under"), ...deskProps(state, "over")].map((p) => ({
      x: founder.x + (p.art.x ?? 0),
      y: founder.y + (p.art.y ?? 0),
      w: p.art.w,
      h: p.art.h,
    })),
  ];
}

export interface Purchase {
  kind: "hire" | "upgrade";
  id: string;
  /** Bumps on every purchase, so the same thing bought twice still counts. */
  n: number;
}

/** Where the thing just bought is in the scene, for the cat and the sparkle. */
export function purchaseRect(p: Purchase | null, state: GameState) {
  if (!p) return null;
  const layout = LAYOUT[state.stage] ?? LAYOUT[1];
  const tv = roomProps(state).find((r) => r.id === "tv");
  const tvRect = tv ? { x: tv.x, y: tv.y, w: tv.art.w, h: tv.art.h } : null;
  if (p.kind === "hire") {
    // The newest hire of that tier: their last desk spot, or the TV if they work remote.
    const spots = deskSpots(layout);
    let at = 0;
    let last: { x: number; y: number } | null = null;
    for (const s of state.staff) {
      if (!s.supervised) continue;
      const shown = Math.max(0, Math.min(s.quantity, spots.length - at));
      if (s.tier_id === p.id && shown > 0) last = spots[at + shown - 1];
      at += shown;
    }
    const remote = state.staff.some((s) => s.tier_id === p.id && !s.supervised && s.quantity > 0);
    if (last && !remote) return { ...last, w: STATION.w, h: STATION.h };
    return tvRect ?? (last && { ...last, w: STATION.w, h: STATION.h });
  }
  const a = propArt(p.id);
  if (!a) return null;
  if (a.anchor === "room") {
    const r = roomProps(state).find((r) => r.id === p.id);
    return r ? { x: r.x, y: r.y, w: r.art.w, h: r.art.h } : null;
  }
  if (a.anchor === "desk")
    return { x: layout.founder.x + (a.x ?? 0), y: layout.founder.y + (a.y ?? 0), w: a.w, h: a.h };
  if (a.anchor === "tv") return tvRect;
  if (a.anchor?.startsWith("station:")) {
    const st = layout.stations[a.anchor.slice(8)];
    return st ? { x: st.x, y: st.y, w: STATION.w, h: STATION.h } : null;
  }
  return null;
}
