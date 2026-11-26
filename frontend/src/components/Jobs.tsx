import { useEffect, useRef, type CSSProperties } from "react";
import { formatDuration, formatMoney, formatNumber, formatShortMoney } from "../format";
import { RUSH_PAY, type JobView, type OfferView } from "../game/studio";
import type { GameState } from "../game/types";
import { useDisplay, type LiveSource } from "../game/useGame";
import { Icon } from "./Icon";
import { tip } from "./Tooltip";

interface Props {
  state: GameState;
  live: LiveSource;
  busy: boolean;
  onTake(offerId: string): void;
  onPitch(offerId: string): void;
  onDrop(jobId: string): void;
  onFocus(jobId: string): void;
  onReview(jobId: string): void;
  onAutopilot(on: boolean): void;
}

/** JOBS.EXE: the job slots, the board of offers, then any retainers (contracts mode). */
export function Jobs(props: Props) {
  const { state, live, busy } = props;
  const studio = state.studio;
  const d = useDisplay(live);
  // A job just taken (or shipped): show the slots again, wherever the row was scrolled to.
  const row = useRef<HTMLUListElement>(null);
  const running = studio?.jobs.length ?? 0;
  useEffect(() => {
    if (row.current && "scrollTo" in row.current)
      row.current.scrollTo({ left: 0, behavior: "smooth" });
  }, [running]);
  if (!studio) return null;
  const offers = [...studio.board].sort((a, b) => Number(b.rush) - Number(a.rush));
  const free = Math.max(0, studio.slots - studio.jobs.length);
  return (
    <ul className="cards" ref={row}>
      {studio.jobs.map((job, i) => (
        <ActiveJob key={job.id} job={job} index={i} now={d.jobs[job.id]} actions={props} />
      ))}
      {free > 0 && (
        <EmptySlot state={state} free={free} busy={busy} onAutopilot={props.onAutopilot} />
      )}
      {offers.map((o) => (
        <OfferCard
          key={o.id}
          offer={o}
          slotFree={free > 0}
          teamLps={state.loc_per_second / (studio.jobs.length + 1)}
          busy={busy}
          onTake={props.onTake}
          onPitch={props.onPitch}
        />
      ))}
      {studio.retainers.length > 0 && <Retainers state={state} />}
    </ul>
  );
}

function Autopilot(props: { state: GameState; busy: boolean; onAutopilot(on: boolean): void }) {
  const studio = props.state.studio!;
  if (studio.autopilot_in > 0)
    return (
      <span
        className="job__auto job__auto--locked"
        {...tip("Autopilot", `Ship ${studio.autopilot_in} more jobs and the team picks its own.`)}
      >
        Auto in {studio.autopilot_in}
      </span>
    );
  return (
    <button
      type="button"
      className={`job__auto${studio.autopilot ? " job__auto--on" : ""}`}
      aria-pressed={studio.autopilot}
      disabled={props.busy}
      onClick={() => props.onAutopilot(!studio.autopilot)}
      {...tip(
        "Autopilot",
        "When a slot frees, the team takes the best job it can finish in time, at list price.",
        "Keeps the money coming while you're away. Pitching and reviews are still up to you.",
      )}
    >
      Auto {studio.autopilot ? "on" : "off"}
    </button>
  );
}

function EmptySlot(props: {
  state: GameState;
  free: number;
  busy: boolean;
  onAutopilot(on: boolean): void;
}) {
  const studio = props.state.studio!;
  return (
    <li className="card card--job card--slot">
      <span className="job__kicker">
        {props.free} free slot{props.free > 1 ? "s" : ""} of {studio.slots}
        <Autopilot state={props.state} busy={props.busy} onAutopilot={props.onAutopilot} />
      </span>
      <span className="card__name">Nothing on.</span>
      <span className="job__hint">
        {studio.jobs.length === 0
          ? "Take a job from the board. Code only turns into cash when it ships."
          : "The team splits its time over every job. Your clicks go to the focused one."}
      </span>
    </li>
  );
}

