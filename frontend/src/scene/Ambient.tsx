import { useEffect, useState, type CSSProperties } from "react";
import { asset } from "./assets";

// Living-background loops per stage (art/stages/ambient/README.md): rain, blinking
// windows, a mouse on the pipe, headlights, the turning Earth.

export interface AmbientItem {
  file: string;
  x: number;
  y: number;
  w: number;
  h: number;
  frames?: number;
  ms?: number;
  layer?: "back" | "front";
  blend?: "normal" | "screen";
  /** Play once every `period` ms instead of looping forever. */
  period?: number;
  /** Move by dx, dy over `duration` ms (in whole scene pixels), then hide. */
  move?: { dx: number; dy: number; duration: number };
}

const manifests = import.meta.glob<Record<string, AmbientItem[]>>(
  "../assets/stages/ambient/ambient.json",
  { eager: true, import: "default" },
);
const AMBIENT: Record<string, AmbientItem[]> = Object.values(manifests)[0] ?? {};

export function Ambient({ stage, layer }: { stage: number; layer: "back" | "front" }) {
  const items = (AMBIENT[String(stage)] ?? []).filter((a) => (a.layer ?? "back") === layer);
  return (
    <>
      {items.map((a, i) => (
        <AmbientLoop key={`${stage}-${i}-${a.file}`} item={a} />
      ))}
    </>
  );
}

function AmbientLoop({ item: a }: { item: AmbientItem }) {
  const run = usePeriod(a.period);
  const src = asset(`stages/ambient/${a.file}`);
  if (!src || (a.period && run === 0)) return null;
  const frames = a.frames ?? 1;
  const loopMs = frames * (a.ms ?? 120);
  const once = Boolean(a.period);
  const steps = a.move ? Math.max(1, Math.abs(a.move.dx), Math.abs(a.move.dy)) : 1;
  const cls = [
    "strip",
    "amb",
    frames > 1 ? (once && !a.move ? "amb--once" : "anim--loop") : "",
    a.move ? "amb--move" : "",
    a.blend === "screen" ? "amb--screen" : "",
  ].join(" ");
  return (
    <span
      key={run}
      className={cls}
      aria-hidden="true"
      style={
        {
          left: a.x,
          top: a.y,
          width: a.w,
          height: a.h,
          backgroundImage: `url(${src})`,
          "--w": `${a.w}px`,
          "--n": frames,
          "--dur": `${loopMs}ms`,
          "--dx": `${a.move?.dx ?? 0}px`,
          "--dy": `${a.move?.dy ?? 0}px`,
          "--mdur": `${a.move?.duration ?? 0}ms`,
          "--msteps": steps,
        } as CSSProperties
      }
    />
  );
}

/** 0 until a third of the first period has passed, then counts plays. */
function usePeriod(period?: number) {
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!period) return;
    // One room clock: strips with the same period (the three headlight panes) start
    // together, so a car crosses all of them in one pass.
    const first = window.setTimeout(() => setRun((n) => n + 1), Math.round(period * 0.35));
    const id = window.setInterval(() => setRun((n) => n + 1), period);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [period]);
  return period ? run : 1;
}
