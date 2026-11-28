import { PRIORITIES } from "../game/tycoon";
import { tip } from "./Tooltip";

interface Props {
  /** The project's name, for screen readers. */
  name: string;
  level: number;
  onChange(level: number): void;
}

/**
 * Priority as signal bars: a pause square, then three bars that grow (Low, Normal, High).
 * The share it buys is shown once, on the split bar above all projects, so a click here
 * visibly moves every project's share at once.
 */
export function PrioritySwitch({ name, level, onChange }: Props) {
  return (
    <div className="prio" role="radiogroup" aria-label={`${name} priority`}>
      {PRIORITIES.map((label, i) => (
        <button
          key={label}
          type="button"
          role="radio"
          aria-checked={i === level}
          aria-label={label}
          className={`prio__pip prio__pip--${i}${i === 0 ? (level === 0 ? " prio__pip--on" : "") : i <= level ? " prio__pip--on" : ""}`}
          onClick={() => {
            if (i !== level) onChange(i);
          }}
          {...tip(label, i === 0 ? "Gets no new code." : `Gets ${i}× what a Low project gets.`)}
        />
      ))}
      <span className="prio__label">{PRIORITIES[level]}</span>
    </div>
  );
}

/** Every unfinished project's share of new code, as one bar of coloured segments. */
export function SplitBar(props: {
  parts: { id: string; name: string; share: number; lane: number }[];
}) {
  return (
    <div className="split" aria-label="How new code is split">
      {props.parts.map((p) =>
        p.share > 0 ? (
          <span
            key={p.id}
            className={`split__part lane-${p.lane}`}
            style={{ flexGrow: p.share }}
            {...tip(p.name, `${Math.round(p.share * 100)}% of new code`)}
          >
            {Math.round(p.share * 100)}%
          </span>
        ) : null,
      )}
    </div>
  );
}
