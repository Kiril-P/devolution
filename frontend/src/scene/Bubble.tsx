import { SCENE_W } from "./layout";

/** A speech bubble in the room (ui/bubble.png 9-slice) with the label font inside. */
export function Bubble(props: {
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
