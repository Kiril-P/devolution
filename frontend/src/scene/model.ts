// Pure descriptions of what the room contains, shared by the on-screen scene
// (Scene.tsx) and the postcard (postcard.ts), so the two can never disagree.

import type { GameState } from "../game/types";
import { asset } from "./assets";
import { LAYOUT, STATION, characterAt, deskSpots, type StageLayout } from "./layout";
import { TV_GAP, TV_MAX_TILES, TV_TILE, remoteStaff, type PropArt } from "./props";

/** One person at a desk: their station slot and where their sheet frame is drawn. */
export interface Seat {
  tier: string;
  name: string;
  /** Index within the tier's row. */
  i: number;
  /** Index among everyone seated, in draw order (for staggered effects). */
  n: number;
  x: number;
  y: number;
  /** Top-left of the character sheet frame. */
  cx: number;
  cy: number;
  /** Paid staff slack off when payroll bounces. */
  paid: boolean;
}

/** More people at desks than the room has spots for: "+N" goes on the last spot. */
export interface Overflow {
  tier: string;
  extra: number;
  x: number;
  y: number;
}

/**
 * Everyone at a desk in this stage, in draw order, plus a "+N" tag when the office has
 * more desks than the room draws. Rows come in desk order (game/sceneState.ts), so the
 * best coders get the first spots.
 */
export function seating(state: GameState, layout: StageLayout = stageLayout(state)) {
  const seats: Seat[] = [];
  const spots = deskSpots(layout);
  let extra = 0;
  for (const s of state.staff) {
    if (!s.supervised) continue;
    const shown = Math.max(0, Math.min(s.quantity, spots.length - seats.length));
    for (let i = 0; i < shown; i++) {
      const { x, y } = spots[seats.length];
      const c = characterAt(x, y);
      seats.push({
        tier: s.tier_id,
        name: s.name,
        i,
        n: seats.length,
        x,
        y,
        cx: c.x,
        cy: c.y,
        paid: s.wages_per_second > 0,
      });
    }
    extra += s.quantity - shown;
  }
  const last = seats[seats.length - 1];
  const overflow: Overflow[] =
    extra > 0 && last
      ? [{ tier: "desks", extra, x: last.x + STATION.w - 14, y: last.y + STATION.h - 10 }]
      : [];
  return { seats, overflow };
}

export function stageLayout(state: GameState): StageLayout {
  return LAYOUT[state.stage] ?? LAYOUT[1];
}

export const LARGE_TILE = 21;
export const largeFace = (tier: string) => asset(`props/faces/large/${tier}.png`);

export interface TvTile {
  tier: string;
  name: string;
  i: number;
  x: number;
  y: number;
}

/**
 * Video tiles on the TV at (x, y): one per remote hire, centred in the screen. One or two
 * people get big faces (when that art exists); past the screen's capacity, the last tile
 * becomes "+N".
 */
export function tvLayout(
  art: PropArt,
  x: number,
  y: number,
  state: GameState,
  hasLarge: (tier: string) => boolean = (t) => Boolean(largeFace(t)),
) {
  const screen = art.screen ?? { x: 4, y: 4, w: art.w - 8, h: art.h - 8 };
  const people = remoteStaff(state).flatMap((s) =>
    Array.from({ length: s.quantity }, (_, i) => ({ tier: s.tier_id, name: s.name, i })),
  );
  const big =
    people.length > 0 &&
    people.length <= 2 &&
    people.every((p) => hasLarge(p.tier)) &&
    screen.h >= LARGE_TILE;
  const tile = big ? LARGE_TILE : TV_TILE;
  const step = tile + TV_GAP;
  const cols = Math.max(1, Math.floor((screen.w + TV_GAP) / step));
  const rows = Math.max(1, Math.floor((screen.h + TV_GAP) / step));
  const max = Math.min(TV_MAX_TILES, cols * rows);
  const extra = people.length > max ? people.length - (max - 1) : 0;
  const shown = extra ? people.slice(0, max - 1) : people;
  const count = shown.length + (extra ? 1 : 0);
  const used = Math.min(cols, count);
  const usedRows = Math.ceil(count / cols);
  const gx = x + screen.x + Math.floor((screen.w - (used * step - TV_GAP)) / 2);
  const gy = y + screen.y + Math.floor((screen.h - (usedRows * step - TV_GAP)) / 2);
  const at = (n: number) => ({ x: gx + (n % cols) * step, y: gy + Math.floor(n / cols) * step });
  return {
    screen: { x: x + screen.x, y: y + screen.y, w: screen.w, h: screen.h },
    big,
    tile,
    tiles: shown.map((p, n): TvTile => ({ ...p, ...at(n) })),
    more: extra ? { extra, ...at(shown.length) } : null,
  };
}
