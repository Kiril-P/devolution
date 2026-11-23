import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { tip, tipCard } from "../components/Tooltip";
import type { Catalog, GameState } from "../game/types";
import { Ambient } from "./Ambient";
import * as art from "./assets";
import type { Burst } from "./fx";
import {
  CAT,
  CHARACTER,
  FOUNDER_DESK,
  FOUNDER_OFFSET,
  LAYOUT,
  MUG_STEAM,
  ZZZ,
  SCENE_H,
  SCENE_W,
  STATION,
  WINDOW_RAIN,
  characterAt,
  contentBox,
  type StageLayout,
} from "./layout";
import { LIFE_TICK, bubbleAt, hash, isIdle, useFirstSeen, useRoamingCat, useTicker } from "./life";
import { HUDDLE_LINES, QUIET_LINES, TIER_LINES, pick } from "./lines";
import {
  TV_GAP,
  TV_MAX_TILES,
  TV_TILE,
  deskProps,
  faceUrl,
  grainUrl,
  propArt,
  propUrl,
  remoteStaff,
  roomProps,
  stationProps,
  purchaseRect,
  tvProps,
  type PropArt,
  type Purchase,
} from "./props";

interface Props {
  state: GameState;
  catalog: Catalog;
  stageName: string;
  scale: number;
  /** Where the scene's top-left sits inside its box, in screen pixels (camera). */
  offset: { x: number; y: number };
  /** A slow pan for rooms bigger than the view, in screen pixels (0, 0 = still). */
  pan?: { x: number; y: number };
  onWriteCode(): void;
  bursts: Burst[];
  /** The player clicked recently: the founder types; otherwise they sit and breathe. */
  typing: boolean;
  lastBought: Purchase | null;
  /** A commit message floating up from the CRT. */
  commit: { id: number; text: string } | null;
  /** Bumps on every milestone: the whole office hops. */
  cheer: number;
}

