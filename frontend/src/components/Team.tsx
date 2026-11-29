import type { Content, Save } from "../game/model";
import type { Derived } from "../game/rules";
import {
  BUG_DUTY_LEVELS,
  DUTY_BEFORE_QA,
  deskSplit,
  effects,
  hireBlock,
  hirePrice,
  roleLps,
} from "../game/rules";
import * as art from "../scene/assets";
import { blockable, tip } from "./Tooltip";
import { Section, costBlock, money, perMinute } from "./ui";
import { formatRate } from "../format";

/** Hiring (design §3): roles counted by type, salaries monthly, a headcount cap per office. */
export function Team(props: {
  content: Content;
  save: Save;
  derived: Derived;
  onHire(roleId: string): void;
  onFire(roleId: string): void;
  onBugDuty(share: number): void;
  /** Before the first hire: only the first role, so the choice is obvious. */
  firstOnly?: boolean;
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
  const next = props.firstOnly
    ? undefined
    : roles.find((r) => !shown.includes(r) && r.id !== "mike");
  if (props.firstOnly) shown.splice(1);
  // Staff in a role that was since deleted from catalog still take desks: show them so
  // they can be let go.
  const gone = Object.entries(save.staff).filter(
    ([id, n]) => n > 0 && !c.roles.some((r) => r.id === id),
  );
  const remoteCap = d.remoteSeats >= 100000 ? "∞" : d.remoteSeats;
  return (
    <Section
      title="Team"
      note={
        <span
          {...tip(
            "Desks and remote",
            `${d.atDesks}/${d.desks} at desks, ${d.remote}/${remoteCap} remote.`,
            `Past the desks, hires work from home at ${remotePct}%. Move to a bigger office for more desks.`,
            d.autofixSeconds !== null && `Auto-fix every ${Math.round(d.autofixSeconds)} s.`,
          )}
        >
          {d.atDesks}/{d.desks} desks · {money(d.salaries)}/mo
        </span>
      }
    >
      {d.headcount > 0 && !props.firstOnly && (
        <BugDuty content={c} save={save} derived={d} onChange={props.onBugDuty} />
      )}
      <ul className="rows">
        {[...shown, ...(next ? [next] : [])].map((r) => {
          const owned = save.staff[r.id] ?? 0;
          const block = hireBlock(c, save, r);
          const price = hirePrice(c, r, owned);
          const portrait = r.art ? art.portrait(r.art) : undefined;
          const locked = r === next;
          const home = owned - (atDesk[r.id] ?? 0);
          return (
            <li key={r.id} className={`role${locked ? " role--locked" : ""}`}>
              <span className="role__pic" aria-hidden="true">
                {portrait ? <img src={portrait} alt="" draggable={false} /> : r.name.slice(0, 2)}
              </span>
              <div
                className="role__main"
                {...(locked
                  ? {}
                  : tip(
                      r.name,
                      r.description,
                      r.lps > 0 && `Bugs ×${r.bug_rate} in what they write.`,
                      r.fix_seconds !== null &&
                        `Fixes a bug every ${r.fix_seconds} s with QA Automation.`,
                      owned > 0 &&
                        `${atDesk[r.id] ?? 0} at desks · ${home} remote at ${remotePct}%.`,
                    ))}
              >
                <span className="role__name">
                  {r.name} {owned > 0 && <span className="muted">×{owned}</span>}
                </span>
                {locked ? (
                  <span className="role__lock">LV {r.level}</span>
                ) : (
                  <span className="role__stats">
                    {r.lps > 0 && (
                      <span className="loc">{formatRate(roleLps(c, save, r, e))}/s</span>
                    )}
                    <span className="money">{money(r.salary)}/mo</span>
                    {home > 0 && <span className="bad">{home} remote</span>}
                  </span>
                )}
              </div>
              {!locked && (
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
                    {...blockable(block ?? costBlock(save.cash, price), () => props.onHire(r.id))}
                  >
                    {block === "Already hired." ? "Hired" : `Hire ${money(price)}`}
                  </button>
                </div>
              )}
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

const DUTY_LABELS = ["Off", "25%", "50%", "75%", "All"];

/**
 * Bug duty (playtest 2026-11-28: "set employees to only fix bugs"): the share of every role
 * that fixes bugs instead of writing code while bugs are open. Shown once someone is hired;
 * the live numbers are what the setting costs and buys right now.
 */
function BugDuty(props: {
  content: Content;
  save: Save;
  derived: Derived;
  onChange(share: number): void;
}) {
  const { content: c, save, derived: d } = props;
  const set = save.bug_duty ?? 0;
  const qa = effects(c, save).autofix;
  // What each level fixes in all, with QA Automation's own fixer, as "fixing …/min" shows it.
  const auto = d.autofixSeconds === null ? 0 : 1 / d.autofixSeconds;
  const now =
    d.openBugs === 0
      ? "no bugs open"
      : d.fixRate > 0
        ? `fixing ${perMinute(d.fixRate)}/min`
        : `🐞 ${d.openBugs} open`;
  return (
    <div className="duty">
      <span
        className="duty__name"
        {...tip(
          "Bug duty",
          "While bugs are open, this share of every role fixes them instead of writing code. When they're all fixed, everyone codes again.",
          "With no code left to write, the whole team fixes bugs.",
          !qa && `Half speed (${Math.round(DUTY_BEFORE_QA * 100)}%) until QA Automation.`,
          d.autofixSeconds !== null &&
            `QA Automation also fixes one every ${Math.round(d.autofixSeconds)} s on its own.`,
        )}
      >
        Bug duty
      </span>
      <div className="duty__seg" role="radiogroup" aria-label="Bug duty">
        {BUG_DUTY_LEVELS.map((x, i) => (
          <button
            key={x}
            type="button"
            role="radio"
            aria-checked={x === set}
            className={`duty__opt${x === set ? " duty__opt--on" : ""}`}
            onClick={() => {
              if (x !== set) props.onChange(x);
            }}
            {...tip(
              x === 0 ? "Bug duty off" : `${DUTY_LABELS[i]} on bug duty`,
              x === 0
                ? "Everyone writes code; bugs wait for QA Automation or for you."
                : `${perMinute(d.dutyRates[i] + auto)} bugs/min, ${formatRate(d.teamLps * x)} LOC/s less, while bugs are open.`,
            )}
          >
            {DUTY_LABELS[i]}
          </button>
        ))}
      </div>
      <span className="duty__now muted">{now}</span>
    </div>
  );
}
