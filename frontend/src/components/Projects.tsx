import { useState } from "react";
import { Dialog } from "../app/overlays";
import type { Step } from "../app/steps";
import { quote } from "../game/apps";
import type { Content, Project, Save } from "../game/model";
import type { Derived } from "../game/rules";
import { PRIORITIES, contractPayout, isComplete, openBugs, shareOf } from "../game/tycoon";
import { formatNumber } from "../format";
import { tip } from "./Tooltip";
import { Empty, Meter, gameTime, loc, money, nameOf, realTime } from "./ui";

interface Props {
  content: Content;
  save: Save;
  derived: Derived;
  onPriority(id: string, level: number): void;
  onBank(id: string): void;
  onFight(id: string): void;
  onShip(id: string, el: HTMLElement | null): void;
  onCancel(id: string): void;
  onOpen(tab: "jobs" | "apps"): void;
  /** The tutorial's next step, shown on top. */
  step?: Step | null;
}

/** Everything the studio is working on: contracts and apps in development. */
export function Projects(props: Props) {
  const { content: c, save, derived: d } = props;
  const [confirm, setConfirm] = useState<{ id: string; el: HTMLElement | null } | null>(null);
  const shipping = confirm ? save.projects.find((p) => p.id === confirm.id) : undefined;

  return (
    <div className="projects">
      {props.step && (
        <p className="nextstep" role="status">
          <span className="nextstep__label">Next step</span>
          {props.step.text}
        </p>
      )}
      {save.projects.length === 0 && (
        <Empty>Nothing on. Take a contract for quick cash, or start an app of your own.</Empty>
      )}
      {save.projects.map((p) => (
        <ProjectCard
          key={p.id}
          {...props}
          c={c}
          p={p}
          lps={d.teamLps * shareOf(save, p)}
          onShip={(id, el) => {
            if (openBugs(save, p) > 0) setConfirm({ id, el });
            else props.onShip(id, el);
          }}
        />
      ))}
      {d.freeSlots > 0 && (
        <div className="projects__free">
          <span className="muted">
            {d.freeSlots} free slot{d.freeSlots > 1 ? "s" : ""}
          </span>
          <button type="button" className="btn" onClick={() => props.onOpen("jobs")}>
            + Take a contract
          </button>
          <button type="button" className="btn" onClick={() => props.onOpen("apps")}>
            + Design an app
          </button>
        </div>
      )}
      {shipping && confirm && (
        <ShipDialog
          c={c}
          save={save}
          p={shipping}
          onClose={() => setConfirm(null)}
          onShip={() => {
            setConfirm(null);
            props.onShip(shipping.id, confirm.el);
          }}
        />
      )}
    </div>
  );
}

const PRIORITY_TIP =
  "Your clicks and the team's code are split between projects by priority. High gets three times what Low gets; Pause gets none.";