/** The pixel scene (spec §9): 480×270 native pixels, scaled by a whole number. */
export function Scene(props: Props) {
  const { state, catalog, stageName, scale, offset, onWriteCode, bursts, typing } = props;
  const layout: StageLayout = LAYOUT[state.stage] ?? LAYOUT[1];
  const quiet = state.quiet_quitting;
  const light = art.asset(`stages/${state.stage}-light.png`);
  const fg = art.asset(`stages/${state.stage}-fg.png`);
  const desk = layout.founder;
  const rainSpot = WINDOW_RAIN[state.stage];
  const owned = new Set(state.upgrades);
  const rooms = roomProps(state);
  const remote = remoteStaff(state);
  const tvSpot = rooms.find((r) => r.id === "tv");
  const t = useTicker(LIFE_TICK);
  const huddle = owned.has("slack-huddles");

  // Lights go off row by row when payroll bounces, and come back on when it recovers.
  const [wasQuiet, setWasQuiet] = useState(quiet);
  const [recovered, setRecovered] = useState(false);
  if (wasQuiet !== quiet) {
    setWasQuiet(quiet);
    setRecovered(!quiet);
  }

  // Everything on screen has a key; anything that was not there when the scene first
  // rendered was just bought, so it drops in with a sparkle.
  const stations = state.staff
    .filter((s) => s.supervised && layout.stations[s.tier_id])
    .map((s) => ({ s, p: layout.stations[s.tier_id] }));
  const keys = [
    ...rooms.map((r) => `room:${r.id}`),
    ...state.upgrades.map((id) => `up:${id}`),
    ...stations.flatMap(({ s, p }) =>
      Array.from({ length: Math.min(s.quantity, p.slots) }, (_, i) => `st:${s.tier_id}:${i}`),
    ),
    ...remote.flatMap((s) =>
      Array.from({ length: s.quantity }, (_, i) => `tile:${s.tier_id}:${i}`),
    ),
  ];
  const isNew = useFirstSeen(keys);

  // Every visible person, in draw order, for idle breaks and speech bubbles.
  const people = stations.flatMap(({ s, p }) =>
    Array.from({ length: Math.min(s.quantity, p.slots) }, (_, i) => {
      const x = p.x + i * p.dx;
      return { tier: s.tier_id, wage: s.wages_per_second > 0, x, y: p.y, i };
    }),
  );

  // Who is talking right now: a person at a desk, or someone on the huddle TV.
  const b = bubbleAt(t);
  const speakers = [
    ...people.map((m) => ({
      x: m.x + 18,
      y: m.y - 9,
      lines: quiet && m.wage ? QUIET_LINES : (TIER_LINES[m.tier] ?? QUIET_LINES),
    })),
    ...(huddle && tvSpot && remote.length > 0
      ? [{ x: tvSpot.x + 28, y: tvSpot.y - 2, lines: HUDDLE_LINES }]
      : []),
  ];
  const speaker = speakers.length ? speakers[Math.floor(b.speaker * speakers.length)] : null;
  const bubble = b.visible && speaker ? { ...speaker, text: pick(speaker.lines, b.seed) } : null;

  // Where the last purchase is, for the cat.
  const bought = purchaseRect(props.lastBought, state);
  const target = bought
    ? { x: Math.round(bought.x + bought.w / 2 - CAT.w / 2), y: bought.y - CAT.h + 2 }
    : null;
  const box = contentBox(state.stage);
  const cat = useRoamingCat(
    { x: desk.x + CAT.x, y: desk.y + CAT.y },
    desk.y + FOUNDER_DESK.h - CAT.h,
    target,
    props.lastBought?.n ?? 0,
    [box.x0 + 8, box.x1 - 32],
  );

  const tierInfo = (id: string) => catalog.tiers.find((x) => x.id === id);
  const upgradeInfo = (id: string) => catalog.upgrades.find((x) => x.id === id);
  const propTip = (id: string) => {
    if (id === "tv")
      return tip(
        "Video call",
        remote.length
          ? `${remote.reduce((n, s) => n + s.quantity, 0)} working from home.`
          : "Nobody's on. The screensaver is.",
      );
    const u = upgradeInfo(id);
    return u ? tip(u.name, u.description) : {};
  };

  const canvasCls = [
    "scene__canvas",
    quiet ? "scene__canvas--quiet" : recovered ? "scene__canvas--recover" : "",
    props.cheer ? `scene__canvas--cheer-${props.cheer % 2}` : "",
    props.pan && (props.pan.x || props.pan.y) ? "scene__canvas--pan" : "",
  ].join(" ");
  const panSteps = props.pan
    ? Math.max(1, Math.round(Math.max(Math.abs(props.pan.x), Math.abs(props.pan.y)) / scale))
    : 1;

  return (
    <div
      className={canvasCls}
      style={
        {
          width: SCENE_W,
          height: SCENE_H,
          transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          "--pan-x": `${props.pan?.x ?? 0}px`,
          "--pan-y": `${props.pan?.y ?? 0}px`,
          "--pan-steps": panSteps,
        } as CSSProperties
      }
    >
      <Sprite
        className="scene__bg"
        src={art.stageBackground(state.stage)}
        w={SCENE_W}
        h={SCENE_H}
        label={`${stageName} background`}
      />
      <Ambient stage={state.stage} layer="back" />

      {rainSpot && (
        <Strip
          className="scene__rain"
          src={art.asset(`stages/${state.stage}-window-rain.png`)}
          x={rainSpot.x}
          y={rainSpot.y}
          w={rainSpot.w}
          h={rainSpot.h}
        />
      )}
      {light && <img className="sprite scene__light" src={light} alt="" draggable={false} />}

      <div className={`scene__actors scene__actors--${state.stage}`}>
        {rooms.map((r) =>
          r.id === "tv" ? null : (
            <Item key={r.id} fresh={isNew(`room:${r.id}`)} x={r.x} y={r.y} w={r.art.w} h={r.art.h}>
              <Prop art={r.art} id={r.id} x={r.x} y={r.y} hover={propTip(r.id)} />
            </Item>
          ),
        )}

        {tvSpot && (
          <Item
            fresh={isNew("room:tv")}
            x={tvSpot.x}
            y={tvSpot.y}
            w={tvSpot.art.w}
            h={tvSpot.art.h}
          >
            <Tv
              art={tvSpot.art}
              x={tvSpot.x}
              y={tvSpot.y}
              staff={remote}
              isNew={isNew}
              speaking={huddle ? t : null}
              crisp={owned.has("zoom-license")}
              orangeTab={owned.has("stack-overflow")}
              hover={propTip("tv")}
            />
            {tvProps(state).map((p) => (
              <Item
                key={p.id}
                fresh={isNew(`up:${p.id}`)}
                x={tvSpot.x + (p.art.x ?? 0)}
                y={tvSpot.y + (p.art.y ?? 0)}
                w={p.art.w}
                h={p.art.h}
              >
                <Prop
                  art={p.art}
                  id={p.id}
                  x={tvSpot.x + (p.art.x ?? 0)}
                  y={tvSpot.y + (p.art.y ?? 0)}
                  hover={propTip(p.id)}
                />
              </Item>
            ))}
          </Item>
        )}

        {stations.flatMap(({ s, p }) => {
          const shown = Math.min(s.quantity, p.slots);
          const overlays = stationProps(state, s.tier_id);
          const extra = s.quantity - shown;
          const lastX = p.x + (shown - 1) * p.dx;
          const info = tierInfo(s.tier_id);
          return [
            ...Array.from({ length: shown }, (_, i) => {
              const x = p.x + i * p.dx;
              const c = characterAt(x, p.y);
              const n = people.findIndex((m) => m.tier === s.tier_id && m.i === i);
              const mood: Mood =
                quiet && s.wages_per_second > 0 ? "slack" : isIdle(n, t) ? "idle" : "work";
              return (
                <Item
                  key={`${state.stage}-${s.tier_id}-${i}`}
                  fresh={isNew(`st:${s.tier_id}:${i}`)}
                  x={x}
                  y={c.y}
                  w={STATION.w}
                  h={CHARACTER.h}
                  className="scene__staff"
                  style={{ "--i": n } as CSSProperties}
                >
                  <Shadow x={x - 4} y={p.y + STATION.h - 4} />
                  <Sprite
                    src={art.station(s.tier_id)}
                    x={x}
                    y={p.y}
                    w={STATION.w}
                    h={STATION.h}
                    label={s.name}
                  />
                  {overlays.map((o) => (
                    <Prop
                      key={o.id}
                      art={o.art}
                      id={o.id}
                      x={x + (o.art.x ?? 0)}
                      y={p.y + (o.art.y ?? 0)}
                    />
                  ))}
                  <span
                    className="scene__hit"
                    style={{ left: x, top: c.y, width: STATION.w, height: CHARACTER.h }}
                    {...tipCard(
                      art.portrait(s.tier_id),
                      info?.name ?? s.name,
                      info?.description,
                      `${s.quantity} hired · ${quiet && s.wages_per_second > 0 ? "quietly quitting" : "at a desk"}`,
                    )}
                  />
                  <span className="scene__body">
                    <Character
                      src={art.sheet(s.tier_id)}
                      x={c.x}
                      y={c.y}
                      mood={mood}
                      delay={i * 0.23 + s.tier_id.length * 0.07}
                    />
                  </span>
                </Item>
              );
            }),
            extra > 0 && (
              <span
                key={`${s.tier_id}-more`}
                className="scene__more"
                style={{ left: lastX + STATION.w - 14, top: p.y + STATION.h - 10 }}
              >
                +{extra}
              </span>
            ),
          ];
        })}

        <Shadow x={desk.x + 14} y={desk.y + FOUNDER_DESK.h - 4} />
        <button
          type="button"
          className="scene__founder"
          style={{ left: desk.x, top: desk.y, width: FOUNDER_DESK.w, height: FOUNDER_DESK.h }}
          onClick={onWriteCode}
          aria-label="Write code at the founder's desk"
          title="Write code"
        >
          <Sprite
            src={art.founderDesk()}
            w={FOUNDER_DESK.w}
            h={FOUNDER_DESK.h}
            label="Founder's desk"
          />
          {deskProps(state, "under").map((p) => (
            <Item key={p.id} fresh={isNew(`up:${p.id}`)} {...rect(p.art)}>
              <Prop art={p.art} id={p.id} x={p.art.x ?? 0} y={p.art.y ?? 0} />
            </Item>
          ))}
          <Character
            src={art.founderSheet()}
            x={FOUNDER_OFFSET.x}
            y={FOUNDER_OFFSET.y}
            mood={quiet ? "slack" : typing ? "work" : "idle"}
            delay={0}
          />
          {deskProps(state, "over").map((p) => (
            <Item key={p.id} fresh={isNew(`up:${p.id}`)} {...rect(p.art)}>
              <Prop art={p.art} id={p.id} x={p.art.x ?? 0} y={p.art.y ?? 0} />
            </Item>
          ))}
          {!cat.away && (
            <>
              <Strip
                className="scene__cat"
                src={art.asset("founder/cat.png")}
                x={CAT.x}
                y={CAT.y}
                w={CAT.w}
                h={CAT.h}
              />
              <Strip
                className="scene__zzz"
                src={art.asset("fx/zzz.png")}
                x={ZZZ.x}
                y={ZZZ.y}
                w={ZZZ.w}
                h={ZZZ.h}
              />
            </>
          )}
          <Strip
            className="scene__steam"
            src={art.asset("fx/steam.png")}
            x={MUG_STEAM.x}
            y={MUG_STEAM.y}
            w={MUG_STEAM.w}
            h={MUG_STEAM.h}
          />
        </button>

        {cat.away && <RoamingCat pose={cat} />}
      </div>

      {light && (
        <img
          className="sprite scene__light scene__light--over"
          src={light}
          alt=""
          draggable={false}
        />
      )}
      <Dust />
      {fg && <img className="sprite scene__fg" src={fg} alt="" draggable={false} />}
      <Ambient stage={state.stage} layer="front" />

      {bursts.map((b) => (
        <div key={b.id} className="burst" style={{ left: b.x, top: b.y }}>
          <span className="burst__text">{b.text}</span>
          {b.particles.map((p, i) => (
            <span
              key={i}
              className="burst__p"
              style={
                {
                  "--dx": `${p.dx}px`,
                  "--dy": `${p.dy}px`,
                  backgroundImage: particleUrl ? `url(${particleUrl})` : undefined,
                  backgroundPositionX: `${-p.frame * 8}px`,
                  animationDelay: `${p.delay}ms`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      ))}

      {props.commit && (
        <Bubble
          key={props.commit.id}
          className="scene__commit"
          x={desk.x + 46}
          y={desk.y + 6}
          text={props.commit.text}
        />
      )}
      {bubble && (
        <Bubble
          key={`b-${b.seed}`}
          x={bubble.x}
          y={bubble.y}
          text={bubble.text}
          bounds={[box.x0 + 4, box.x1 - 4]}
        />
      )}

      {quiet && <div className="scene__dim" aria-hidden="true" />}
    </div>
  );
}

function RoamingCat({ pose }: { pose: ReturnType<typeof useRoamingCat> }) {
  const src = art.asset(pose.mode === "walk" ? "founder/cat-walk.png" : "founder/cat-sit.png");
  const fallback = art.asset("founder/cat.png");
  const frames = pose.mode === "walk" ? 6 : 4;
  return (
    <span
      className="scene__roam"
      style={
        {
          transform: `translate(${pose.x}px, ${pose.y}px)`,
          transition: `transform ${pose.ms}ms steps(${pose.steps})`,
        } as CSSProperties
      }
    >
      <span
        className={`strip anim anim--loop scene__roamcat${pose.left ? " scene__roamcat--left" : ""}`}
        style={
          {
            width: CAT.w,
            height: CAT.h,
            backgroundImage: `url(${src ?? fallback})`,
            "--w": `${CAT.w}px`,
            "--n": src ? frames : 1,
            "--dur": `${pose.mode === "walk" ? frames * 110 : frames * 700}ms`,
          } as CSSProperties
        }
      />
    </span>
  );
}

/** A speech bubble in the room (ui/bubble.png 9-slice) with the label font inside. */
function Bubble(props: {
  x: number;
  y: number;
  text: string;
  className?: string;
  bounds?: [number, number];
}) {
  // Label advance is about 6 px a character; 3 px border + 1 px padding a side.
  const w = props.text.length * 6 + 8;
  const [lo, hi] = props.bounds ?? [0, SCENE_W];
  const left = Math.round(Math.min(Math.max(props.x - w / 2, lo), hi - w));
  return (
    <span
      className={`scene__bubble ${props.className ?? ""}`}
      style={{ left, top: props.y - 14, width: w }}
      aria-hidden="true"
    >
      {props.text}
    </span>
  );
}

const particleUrl = art.asset("fx/code-particle.png");

/** Slow motes of dust drifting through the lamp light. Native pixels, so they stay crisp. */
function Dust() {
  const motes = useMemo(
    () =>
      Array.from({ length: 18 }, (_, i) => {
        const r = (n: number) => {
          const v = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
          return v - Math.floor(v);
        };
        return {
          left: Math.round(60 + r(1) * 360),
          top: Math.round(40 + r(2) * 170),
          duration: 9 + r(3) * 10,
          delay: -r(4) * 18,
          bright: r(5) > 0.7,
        };
      }),
    [],
  );
  return (
    <div className="dust" aria-hidden="true">
      {motes.map((m, i) => (
        <span
          key={i}
          className={`dust__mote${m.bright ? " dust__mote--bright" : ""}`}
          style={{
            left: m.left,
            top: m.top,
            animationDuration: `${m.duration}s`,
            animationDelay: `${m.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

function Sprite(props: {
  src?: string;
  x?: number;
  y?: number;
  w: number;
  h: number;
  label: string;
  className?: string;
}) {
  const style: CSSProperties = {
    left: props.x ?? 0,
    top: props.y ?? 0,
    width: props.w,
    height: props.h,
  };
  const cls = `sprite ${props.className ?? ""}`;
  if (props.src)
    return <img className={cls} src={props.src} style={style} alt="" draggable={false} />;
  return (
    <div className={`${cls} sprite--placeholder`} style={style}>
      <span>
        {props.label}
        <br />
        {props.w}×{props.h}
      </span>
    </div>
  );
}

const shadowUrl = art.asset("ui/shadow-desk.png");

/** A soft pixel contact shadow under a desk, so sprites sit on the floor. */
function Shadow({ x, y }: { x: number; y: number }) {
  if (!shadowUrl) return null;
  return (
    <img className="sprite scene__shadow" src={shadowUrl} style={{ left: x, top: y }} alt="" />
  );
}

/** A horizontal frame strip animated by CSS (the class decides the timing). */
function Strip(props: {
  src?: string;
  x: number;
  y: number;
  w: number;
  h: number;
  className: string;
}) {
  if (!props.src) return null;
  return (
    <span
      className={`strip ${props.className}`}
      style={{
        left: props.x,
        top: props.y,
        width: props.w,
        height: props.h,
        backgroundImage: `url(${props.src})`,
      }}
    />
  );
}

type Mood = "idle" | "work" | "slack";

/**
 * A character sheet of 32×48 frames. v2 sheets have 8 frames (idle 0–1, typing 2–5,
 * slack 6–7); v1 sheets have 4 (idle, work ×2, slack). The frame count comes from the
 * image width, so either works.
 */
function Character(props: { src?: string; x: number; y: number; mood: Mood; delay: number }) {
  const frames = useFrameCount(props.src, CHARACTER.w);
  const base: CSSProperties = {
    left: props.x,
    top: props.y,
    width: CHARACTER.w,
    height: CHARACTER.h,
  };
  if (!props.src)
    return (
      <div className={`character character--placeholder character--${props.mood}`} style={base} />
    );
  const [from, count] = frameRange(frames, props.mood);
  return (
    <div
      className={`character character--${props.mood}`}
      style={
        {
          ...base,
          backgroundImage: `url(${props.src})`,
          "--from": `${-from * CHARACTER.w}px`,
          "--to": `${-(from + count) * CHARACTER.w}px`,
          animationTimingFunction: `steps(${count})`,
          animationDuration: `${props.mood === "work" ? count * 0.12 : count * 0.8}s`,
          animationDelay: `${props.delay}s`,
        } as CSSProperties
      }
    />
  );
}

function frameRange(frames: number, mood: Mood): [number, number] {
  if (frames >= 8) return mood === "work" ? [2, 4] : mood === "slack" ? [6, 2] : [0, 2];
  return mood === "work" ? [1, 2] : mood === "slack" ? [3, 1] : [0, 1];
}

const frameCache = new Map<string, number>();

function useFrameCount(src: string | undefined, frameW: number) {
  const [count, setCount] = useState(() => (src ? (frameCache.get(src) ?? 4) : 4));
  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => {
      const n = Math.max(1, Math.round(img.naturalWidth / frameW));
      frameCache.set(src, n);
      setCount(n);
    };
    img.src = src;
  }, [src, frameW]);
  return count;
}

const rect = (a: PropArt) => ({ x: a.x ?? 0, y: a.y ?? 0, w: a.w, h: a.h });

type Hover = ReturnType<typeof tip> | Record<string, never>;

/**
 * Wraps something that can be bought. When it is new, it drops in and a sparkle plays
 * over it once.
 */
function Item(props: {
  fresh: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const sparkle = props.fresh ? propArt("sparkle") : undefined;
  const src = propUrl(sparkle?.file);
  return (
    <div
      className={`scene__item${props.fresh ? " scene__item--new" : ""} ${props.className ?? ""}`}
      style={props.style}
    >
      {props.children}
      {sparkle && src && (
        <Anim
          className="scene__sparkle"
          src={src}
          x={Math.round(props.x + props.w / 2 - sparkle.w / 2)}
          y={Math.round(props.y + props.h / 2 - sparkle.h / 2)}
          w={sparkle.w}
          h={sparkle.h}
          frames={sparkle.frames ?? 1}
          ms={sparkle.ms ?? 70}
        />
      )}
    </div>
  );
}

/** A prop from the manifest, animated if it has frames; a labelled box until the art exists. */
function Prop(props: { art: PropArt; id: string; x: number; y: number; hover?: Hover }) {
  const { art: a, id, x, y } = props;
  const src = propUrl(a.file);
  if (!src) return <Sprite x={x} y={y} w={a.w} h={a.h} label={id} className="sprite--prop" />;
  return (
    <Anim
      className={`scene__prop prop--${id}${props.hover ? " scene__prop--hover" : ""}`}
      src={src}
      x={x}
      y={y}
      w={a.w}
      h={a.h}
      frames={a.frames ?? 1}
      ms={a.ms ?? 200}
      hover={props.hover}
    />
  );
}

/** A horizontal strip of `frames` frames, looped with steps() (one frame: a still). */
function Anim(props: {
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
  frames: number;
  ms: number;
  className: string;
  hover?: Hover;
}) {
  return (
    <span
      className={`strip anim ${props.frames > 1 ? "anim--loop " : ""}${props.className}`}
      {...props.hover}
      style={
        {
          left: props.x,
          top: props.y,
          width: props.w,
          height: props.h,
          backgroundImage: `url(${props.src})`,
          "--w": `${props.w}px`,
          "--n": props.frames,
          "--dur": `${props.frames * props.ms}ms`,
        } as CSSProperties
      }
    />
  );
}

const LARGE_TILE = 21;
const largeFace = (tier: string) => art.asset(`props/faces/large/${tier}.png`);

/**
 * The wall TV: one video tile per remote hire, "+N" when they don't fit. With only one
 * or two people on the call the faces are big. Huddles add a speaking ring that hops
 * between tiles; without Zoom the picture is grainy.
 */
function Tv(props: {
  art: PropArt;
  x: number;
  y: number;
  staff: { tier_id: string; quantity: number; name: string }[];
  isNew(key: string): boolean;
  speaking: number | null;
  crisp: boolean;
  orangeTab: boolean;
  hover?: Hover;
}) {
  const { art: a } = props;
  const screen = a.screen ?? { x: 4, y: 4, w: a.w - 8, h: a.h - 8 };
  const people = props.staff.flatMap((s) =>
    Array.from({ length: s.quantity }, (_, i) => ({ tier: s.tier_id, name: s.name, i })),
  );
  const big =
    people.length > 0 &&
    people.length <= 2 &&
    people.every((p) => largeFace(p.tier)) &&
    screen.h >= LARGE_TILE;
  const tile = big ? LARGE_TILE : TV_TILE;
  const cols = Math.max(1, Math.floor((screen.w + TV_GAP) / (tile + TV_GAP)));
  const rows = Math.max(1, Math.floor((screen.h + TV_GAP) / (tile + TV_GAP)));
  const max = Math.min(TV_MAX_TILES, cols * rows);
  const overflow = people.length > max ? people.length - (max - 1) : 0;
  const tiles = overflow ? people.slice(0, max - 1) : people;
  // Centre the grid of tiles in the screen.
  const count = tiles.length + (overflow ? 1 : 0);
  const used = Math.min(cols, count);
  const usedRows = Math.ceil(count / cols);
  const gx = props.x + screen.x + Math.floor((screen.w - (used * (tile + TV_GAP) - TV_GAP)) / 2);
  const gy =
    props.y + screen.y + Math.floor((screen.h - (usedRows * (tile + TV_GAP) - TV_GAP)) / 2);
  const at = (n: number): CSSProperties => ({
    left: gx + (n % cols) * (tile + TV_GAP),
    top: gy + Math.floor(n / cols) * (tile + TV_GAP),
    width: tile,
    height: tile,
  });
  const idle = a.idle;
  const idleSrc = propUrl(idle?.file);
  const grain = grainUrl();

  return (
    <>
      <Prop art={a} id="tv" x={props.x} y={props.y} hover={props.hover} />
      {tiles.length === 0 && idle && idleSrc && (
        <Anim
          className="scene__tv-idle"
          src={idleSrc}
          x={props.x + screen.x}
          y={props.y + screen.y}
          w={screen.w}
          h={screen.h}
          frames={idle.frames ?? 1}
          ms={idle.ms ?? 400}
        />
      )}
      {tiles.map((p, n) => {
        const src = big ? largeFace(p.tier) : faceUrl(p.tier);
        const talking = props.speaking !== null && props.speaking % tiles.length === n;
        const cls = [
          "tile",
          props.crisp ? "" : "tile--grainy",
          talking ? "tile--talking" : "",
          props.orangeTab && p.tier === "junior-dev" ? "tile--tab" : "",
          props.isNew(`tile:${p.tier}:${p.i}`) ? "tile--new" : "",
        ].join(" ");
        return (
          <span key={`${p.tier}-${p.i}`} className={cls} style={at(n)} {...props.hover}>
            {src ? <img src={src} alt="" draggable={false} /> : p.tier.slice(0, 2)}
            {!props.crisp && grain && (
              <span
                className="tile__grain"
                style={{
                  backgroundImage: `url(${grain})`,
                  left: hash(props.speaking ?? 0) > 0.5 ? -1 : 0,
                }}
              />
            )}
          </span>
        );
      })}
      {overflow > 0 && (
        <span className="tile tile--more" style={at(tiles.length)}>
          +{overflow}
        </span>
      )}
    </>
  );
}
