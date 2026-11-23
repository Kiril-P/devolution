// "Postcard of my office": draws the room as it is now onto a canvas (same layout and
// props as the scene, first frame of everything), scales it ×3 with hard pixels, frames
// it with a caption and saves it as a PNG.

import { formatNumber } from "../format";
import type { Catalog, GameState } from "../game/types";
import * as art from "./assets";
import {
  CAT,
  CHARACTER,
  FOUNDER_DESK,
  FOUNDER_OFFSET,
  LAYOUT,
  MUG_STEAM,
  SCENE_H,
  SCENE_W,
  STATION,
  characterAt,
} from "./layout";
import {
  TV_GAP,
  TV_MAX_TILES,
  TV_TILE,
  deskProps,
  faceUrl,
  propUrl,
  remoteStaff,
  roomProps,
  stationProps,
  tvProps,
} from "./props";

const SCALE = 3;
const BORDER = 8 * SCALE;
const CAPTION = 24 * SCALE;

const cache = new Map<string, Promise<HTMLImageElement | null>>();
function load(src: string | undefined): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  let p = cache.get(src);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    cache.set(src, p);
  }
  return p;
}

/** Draws frame `frame` (of width w) from a strip at x, y. */
function frameAt(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  frame: number,
  w: number,
  h: number,
  x: number,
  y: number,
) {
  if (!img) return;
  const frames = Math.max(1, Math.round(img.naturalWidth / w));
  g.drawImage(img, (frame % frames) * w, 0, w, h, x, y, w, h);
}

