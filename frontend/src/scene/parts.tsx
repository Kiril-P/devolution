import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import type { tip } from "../components/Tooltip";
import * as art from "./assets";
import { CHARACTER } from "./layout";
import { propArt, propUrl, type PropArt } from "./props";

// The building blocks of the scene: sprites, strips, characters, props and the wrapper
// that makes anything newly bought drop in with a sparkle.

export const particleUrl = art.asset("fx/code-particle.png");

/** Slow motes of dust drifting through the lamp light. Native pixels, so they stay crisp. */
export function Dust() {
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

export function Sprite(props: {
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

export const shadowUrl = art.asset("ui/shadow-desk.png");

/** A soft pixel contact shadow under a desk, so sprites sit on the floor. */
export function Shadow({ x, y }: { x: number; y: number }) {
  if (!shadowUrl) return null;
  return (
    <img className="sprite scene__shadow" src={shadowUrl} style={{ left: x, top: y }} alt="" />
  );
}

/** A horizontal frame strip animated by CSS (the class decides the timing). */
export function Strip(props: {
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

export type Mood = "idle" | "work" | "slack";

/**
 * A character sheet of 32×48 frames. v2 sheets have 8 frames (idle 0–1, typing 2–5,
 * slack 6–7); v1 sheets have 4 (idle, work ×2, slack). The frame count comes from the
 * image width, so either works.
 */
export function Character(props: {
  src?: string;
  x: number;
  y: number;
  mood: Mood;
  delay: number;
}) {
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

export function frameRange(frames: number, mood: Mood): [number, number] {
  if (frames >= 8) return mood === "work" ? [2, 4] : mood === "slack" ? [6, 2] : [0, 2];
  return mood === "work" ? [1, 2] : mood === "slack" ? [3, 1] : [0, 1];
}

export const frameCache = new Map<string, number>();

export function useFrameCount(src: string | undefined, frameW: number) {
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

export const rect = (a: PropArt) => ({ x: a.x ?? 0, y: a.y ?? 0, w: a.w, h: a.h });

export type Hover = ReturnType<typeof tip> | Record<string, never>;

/**
 * Wraps something that can be bought. When it is new, it drops in and a sparkle plays
 * over it once.
 */
export function Item(props: {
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
export function Prop(props: { art: PropArt; id: string; x: number; y: number; hover?: Hover }) {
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
export function Anim(props: {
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
