import { useEffect, useState, type CSSProperties } from "react";
import { audio } from "../audio";
import type { CoachLine } from "../app/coach";
import * as art from "../scene/assets";

// Borja's coach box at the bottom of the room: his portrait (fx/borja.png, 4 frames of
// 48×48 from art/sprites/borja/snap.py) next to what he says. A line types out while he
// talks (frames 0/1), then he rests: finger up (2) on a new topic, smug (0) after his
// other lines, pointing with his marker (3) at the step he wants done. Click the box for
// his next line; the step itself stays until the player has done it. Layout only: what
// he says comes from app/coach.ts.

const SIZE = 48;
/** Letters a second while a line types out. */
const CPS = 45;

const reduceMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/** How much of `text` is showing: it types out, unless motion is reduced. */
function useTyped(text: string) {
  const [shown, setShown] = useState({ text, n: reduceMotion() ? text.length : 0 });
  // Adjusting state while rendering: a new line starts empty.
  if (shown.text !== text) setShown({ text, n: reduceMotion() ? text.length : 0 });
  const n = shown.text === text ? shown.n : 0;
  useEffect(() => {
    if (n >= text.length) return;
    const t = window.setTimeout(
      () => setShown((s) => (s.text === text ? { ...s, n: s.n + 1 } : s)),
      1000 / CPS,
    );
    return () => window.clearTimeout(t);
  }, [n, text]);
  return { n, done: n >= text.length, finish: () => setShown({ text, n: text.length }) };
}

export function Coach({ coach }: { coach: CoachLine }) {
  const { text, task, line, count, next } = coach;
  const typed = useTyped(text);
  const src = art.asset("fx/borja.png");

  // A knock when he has something new to say (silent while muted).
  const fresh = count > 1 && line === 0;
  useEffect(() => {
    if (fresh) audio.play("ring");
  }, [fresh, coach.stepId]);

  if (coach.minimised)
    return (
      <button
        type="button"
        className="coach-mini"
        onClick={coach.restore}
        aria-label="Borja: show the next step"
        title="Borja: show the next step"
      >
        <span
          className="coach__face"
          style={{ backgroundImage: src ? `url(${src})` : undefined } as CSSProperties}
        />
      </button>
    );

  const frame = !typed.done ? null : task ? 3 : line === 0 ? 2 : 0;
  const click = () => {
    if (!typed.done) typed.finish();
    else if (!task) {
      audio.play("tick");
      next();
    }
  };
  return (
    <aside className={`coach${task ? " coach--task" : ""}`} aria-label="Borja">
      <span
        className={`coach__face${frame === null ? " coach__face--talk" : ""}`}
        aria-hidden="true"
        style={
          {
            backgroundImage: src ? `url(${src})` : undefined,
            "--frame": frame ?? 0,
            "--size": SIZE,
          } as CSSProperties
        }
      />
      <div className="coach__box">
        <span className="coach__name">Prof. Borja</span>
        <button
          type="button"
          className="coach__text"
          onClick={click}
          aria-label={task ? text : `${text} (continue)`}
        >
          {/* The whole line holds the box's size; the typed part is drawn over it. */}
          <span className="coach__ghost" aria-hidden="true">
            {text}
          </span>
          <span className="coach__typed" aria-hidden="true">
            {text.slice(0, typed.n)}
          </span>
        </button>
        <span className="coach__more" aria-hidden="true">
          {task ? (count > 1 ? "Your move." : "") : `${line + 1}/${count} ▸`}
        </span>
      </div>
      <button
        type="button"
        className="coach__hide"
        onClick={coach.minimise}
        aria-label="Hide Borja"
        title="Hide Borja"
      >
        –
      </button>
    </aside>
  );
}
