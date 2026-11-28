import type { Content, Save } from "../game/model";
import type { Derived } from "../game/rules";
import { blockable, tip } from "./Tooltip";
import { Empty, gameAndRealTime, gameTime, loc, money, realTime } from "./ui";

export const SLOTS_FULL =
  "Every project slot is busy. Finish a project, or move office for more slots.";

/** The job board (design §5): fixed payout, a LOC target, bugs to clear. */
export function Contracts(props: {
  content: Content;
  save: Save;
  derived: Derived;
  onAccept(offerId: string): void;
}) {
  const { content: c, save, derived: d } = props;
  const capacity = d.teamLps + c.balance.assumed_clicks * d.locPerClick;
  return (
    <div className="board">
      {save.offers.length === 0 && (
        <Empty>No offers right now. New ones come in every week or so.</Empty>
      )}
      <ul className="rows">
        {save.offers.map((o) => {
          const time = o.loc / Math.max(1, capacity);
          const left = Math.max(0, o.expires_day - save.day);
          return (
            <li key={o.id} className={`offer offer--${o.tier}`}>
              <div className="offer__main">
                <span className={`chip chip--${o.tier}`}>{o.tier}</span>
                <span
                  className="offer__title"
                  {...tip(o.title, o.client, `Expires in ${gameTime(c, left)}.`)}
                >
                  {o.title}
                </span>
              </div>
              <span className="money offer__pay">{money(o.payout)}</span>
              <div className="offer__facts">
                <span
                  className="loc"
                  {...tip("Size", `About ${realTime(time)} at your current speed.`)}
                >
                  {loc(o.loc)}
                </span>
                <span className="bad">🐞{o.bugs}</span>
                <span
                  className="muted"
                  {...tip(
                    "Deadline",
                    `Due ${gameAndRealTime(c, o.deadline_days)} after you take it.`,
                    "Late delivery pays 70%.",
                  )}
                >
                  {gameTime(c, o.deadline_days)}
                </span>
                {left <= 7 && <span className="offer__soon">expires soon</span>}
              </div>
              <button
                type="button"
                className="btn"
                {...blockable(d.freeSlots === 0 && SLOTS_FULL, () => props.onAccept(o.id))}
              >
                Take it
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
