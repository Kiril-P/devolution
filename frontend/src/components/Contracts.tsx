import type { Content, Save } from "../game/model";
import type { Derived } from "../game/rules";
import { levelOf, rateAt } from "../game/rules";
import { tip } from "./Tooltip";
import { Empty, gameAndRealTime, gameTime, loc, money, realTime } from "./ui";

/** The job board (design §5): fixed payout, a LOC target, bugs to clear. */
export function Contracts(props: {
  content: Content;
  save: Save;
  derived: Derived;
  onAccept(offerId: string): void;
}) {
  const { content: c, save, derived: d } = props;
  const level = levelOf(c, save.xp);
  const capacity = d.teamLps + c.balance.assumed_clicks * d.locPerClick;
  const tiers = (["small", "medium", "large"] as const).map((t) => ({
    t,
    level: c.balance.contracts[t].level,
  }));
  return (
    <div className="board">
      <p className="board__intro muted">
        Clients pay on delivery. Offers grow with your studio and the era: right now about{" "}
        {money(rateAt(c, save.day))} per line.{" "}
        {tiers
          .filter((x) => x.level > level)
          .map((x) => `${x.t[0].toUpperCase() + x.t.slice(1)} jobs at level ${x.level}.`)
          .join(" ")}
      </p>
      {save.offers.length === 0 && (
        <Empty>No offers right now. New ones come in every week or so.</Empty>
      )}
      {d.freeSlots === 0 && (
        <p className="board__full">
          Every project slot is busy. Finish a project, or move office for more slots.
        </p>
      )}
      <ul className="rows">
        {save.offers.map((o) => {
          const time = o.loc / Math.max(1, capacity);
          return (
            <li key={o.id} className={`offer offer--${o.tier}`}>
              <div className="offer__main">
                <span className={`chip chip--${o.tier}`}>{o.tier}</span>
                <span className="offer__title">{o.title}</span>
                <span className="offer__client muted">{o.client}</span>
              </div>
              <div className="offer__facts">
                <span
                  className="loc"
                  {...tip("Size", `About ${realTime(time)} at your current speed.`)}
                >
                  {loc(o.loc)}
                </span>
                <span className="bad">🐞 {o.bugs}</span>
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
                <span className="money offer__pay">{money(o.payout)}</span>
              </div>
              <button
                type="button"
                className="btn"
                disabled={d.freeSlots === 0}
                onClick={() => props.onAccept(o.id)}
                title={d.freeSlots === 0 ? "No free project slot" : undefined}
              >
                Take it
              </button>
              <span className="offer__expires muted">
                expires in {gameTime(c, Math.max(0, o.expires_day - save.day))}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
