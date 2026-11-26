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
  /** Said his piece: he turns round and walks out. */
  leaving: boolean;
  /** The game knows he's talking: clicks and Space now move him on. */
  talking: boolean;
  next(): void;
  /** During the tutorial: jump to the assignment. */
  skip?: () => void;
  /** He has walked in and starts talking. */
  arrived(): void;
  /** He's out of the room. */
  done(): void;
}

const W = 32;
const H = 48;
/** Walking speed in scene pixels a second. */
const SPEED = 90;
const BUBBLE_W = 132;

const reduceMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

type Phase = "in" | "talk" | "out";

export function WalkingProfessor(props: {
  talk: ProfessorTalk;
  /** Where he stops: his top-left in scene pixels. */
  x: number;
  y: number;
  /** The bubble stays between these x values. */
  bounds: [number, number];
}) {
  const { talk, x, y } = props;
  const { done } = talk;
  const from = -W;
  const ms = Math.round(((x - from) / SPEED) * 1000);
  const [walk, setWalk] = useState<{ id: string; at: number; phase: Phase }>({
    id: "",
    at: from,
    phase: "in",
  });
  // Adjusting state while rendering: a new visit starts at the edge, and the last line
  // sends him back out the way he came.
  if (walk.id !== talk.id)
    setWalk({ id: talk.id, at: from, phase: reduceMotion() ? "talk" : "in" });
  else if (talk.leaving && walk.phase !== "out") setWalk({ ...walk, at: x, phase: "out" });

  useEffect(() => {
    if (walk.phase === "talk") return;
    if (walk.phase === "out" && reduceMotion()) {
      done();
      return;
    }
    const goal = walk.phase === "in" ? x : from;
    // Two frames, so the browser paints where he starts before the walk.
    let f = requestAnimationFrame(() => {
      f = requestAnimationFrame(() => setWalk((w) => ({ ...w, at: goal })));
    });
    const t = window.setTimeout(() => {
      if (walk.phase === "in") setWalk((w) => ({ ...w, at: x, phase: "talk" }));
      else done();
    }, ms);
    return () => {
      cancelAnimationFrame(f);
      window.clearTimeout(t);
    };
  }, [walk.id, walk.phase, x, from, ms, done]);

  // Once he stands still: tell the game (so clicks and Space now move him on), and a
  // knock, which is silent while muted.
  const { arrived } = talk;
  useEffect(() => {
    if (walk.phase !== "talk") return;
    arrived();
    audio.play("ring");
  }, [walk.phase, walk.id, arrived]);

  const talking = walk.phase === "talk";
  const src = art.asset("fx/professor.png");
  const [lo, hi] = props.bounds;
  const left = Math.round(Math.min(Math.max(x + W / 2 - BUBBLE_W / 2, lo), hi - BUBBLE_W));
  return (
    <>
      <span
        className="scene__prof"
        style={{
          transform: `translate(${walk.at}px, ${y}px)`,
          transition: talking ? "none" : `transform ${ms}ms steps(${Math.max(1, x - from)})`,
        }}
        aria-hidden="true"
      >
        <span
          className={`strip scene__prof-sprite scene__prof-sprite--${talking ? "talk" : "walk"}${walk.phase === "out" ? " scene__prof-sprite--back" : ""}`}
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
      {/* The bubble waits until the game knows he's talking, so its first click counts. */}
      {talking && talk.talking && (
        <div
          key={`${talk.id}-${talk.line}`}
          className="scene__profbubble"
          style={{ left, top: y - 4, width: BUBBLE_W }}
        >
          <button
            type="button"
            className="scene__profbubble-main"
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
          </button>
          {talk.skip && (
            <button
              type="button"
              className="scene__profbubble-skip"
              onClick={() => {
                audio.play("tick");
                talk.skip?.();
              }}
            >
              Skip
            </button>
          )}
          <span className="scene__profbubble-tail" style={{ left: Math.round(x + W / 2 - left) }} />
        </div>
      )}
    </>
  );
}
