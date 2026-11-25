// Pure descriptions of what the room contains, shared by the on-screen scene
// (Scene.tsx) and the postcard (postcard.ts), so the two can never disagree.

import type { GameState } from "../game/types";
import { asset } from "./assets";
import { LAYOUT, STATION, characterAt, type StageLayout } from "./layout";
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

/** A row whose slots are full: "+N" goes on its last station. */
export interface Overflow {
  tier: string;
  extra: number;
  x: number;
  y: number;
}

/** Everyone at a desk in this stage, in draw order, plus the "+N" tags for full rows. */
export function seating(state: GameState, layout: StageLayout = stageLayout(state)) {
  const seats: Seat[] = [];
  const overflow: Overflow[] = [];
  for (const s of state.staff) {
    const p = layout.stations[s.tier_id];
    if (!s.supervised || !p) continue;
    const shown = Math.min(s.quantity, p.slots);
    for (let i = 0; i < shown; i++) {
      const x = p.x + i * p.dx;
      const c = characterAt(x, p.y);
      seats.push({
        tier: s.tier_id,
        name: s.name,
        i,
        n: seats.length,
        x,
        y: p.y,
        cx: c.x,
        cy: c.y,
        paid: s.wages_per_second > 0,
      });
    }
    if (s.quantity > shown) {
      const lastX = p.x + (shown - 1) * p.dx;
      overflow.push({
        tier: s.tier_id,
        extra: s.quantity - shown,
        x: lastX + STATION.w - 14,
        y: p.y + STATION.h - 10,
      });
    }
  }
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
