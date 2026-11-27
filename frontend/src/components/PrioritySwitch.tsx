import { PRIORITIES } from "../game/tycoon";
import { tip } from "./Tooltip";

interface Props {
  /** The project's name, for screen readers. */
  name: string;
  level: number;
  /** The share of new code this project gets now, 0..1. */
  share: number;
  onChange(level: number): void;
}

const PRIORITY_TIP =
  "Your clicks and the team's code are split between projects by priority. High gets three times what Low gets; Pause gets none.";

/**
 * Four fixed buttons, one per priority level. A range input was used before: its track
 * was ~70 px for four stops and resized as the label next to it changed width, so the
 * value flickered under the cursor while dragging, and a focused range swallowed Space.
 */
export function PrioritySwitch({ name, level, share, onChange }: Props) {
  return (
    <div className="prio">
      <div className="prio__head">
        <span className="prio__label" {...tip("Priority", PRIORITY_TIP)}>
          Priority
        </span>
        <span className="prio__share">{Math.round(share * 100)}% of new code</span>
      </div>
      <div className="prio__seg" role="radiogroup" aria-label={`${name} priority`}>
        {PRIORITIES.map((label, i) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={i === level}
            className={`prio__opt${i === level ? " prio__opt--on" : ""}`}
            onClick={() => {
              if (i !== level) onChange(i);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
