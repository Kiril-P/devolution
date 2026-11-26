import { useEffect } from "react";
import { audio } from "../audio";
import { Window } from "./shell";

// The professor's visit: a portrait, one line at a time, a button to move on. A
// generic stand-in until we have art for him.

export function ProfessorVisit(props: {
  id: string;
  title: string;
  text: string;
  line: number;
  count: number;
  next(): void;
}) {
  const { id, line, count, next } = props;
  // A knock when he arrives. audio.play is silent while muted.
  useEffect(() => audio.play("ring"), [id]);
  const last = line + 1 >= count;
  return (
    <div className="prof" role="dialog" aria-modal="true" aria-label={props.title}>
      <Window title="OFFICE_HOURS.TXT" className="prof__win">
        <div className="prof__body">
          <ProfessorPortrait />
          <div className="prof__speech">
            <p className="prof__name">{props.title}</p>
            <p className="prof__text" aria-live="polite">
              {props.text}
            </p>
            <button
              type="button"
              className="btn prof__next"
              // Focused so Space and Enter move on instead of writing code.
              autoFocus
              onClick={() => {
                audio.play("tick");
                next();
              }}
            >
              {last ? (id === "intro" ? "Challenge accepted" : "Yes, Professor") : "Go on…"}
            </button>
          </div>
        </div>
      </Window>
    </div>
  );
}

/** 16×16 pixel professor: grey hair, glasses, mortarboard. */
function ProfessorPortrait() {
  const px: [number, number, number, number, string][] = [
    [3, 1, 10, 2, "var(--cat-0)"], // mortarboard
    [6, 0, 4, 1, "var(--cat-0)"],
    [12, 3, 1, 4, "var(--amber-3)"], // tassel
    [4, 3, 8, 2, "var(--beige-2)"], // hair
    [4, 5, 8, 6, "var(--skin-2)"], // face
    [3, 5, 1, 3, "var(--beige-2)"],
    [12, 5, 1, 3, "var(--beige-2)"],
    [5, 6, 2, 2, "var(--night-2)"], // glasses
    [9, 6, 2, 2, "var(--night-2)"],
    [7, 6, 2, 1, "var(--night-2)"],
    [6, 7, 1, 1, "var(--cyan-3)"], // a glint in each lens
    [10, 7, 1, 1, "var(--cyan-3)"],
    [6, 9, 4, 1, "var(--skin-0)"], // smirk
    [9, 8, 1, 1, "var(--skin-0)"],
    [3, 11, 10, 5, "var(--dusk-2)"], // jacket
    [7, 11, 2, 3, "var(--ivory)"], // shirt
  ];
  return (
    <svg className="prof__face" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden="true">
      {px.map(([x, y, w, h, fill], i) => (
        <rect key={i} x={x} y={y} width={w} height={h} fill={fill} />
      ))}
    </svg>
  );
}