function ProjectCard(props: Props & { c: Content; save: Save; p: Project; lps: number }) {
  const { c, save, p } = props;
  const open = openBugs(save, p);
  const done = isComplete(p);
  const share = shareOf(save, p);
  const level = p.priority ?? 2;
  const locked = save.day < p.locked_until;
  const left = p.loc - p.done;
  const eta = props.lps > 0 ? left / props.lps : Infinity;
  const contract = p.contract;
  const late = contract ? save.day > contract.deadline_day : false;
  const subtitle = contract
    ? contract.offer.client
    : p.app
      ? `${nameOf(c.genres, p.app.genre)} · ${nameOf(c.topics, p.app.topic)} · ${p.app.size}`
      : "";

  return (
    <article
      className={`proj${done ? " proj--done" : ""}${level === 0 && !done ? " proj--paused" : ""}`}
      data-project={p.id}
    >
      <header className="proj__head">
        <span className={`chip chip--${p.kind}`}>{p.kind === "contract" ? "Contract" : "App"}</span>
        <span className="proj__name" title={p.name}>
          {p.name}
        </span>
        <button
          type="button"
          className="proj__drop"
          aria-label={`Drop ${p.name}`}
          onClick={() => {
            if (window.confirm(`Drop "${p.name}"? The code written so far is lost.`))
              props.onCancel(p.id);
          }}
          {...tip("Drop project", "The code written so far is lost.")}
        >
          Drop ✕
        </button>
      </header>
      <p className="proj__sub muted">{subtitle}</p>
      <Meter value={p.done} max={p.loc} label={`${p.name} progress`} />
      <p className="proj__line">
        <span className="loc">
          {formatNumber(p.done)} / {loc(p.loc)}
        </span>
      </p>
      {!done && (
        <label className="proj__prio" {...tip("Priority", PRIORITY_TIP)}>
          <span>Priority</span>
          <input
            type="range"
            min={0}
            max={PRIORITIES.length - 1}
            step={1}
            value={level}
            aria-valuetext={PRIORITIES[level]}
            onChange={(e) => props.onPriority(p.id, Number(e.currentTarget.value))}
          />
          <span className="proj__prio-val">
            {PRIORITIES[level]} · {Math.round(share * 100)}%
          </span>
        </label>
      )}
      <p className="proj__line muted">
        {done
          ? "Code complete"
          : level === 0
            ? "Paused: gets no code"
            : eta < Infinity
              ? `≈ ${realTime(eta)} left`
              : "No coders yet: click to write code"}
      </p>

      <div className="proj__bugs">
        {open > 0 ? (
          <>
            <button
              type="button"
              className="btn proj__fix"
              disabled={locked}
              onClick={() => props.onFight(p.id)}
              {...tip(
                "Fix a bug",
                "Answer a quick code question to squash one bug.",
                locked ? "Still recovering from a wrong answer." : null,
              )}
            >
              🐞 Fix bug ({open})
            </button>
            {locked && <span className="muted">wait…</span>}
          </>
        ) : (
          <span className="muted">
            🐞 {p.fixed}/{p.bugs} fixed{p.fixed < p.bugs ? " · more coming" : ""}
          </span>
        )}
      </div>

      {contract && (
        <p className="proj__line">
          <span className="money">{money(contractPayout(c, save, p))}</span>
          <span className={late ? "bad" : "muted"}>
            {late ? "Late: pays 70%" : `Due in ${gameTime(c, contract.deadline_day - save.day)}`}
          </span>
        </p>
      )}

      <div className="proj__actions">
        {!done && save.bank >= 1 && (
          <button
            type="button"
            className="btn"
            onClick={() => props.onBank(p.id)}
            {...tip(
              "Use the LOC bank",
              `Pour up to ${loc(Math.min(save.bank, left))} into this project.`,
            )}
          >
            Use bank ({loc(Math.min(save.bank, left))})
          </button>
        )}
        {done && (
          <button
            type="button"
            className={`btn proj__ship${open === 0 ? " btn--go" : ""}`}
            onClick={(e) => props.onShip(p.id, e.currentTarget)}
          >
            {p.kind === "contract" ? "Deliver" : "Publish"}
            {open > 0 ? ` (${open} 🐞)` : ""}
          </button>
        )}
      </div>
    </article>
  );
}

/** Shipping with open bugs: say exactly what it costs before the click (design §4.4). */
function ShipDialog(props: {
  c: Content;
  save: Save;
  p: Project;
  onClose(): void;
  onShip(): void;
}) {
  const { c, save, p } = props;
  const open = openBugs(save, p);
  let body: string[];
  if (p.contract) {
    const pay = contractPayout(c, save, p);
    const clean = contractPayout(c, save, { ...p, fixed: p.bugs });
    body = [
      `The client will pay ${money(pay)} instead of ${money(clean)} because of ${open} open bug${open > 1 ? "s" : ""}.`,
      "You also get only half the experience.",
    ];
  } else {
    const spec = p.app!;
    const buggy = quote(c, save, spec, open);
    const clean = quote(c, save, spec, 0);
    const sales = Math.round((1 - buggy.appeal / clean.appeal) * 100);
    const life = Math.round((1 - buggy.lifespanDays[0] / clean.lifespanDays[0]) * 100);
    body = [
      `Shipping with ${open} open bug${open > 1 ? "s" : ""}: about −${sales}% sales and reviews of ${buggy.review.toFixed(1)} instead of ${clean.review.toFixed(1)}.`,
      `Users will also give up on it about ${life}% sooner.`,
    ];
  }
  return (
    <Dialog title={`Ship "${p.name}" with bugs?`} kicker="Wait a second" onClose={props.onClose}>
      {body.map((t) => (
        <p key={t} className="away__note">
          {t}
        </p>
      ))}
      <div className="dialog__actions">
        <button type="button" className="btn" onClick={props.onClose} autoFocus>
          Fix them first
        </button>
        <button type="button" className="btn btn--danger" onClick={props.onShip}>
          Ship anyway
        </button>
      </div>
    </Dialog>
  );
}
