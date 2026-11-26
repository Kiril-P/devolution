import { useEffect, useState, type CSSProperties } from "react";
import { audio } from "../audio";
import * as art from "./assets";

// The Professor in the room: he walks in from the left edge, stops next to the founder's
// desk and talks in a speech bubble. Click the bubble (or press Space) for the next line.
// Sheet: fx/professor.png, frames 0-7 walk, 8-9 talk (art/sprites/professor.py).

export interface ProfessorTalk {
  id: string;
  title: string;
  text: string;
  line: number;
  count: number;
  next(): void;
}

const W = 32;
const H = 48;
/** Walking speed in scene pixels a second. */
const SPEED = 90;
const BUBBLE_W = 132;

const reduceMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

export function WalkingProfessor(props: {
  talk: ProfessorTalk;
  /** Where he stops: his top-left in scene pixels. */
  x: number;
  y: number;
  /** The bubble stays between these x values. */
  bounds: [number, number];
}) {
  const { talk, x, y } = props;
  const from = -W;
  const ms = Math.round(((x - from) / SPEED) * 1000);
  const [walk, setWalk] = useState({ id: "", at: from, arrived: false });
  // A new visit starts at the edge again (adjusting state while rendering).
  if (walk.id !== talk.id) setWalk({ id: talk.id, at: from, arrived: reduceMotion() });

  useEffect(() => {
    if (walk.arrived) return;
    // Two frames, so the browser paints him at the edge before the walk starts.
    let f = requestAnimationFrame(() => {
      f = requestAnimationFrame(() => setWalk((w) => ({ ...w, at: x })));
    });
    const t = window.setTimeout(() => setWalk((w) => ({ ...w, arrived: true })), ms);
    return () => {
      cancelAnimationFrame(f);
      window.clearTimeout(t);
    };
  }, [talk.id, walk.arrived, x, ms]);

  // A knock when he starts talking; silent while muted.
  useEffect(() => {
    if (walk.arrived) audio.play("ring");
  }, [walk.arrived, talk.id]);

  const at = walk.arrived ? x : walk.at;
  const src = art.asset("fx/professor.png");
  const [lo, hi] = props.bounds;
  const left = Math.round(Math.min(Math.max(x + W / 2 - BUBBLE_W / 2, lo), hi - BUBBLE_W));
  return (
    <>
      <span
        className="scene__prof"
        style={{
          transform: `translate(${at}px, ${y}px)`,
          transition: walk.arrived ? "none" : `transform ${ms}ms steps(${Math.max(1, x - from)})`,
        }}
        aria-hidden="true"
      >
        <span
          className={`strip scene__prof-sprite scene__prof-sprite--${walk.arrived ? "talk" : "walk"}`}
          style={
            {
              width: W,
              height: H,
              backgroundImage: src ? `url(${src})` : undefined,
              "--w": `${W}px`,
              "--n": 8,
              "--dur": "880ms",
            } as CSSProperties
          }
        />
      </span>
      {walk.arrived && (
        <button
          type="button"
          key={`${talk.id}-${talk.line}`}
          className="scene__profbubble"
          style={{ left, top: y - 4, width: BUBBLE_W }}
          aria-label={`${talk.title}: ${talk.text} (continue)`}
          onClick={() => {
            audio.play("tick");
            talk.next();
          }}
        >
          <span className="scene__profbubble-name">{talk.title}</span>
          <span className="scene__profbubble-text">{talk.text}</span>
          <span className="scene__profbubble-more">
            {talk.line + 1}/{talk.count} ▸
          </span>
          <span className="scene__profbubble-tail" style={{ left: Math.round(x + W / 2 - left) }} />
        </button>
      )}
    </>
  );
}