export async function renderRoom(state: GameState): Promise<HTMLCanvasElement> {
  const layout = LAYOUT[state.stage] ?? LAYOUT[1];
  const desk = layout.founder;
  const c = document.createElement("canvas");
  c.width = SCENE_W;
  c.height = SCENE_H;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  const img = (path: string) => load(art.asset(path));

  g.drawImage((await img(`stages/${state.stage}.png`)) ?? new Image(), 0, 0);
  const light = await img(`stages/${state.stage}-light.png`);
  if (light) {
    g.globalCompositeOperation = "screen";
    g.drawImage(light, 0, 0);
    g.globalCompositeOperation = "source-over";
  }

  const rooms = roomProps(state);
  for (const r of rooms) {
    frameAt(g, await load(propUrl(r.art.file)), 0, r.art.w, r.art.h, r.x, r.y);
    if (r.id !== "tv") continue;
    const screen = r.art.screen ?? { x: 4, y: 4, w: r.art.w - 8, h: r.art.h - 8 };
    const cols = Math.floor((screen.w + TV_GAP) / (TV_TILE + TV_GAP));
    const people = remoteStaff(state).flatMap((s) => Array(s.quantity).fill(s.tier_id));
    const tiles = people.slice(0, TV_MAX_TILES);
    for (const [n, tier] of tiles.entries())
      frameAt(
        g,
        await load(faceUrl(tier)),
        0,
        TV_TILE,
        TV_TILE,
        r.x + screen.x + 1 + (n % cols) * (TV_TILE + TV_GAP),
        r.y + screen.y + 1 + Math.floor(n / cols) * (TV_TILE + TV_GAP),
      );
    for (const p of tvProps(state))
      frameAt(
        g,
        await load(propUrl(p.art.file)),
        0,
        p.art.w,
        p.art.h,
        r.x + (p.art.x ?? 0),
        r.y + (p.art.y ?? 0),
      );
  }

  const shadow = await img("ui/shadow-desk.png");
  for (const s of state.staff) {
    const p = layout.stations[s.tier_id];
    if (!s.supervised || !p) continue;
    for (let i = 0; i < Math.min(s.quantity, p.slots); i++) {
      const x = p.x + i * p.dx;
      const ch = characterAt(x, p.y);
      if (shadow) g.drawImage(shadow, x - 4, p.y + STATION.h - 4);
      frameAt(g, await img(`tiers/${s.tier_id}/station.png`), 0, STATION.w, STATION.h, x, p.y);
      for (const o of stationProps(state, s.tier_id))
        frameAt(
          g,
          await load(propUrl(o.art.file)),
          0,
          o.art.w,
          o.art.h,
          x + (o.art.x ?? 0),
          p.y + (o.art.y ?? 0),
        );
      const slack = state.quiet_quitting && s.wages_per_second > 0;
      frameAt(
        g,
        await img(`tiers/${s.tier_id}/sheet.png`),
        slack ? 6 : 2 + (i % 4),
        CHARACTER.w,
        CHARACTER.h,
        ch.x,
        ch.y,
      );
    }
  }

  if (shadow) g.drawImage(shadow, desk.x + 14, desk.y + FOUNDER_DESK.h - 4);
  frameAt(g, await img("founder/desk.png"), 0, FOUNDER_DESK.w, FOUNDER_DESK.h, desk.x, desk.y);
  for (const p of deskProps(state, "under"))
    frameAt(
      g,
      await load(propUrl(p.art.file)),
      0,
      p.art.w,
      p.art.h,
      desk.x + (p.art.x ?? 0),
      desk.y + (p.art.y ?? 0),
    );
  frameAt(
    g,
    await img("founder/sheet.png"),
    state.quiet_quitting ? 6 : 0,
    CHARACTER.w,
    CHARACTER.h,
    desk.x + FOUNDER_OFFSET.x,
    desk.y + FOUNDER_OFFSET.y,
  );
  for (const p of deskProps(state, "over"))
    frameAt(
      g,
      await load(propUrl(p.art.file)),
      0,
      p.art.w,
      p.art.h,
      desk.x + (p.art.x ?? 0),
      desk.y + (p.art.y ?? 0),
    );
  frameAt(g, await img("founder/cat.png"), 0, CAT.w, CAT.h, desk.x + CAT.x, desk.y + CAT.y);
  frameAt(
    g,
    await img("fx/steam.png"),
    2,
    MUG_STEAM.w,
    MUG_STEAM.h,
    desk.x + MUG_STEAM.x,
    desk.y + MUG_STEAM.y,
  );

  if (light) {
    g.globalAlpha = 0.35;
    g.globalCompositeOperation = "screen";
    g.drawImage(light, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "source-over";
  }
  const fg = await img(`stages/${state.stage}-fg.png`);
  if (fg) g.drawImage(fg, 0, 0);
  return c;
}

/** The framed ×3 postcard: the room, a border and a caption bar. */
export async function renderPostcard(
  state: GameState,
  catalog: Catalog,
  stageName: string,
): Promise<HTMLCanvasElement> {
  const room = await renderRoom(state);
  const c = document.createElement("canvas");
  c.width = SCENE_W * SCALE + BORDER * 2;
  c.height = SCENE_H * SCALE + BORDER * 2 + CAPTION;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  const css = getComputedStyle(document.documentElement);
  const color = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  g.fillStyle = color("--night-0", "#0d0c16");
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = color("--amber-2", "#e0913a");
  g.fillRect(
    BORDER - SCALE,
    BORDER - SCALE,
    SCENE_W * SCALE + SCALE * 2,
    SCENE_H * SCALE + SCALE * 2,
  );
  g.drawImage(room, BORDER, BORDER, SCENE_W * SCALE, SCENE_H * SCALE);

  await Promise.all([
    document.fonts.load(`${8 * SCALE}px "Devo Label"`),
    document.fonts.load(`${10 * SCALE}px "Devo Body"`),
  ]);
  const staff = state.staff.reduce((n, s) => n + s.quantity, 0);
  const base = SCENE_H * SCALE + BORDER * 2 + 15 * SCALE;
  g.textBaseline = "alphabetic";
  g.font = `${8 * SCALE}px "Devo Label"`;
  g.fillStyle = color("--amber-3", "#f2b25c");
  g.letterSpacing = `${SCALE}px`;
  g.fillText(`DEVOLUTION · ${stageName.toUpperCase()}`, BORDER, base);
  g.letterSpacing = "0px";
  g.font = `${10 * SCALE}px "Devo Body"`;
  g.fillStyle = color("--ivory", "#f3ead8");
  const right = `${staff} staff · ${formatNumber(state.total_loc_earned)} LoC · ${state.upgrades.length}/${catalog.upgrades.length} upgrades`;
  g.textAlign = "right";
  g.fillText(right, c.width - BORDER, base);
  return c;
}

export async function savePostcard(state: GameState, catalog: Catalog, stageName: string) {
  const c = await renderPostcard(state, catalog, stageName);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `devolution-${stageName.toLowerCase().replace(/\s+/g, "-")}.png`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