/** Bugs against what the client tolerates: green, amber past it, red when the pay drops a lot. */
function BugMeter({ job }: { job: JobView }) {
  const allowed = job.tolerance * job.size;
  const level = job.quality >= 1 ? "good" : job.quality >= 0.75 ? "warn" : "bad";
  return (
    <span
      className={`job__bugs job__fit--${level}`}
      {...tip(
        "Bugs",
        `${Math.round(job.bugs)} bugs; ${job.client} accepts ${Math.round(allowed)}.`,
        job.quality < 1
          ? `It would ship at ${Math.round(job.quality * 100)}% pay${job.quality < 0.75 ? " and cost a star point" : ""}.`
          : "Clean enough to ship at full pay.",
        "Seniors write cleaner code than interns. A code review cleans it up.",
      )}
    >
      bugs {Math.round(job.bugs)}/{Math.round(allowed)}
    </span>
  );
}

function ActiveJob({
  job,
  index,
  now,
  actions: props,
}: {
  job: JobView;
  index: number;
  /** Live progress and seconds left, from the 100 ms clock. */
  now?: { progress: number; dueIn: number };
  actions: Props;
}) {
  const progress = now?.progress ?? job.progress;
  const due = now?.dueIn ?? job.due_in;
  const late = due < 0;
  const share = Math.min(1, progress / job.size);
  const several = (props.state.studio?.jobs.length ?? 0) > 1;
  return (
    <li
      className={`card card--job card--active${late ? " card--late" : ""}${job.focused && several ? " card--focused" : ""}`}
      {...tip(
        job.title,
        `For ${job.client}. Pays ${formatMoney(job.payout)} and ★+${job.rep}.`,
        "Ship in the first half of the deadline for a tip. Late pays half and costs ★2.",
      )}
    >
      <span className="job__kicker">
        <span className="job__who">
          {job.rush ? "Rush job" : job.focused && several ? "Focused" : "In progress"} ·{" "}
          {job.client}
        </span>
        {index === 0 && (
          <Autopilot state={props.state} busy={props.busy} onAutopilot={props.onAutopilot} />
        )}
      </span>
      <span className="card__name">{job.title}</span>
      <span className="job__bar" style={{ "--fill": share } as CSSProperties}>
        <span />
      </span>
      <span className="job__row">
        <span className="loc">
          {formatNumber(progress)}/{formatNumber(job.size)}
        </span>
        <BugMeter job={job} />
        <span className={late ? "bad" : due < job.deadline / 2 ? "warn" : "muted"}>
          {late ? `Late ${formatDuration(-due)}` : formatDuration(due)}
        </span>
      </span>
      <span className="job__row">
        <span className="money">
          {formatShortMoney((late ? job.payout / 2 : job.payout) * job.quality)}
        </span>
        <span className="job__actions">
          {!job.reviewed && (
            <button
              type="button"
              className="job__act job__act--review"
              disabled={props.busy}
              onClick={() => props.onReview(job.id)}
              {...tip("Code review", "Spot the bugs in three diffs. Once per job.")}
            >
              Review
            </button>
          )}
          {several && !job.focused && (
            <button
              type="button"
              className="job__act"
              disabled={props.busy}
              onClick={() => props.onFocus(job.id)}
              {...tip("Focus", "Your clicks go into this job.")}
            >
              Focus
            </button>
          )}
          <button
            type="button"
            className="job__act job__act--drop"
            disabled={props.busy}
            onClick={() => props.onDrop(job.id)}
            aria-label={`Drop ${job.title} (no pay, ★1 off)`}
            {...tip("Drop the job", "No pay, and ★1 off your reputation.")}
          >
            Drop
          </button>
        </span>
      </span>
    </li>
  );
}

