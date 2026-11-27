import { Dialog } from "../app/overlays";
import { formatNumber } from "../format";
import { levelRoadmap } from "../game/levels";
import type { Content, Save } from "../game/model";
import { levelOf, levelTitle } from "../game/rules";

/** The studio level and what every level opens (opened from the LV badge in the header). */
export function Levels(props: { content: Content; save: Save; onClose(): void }) {
  const { content: c, save } = props;
  const level = levelOf(c, save.xp);
  const steps = levelRoadmap(c);
  return (
    <Dialog
      title={`Level ${level} · ${levelTitle(c, level)}`}
      kicker="Studio level"
      className="levels"
      onClose={props.onClose}
    >
      <p className="away__note muted">
        Delivered contracts and published apps give experience. Every level opens something new.
      </p>
      <ol className="levels__list">
        {steps.map((s) => {
          const state = s.level <= level ? "done" : s.level === level + 1 ? "next" : "later";
          return (
            <li key={s.level} className={`levels__row levels__row--${state}`}>
              <span className="levels__head">
                <span className="levels__num">{state === "done" ? "✓" : `LV ${s.level}`}</span>
                <span className="levels__title">{s.title}</span>
                {state === "next" && (
                  <span className="levels__xp">
                    {formatNumber(Math.max(0, s.xp - save.xp))} XP to go
                  </span>
                )}
              </span>
              {s.unlocks.length > 0 && (
                <ul className="levels__unlocks">
                  {s.unlocks.map((u) => (
                    <li key={u}>{u}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      <div className="dialog__actions">
        <button type="button" className="btn" onClick={props.onClose} autoFocus>
          Close
        </button>
      </div>
    </Dialog>
  );
}
