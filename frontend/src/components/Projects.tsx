import { useState } from "react";
import { Dialog } from "../app/overlays";
import type { Step } from "../app/steps";
import { quote } from "../game/apps";
import type { Content, Project, Save } from "../game/model";
import type { Derived } from "../game/rules";
import {
  DEFAULT_PRIORITY,
  bugsEta,
  contractPayout,
  isComplete,
  openBugs,
  shareOf,
} from "../game/tycoon";
import { PrioritySwitch, SplitBar } from "./PrioritySwitch";
import { blockable, tip } from "./Tooltip";
import { Meter, gameTime, loc, money, nameOf, realTime } from "./ui";
import { formatNumber } from "../format";

const locShort = (done: number, total: number) =>
  `${formatNumber(Math.min(done, total))} / ${formatNumber(total)} LOC`;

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
  /** New App is open (not during the hand-coded opening or before its level). */
  canDesign?: boolean;
}

/** Everything the studio is working on: one slim row per project, details on click. */
export function Projects(props: Props) {
  const { content: c, save, derived: d } = props;
  const [confirm, setConfirm] = useState<{ id: string; el: HTMLElement | null } | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const shipping = confirm ? save.projects.find((p) => p.id === confirm.id) : undefined;
  // With one unfinished project its share is always 100%: priority only matters with two.
  const unfinished = save.projects.filter((p) => !isComplete(p));
  const splitting = unfinished.length >= 2;
  const lane = (id: string) => save.projects.findIndex((p) => p.id === id) % LANES;

  return (
    <div className="projects">
      {props.step && (
        <p className="nextstep" role="status">
          {props.step.text}
        </p>
      )}
      {splitting && (
        <SplitBar
          parts={unfinished.map((p) => ({
            id: p.id,
            name: p.name,
            share: shareOf(save, p),
            lane: lane(p.id),
          }))}
        />
      )}
      {save.projects.map((p) => (
        <ProjectRow
          key={p.id}
          {...props}
          c={c}
          p={p}
          lane={lane(p.id)}
          lps={d.codeLps * shareOf(save, p)}
          splitting={splitting}
          open={openId === p.id}
          onToggle={() => setOpenId(openId === p.id ? null : p.id)}
          onShip={(id, el) => {
            if (openBugs(save, p) > 0) setConfirm({ id, el });
            else props.onShip(id, el);
          }}
        />
      ))}
      {d.freeSlots > 0 && (
        <div className="projects__free">
          <span
            className="projects__slots"
            {...tip("Free project slots", "Bigger offices and studio levels add more.")}
          >
            {d.freeSlots} free
          </span>
          <button type="button" className="btn" onClick={() => props.onOpen("jobs")}>
            + Contract
          </button>
          {props.canDesign !== false && (
            <button type="button" className="btn" onClick={() => props.onOpen("apps")}>
              + App
            </button>
          )}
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

/** How many project colours there are (styles/tycoon.css .lane-N). */
const LANES = 4;

function ProjectRow(
  props: Props & {
    c: Content;
    save: Save;
    p: Project;
    lps: number;
    lane: number;
    splitting: boolean;
    open: boolean;
    onToggle(): void;
  },
) {
  const { c, save, p, open: expanded } = props;
  const open = openBugs(save, p);
  const done = isComplete(p);
  const level = p.priority ?? DEFAULT_PRIORITY;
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
  // Done but buggy: when the team will have fixed it (Bug duty, QA Automation), if it can.
  const fixIn = done && open > 0 ? bugsEta(c, save, p.id) : null;
  const status = done
    ? open > 0
      ? fixIn === null
        ? "fix bugs"
        : `bugs ${realTime(fixIn)}`
      : "done"
    : level === 0
      ? "paused"
      : eta < Infinity
        ? realTime(eta)
        : "click to code";
  const shipLabel = p.kind === "contract" ? "Deliver" : "Publish";

  const fix = (
    <button
      type="button"
      className="btn proj__fix"
      aria-label={`Fix bug (${open} open)`}
      {...blockable(
        locked && "Still recovering from a wrong answer.",
        () => props.onFight(p.id),
        "Fix a bug",
        "Answer a quick code question to squash one bug.",
      )}
    >
      🐞 {open}
    </button>
  );
  const ship = (
    <button
      type="button"
      className={`btn proj__ship${open === 0 ? " btn--go" : ""}`}
      onClick={(e) => props.onShip(p.id, e.currentTarget)}
    >
      {shipLabel}
    </button>
  );
  // One action on the row: shipping when it's clean, else the bugs in the way.
  const primary = done && open === 0 ? ship : open > 0 ? fix : null;

  return (
    <article
      className={`proj lane-${props.lane}${expanded ? " proj--open" : ""}${done ? " proj--done" : ""}${level === 0 && !done ? " proj--paused" : ""}`}
      data-project={p.id}
    >
      <div className="proj__row">
        <button
          type="button"
          className="proj__toggle"
          aria-expanded={expanded}
          onClick={props.onToggle}
        >
          <span className="proj__dot" aria-hidden="true" />
          <span className="proj__name">{p.name}</span>
        </button>
        {primary}
      </div>
      <div className="proj__bar">
        <Meter value={p.done} max={p.loc} label={`${p.name} progress`} />
        <span className={`proj__eta${late ? " bad" : ""}`}>{late ? "late" : status}</span>
      </div>

      {expanded && (
        <div className="proj__more">
          <p className="proj__sub muted">{subtitle}</p>
          <p className="proj__line">
            <span className="loc">{locShort(p.done, p.loc)}</span>
          </p>
          {contract && (
            <p className="proj__line">
              <span className="money">{money(contractPayout(c, save, p))}</span>
              <span className={late ? "bad" : "muted"}>
                {late
                  ? "late: pays 70%"
                  : `due in ${gameTime(c, contract.deadline_day - save.day)}`}
              </span>
            </p>
          )}
          {!done && (props.splitting || level === 0) && (
            <div className="proj__line">
              <span className="muted">Priority</span>
              <PrioritySwitch
                name={p.name}
                level={level}
                onChange={(l) => props.onPriority(p.id, l)}
              />
            </div>
          )}
          <p className="proj__line muted">
            🐞 {p.fixed}/{p.bugs} fixed{p.fixed < p.bugs && !done ? " · more coming" : ""}
          </p>
          <div className="proj__actions">
            {!done && save.bank >= 1 && (
              <button
                type="button"
                className="btn"
                onClick={() => props.onBank(p.id)}
                {...tip("LOC bank", `Pour ${loc(Math.min(save.bank, left))} into this project.`)}
              >
                Use bank
              </button>
            )}
            {done && open > 0 && ship}
            <button
              type="button"
              className="proj__drop"
              aria-label={`Drop ${p.name}`}
              onClick={() => {
                if (window.confirm(`Drop "${p.name}"? The code written so far is lost.`))
                  props.onCancel(p.id);
              }}
            >
              Drop
            </button>
          </div>
        </div>
      )}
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
    const buggy = quote(c, save, spec, open, save.day, p.base_loc);
    const clean = quote(c, save, spec, 0, save.day, p.base_loc);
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