function Retainers({ state }: { state: GameState }) {
  const studio = state.studio!;
  return (
    <li
      className="card card--job card--retainers"
      {...tip(
        "Retainers",
        "Happy clients (on time, clean code) sometimes keep paying you for a while.",
      )}
    >
      <span className="job__kicker">Retainers · {formatShortMoney(studio.income)}/s</span>
      {studio.retainers.map((r) => (
        <span key={r.id} className="job__row">
          <span className="job__who">{r.client}</span>
          <span className="money">+{formatShortMoney(r.per_s)}/s</span>
          <span className="muted">{formatDuration(r.ends_in)}</span>
        </span>
      ))}
    </li>
  );
}

function Stars({ n, of = 5 }: { n: number; of?: number }) {
  return (
    <span className="stars" aria-label={`${n} stars`}>
      {"★".repeat(n)}
      <span className="stars__off">{"★".repeat(Math.max(0, of - n))}</span>
    </span>
  );
}

function OfferCard(props: {
  offer: OfferView;
  slotFree: boolean;
  /** What the team writes per second without clicks, to judge the deadline. */
  teamLps: number;
  busy: boolean;
  onTake(id: string): void;
  onPitch(id: string): void;
}) {
  const { offer: o } = props;
  const can = props.slotFree && !o.locked && !props.busy;
  const why = o.locked
    ? `Needs ${o.min_stars} ★ reputation.`
    : !props.slotFree
      ? "Every slot is busy."
      : null;
  // Can the team make it alone (good), with your clicks (warn), or hardly at all (bad)?
  // Taking it must not make a running job late either.
  const need = o.team_need ?? Infinity;
  const fit = o.hurts
    ? "bad"
    : need <= o.deadline * 0.8
      ? "good"
      : need <= o.deadline * 3
        ? "warn"
        : "bad";
  const fitText = o.hurts
    ? `Careful: sharing the team would make "${o.hurts}" late.`
    : props.teamLps <= 0
      ? "No team yet: it's all your clicks."
      : need <= o.deadline
        ? `Your team needs about ${formatDuration(need)} next to its other work.`
        : `Your team alone needs ${formatDuration(need)}: you'll have to click.`;
  return (
    <li
      className={`card card--job${o.rush ? " card--rush" : ""}${o.locked ? " card--locked-job" : ""}`}
      {...tip(
        o.title,
        `For ${o.client}.`,
        `${formatNumber(o.size)} LoC within ${formatDuration(o.deadline)}.`,
        fitText,
        `Pays ${formatMoney(o.payout)} and ★+${o.rep}. Pitch to ask for more, if you dare.`,
        why,
      )}
    >
      <span className="job__kicker">
        {o.rush ? <span className="job__rush">Rush {RUSH_PAY}×</span> : o.client}
        {o.min_stars > 0 && <Stars n={o.min_stars} of={o.min_stars} />}
      </span>
      <span className="card__name">{o.title}</span>
      <span className="job__row">
        <span className="loc">{formatNumber(o.size)}</span>
        <span className={props.teamLps > 0 ? `job__fit--${fit}` : "muted"}>
          {formatDuration(o.deadline)}
        </span>
        <span className="money">{formatMoney(o.payout)}</span>
        <span className="job__rep">★+{o.rep}</span>
      </span>
      <span className="job__expiry" style={{ "--ttl": `${o.expires_in}s` } as CSSProperties} />
      <span className="job__buttons">
        <button
          type="button"
          className="btn job__take"
          disabled={!can}
          onClick={() => props.onTake(o.id)}
        >
          {o.locked ? (
            <>
              <Icon name="lock" /> {o.min_stars} ★
            </>
          ) : (
            "Take"
          )}
        </button>
        <button
          type="button"
          className="btn job__pitch"
          disabled={!can}
          onClick={() => props.onPitch(o.id)}
          {...tip("Pitch", "Name your price. Stop before the client walks.")}
        >
          Pitch
        </button>
      </span>
    </li>
  );
}
