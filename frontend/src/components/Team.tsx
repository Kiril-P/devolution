import type { Content, Save } from "../game/model";
import type { Derived } from "../game/rules";
import { deskSplit, effects, hireBlock, hirePrice, roleLps } from "../game/rules";
import * as art from "../scene/assets";
import { tip } from "./Tooltip";
import { Section, money } from "./ui";
import { formatRate } from "../format";

/** Hiring (design §3): roles counted by type, salaries monthly, a headcount cap per office. */
export function Team(props: {
  content: Content;
  save: Save;
  derived: Derived;
  onHire(roleId: string): void;
  onFire(roleId: string): void;
}) {
  const { content: c, save, derived: d } = props;
  const e = effects(c, save);
  // Who works in the office and who from home (design §3.2).
  const atDesk = deskSplit(c, save, e);
  const remotePct = Math.round(c.balance.remote_output * 100);
  // Everything you can hire or have hired, plus the next one coming.
  const roles = [...c.roles].sort((a, b) => a.order - b.order);
  const shown = roles.filter(
    (r) =>
      (save.staff[r.id] ?? 0) > 0 ||
      !hireBlock(c, save, r) ||
      hireBlock(c, save, r)?.includes("full"),
  );
  const next = roles.find((r) => !shown.includes(r) && r.id !== "mike");
  // Staff in a role that was since deleted from catalog still take desks: show them so
  // they can be let go.
  const gone = Object.entries(save.staff).filter(
    ([id, n]) => n > 0 && !c.roles.some((r) => r.id === id),
  );
  return (
    <Section
      title="Team"
      note={
        <>
          <span
            {...tip(
              "Desks and remote",
              `People at a desk write at full speed. Past the desks, hires work from home at ${remotePct}%. Move to a bigger office for more desks.`,
            )}
          >
            {d.atDesks}/{d.desks} desks · {d.remote}/{d.remoteSeats >= 100000 ? "∞" : d.remoteSeats}{" "}
            remote ({remotePct}%)
          </span>{" "}
          · salaries {money(d.salaries)}/mo
          {d.autofixSeconds !== null && ` · auto-fix every ${Math.round(d.autofixSeconds)} s`}
        </>
      }
    >
      <ul className="rows">
        {[...shown, ...(next ? [next] : [])].map((r) => {
          const owned = save.staff[r.id] ?? 0;
          const block = hireBlock(c, save, r);
          const price = hirePrice(c, r, owned);
          const portrait = r.art ? art.portrait(r.art) : undefined;
          const locked = r === next;
          return (
            <li key={r.id} className={`role${locked ? " role--locked" : ""}`}>
              <span className="role__pic" aria-hidden="true">
                {portrait ? <img src={portrait} alt="" draggable={false} /> : r.name.slice(0, 2)}
              </span>
              <div className="role__main">
                <span className="role__name">
                  {r.name} <span className="muted">×{owned}</span>
                </span>
                <span className="muted role__desc">{locked ? block : r.description}</span>
                <span className="role__stats">
                  {r.lps > 0 && (
                    <span className="loc">{formatRate(roleLps(c, save, r, e))} LOC/s</span>
                  )}
                  {r.fix_seconds !== null && (
                    <span
                      {...tip(
                        "Bug fixing",
                        "Once QA Automation is on, the fastest fixer on the team sets the pace.",
                      )}
                    >
                      🐞 {r.fix_seconds}s
                    </span>
                  )}
                  {r.lps > 0 && (
                    <span
                      className={r.bug_rate > 1 ? "bad" : "good"}
                      {...tip("Bug rate", "Multiplies the bugs in what they write.")}
                    >
                      bugs ×{r.bug_rate}
                    </span>
                  )}
                  <span className="money">{money(r.salary)}/mo</span>
                  {owned > 0 && (
                    <span className="muted">
                      {atDesk[r.id] ?? 0} at desks · {owned - (atDesk[r.id] ?? 0)} remote
                    </span>
                  )}
                </span>
                {block && !locked && block !== "Already hired." && (
                  <span className="role__why">{block}</span>
                )}
              </div>
              <div className="role__buttons">
                {owned > 0 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => props.onFire(r.id)}
                    aria-label={`Let one ${r.name} go`}
                    {...tip("Let one go", "No refund.")}
                  >
                    −
                  </button>
                )}
                <button
                  type="button"
                  className="btn"
                  disabled={Boolean(block) || save.cash < price}
                  onClick={() => props.onHire(r.id)}
                  title={block ?? undefined}
                >
                  {block === "Already hired." ? "Hired" : `Hire ${money(price)}`}
                </button>
              </div>
            </li>
          );
        })}
        {gone.map(([id, owned]) => (
          <li key={id} className="role">
            <span className="role__pic" aria-hidden="true">
              {id.slice(0, 2)}
            </span>
            <div className="role__main">
              <span className="role__name">
                {id} <span className="muted">×{owned}</span>
              </span>
              <span className="muted role__desc">This role no longer exists.</span>
            </div>
            <div className="role__buttons">
              <button
                type="button"
                className="btn"
                onClick={() => props.onFire(id)}
                aria-label={`Let one ${id} go`}
              >
                −
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
