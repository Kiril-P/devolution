import type { CSSProperties } from "react";
import { formatDuration, formatMoney, formatNumber } from "../format";
import { RUSH_PAY, type OfferView } from "../game/studio";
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
  onDrop(): void;
  onAutopilot(on: boolean): void;
}

/** JOBS.EXE: the one job slot, then the board of offers (contracts mode). */
export function Jobs({ state, live, busy, onTake, onPitch, onDrop, onAutopilot }: Props) {
  const studio = state.studio;
  if (!studio) return null;
  const offers = [...studio.board].sort((a, b) => Number(b.rush) - Number(a.rush));
  return (
    <ul className="cards">
      <ActiveJob state={state} live={live} busy={busy} onDrop={onDrop} onAutopilot={onAutopilot} />
      {offers.map((o) => (
        <OfferCard
          key={o.id}
          offer={o}
          slotFree={!studio.job}
          teamLps={state.loc_per_second}
          busy={busy}
          onTake={onTake}
          onPitch={onPitch}
        />
      ))}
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
        "When the slot frees, the team takes the best job it can finish in time, at list price.",
        "Keeps the money coming while you're away. Pitching is still up to you.",
      )}
    >
      Auto {studio.autopilot ? "on" : "off"}
    </button>
  );
}

function ActiveJob(props: {
  state: GameState;
  live: LiveSource;
  busy: boolean;
  onDrop(): void;
  onAutopilot(on: boolean): void;
}) {
  const job = props.state.studio?.job;
  const d = useDisplay(props.live);
  const auto = <Autopilot state={props.state} busy={props.busy} onAutopilot={props.onAutopilot} />;
  if (!job)
    return (
      <li className="card card--job card--slot">
        <span className="job__kicker">Job slot · 1 of 1{auto}</span>
        <span className="card__name">Nothing on.</span>
        <span className="job__hint">
          Take a job from the board. Code only turns into cash when it ships.
        </span>
      </li>
    );
  const progress = d.jobProgress ?? job.progress;
  const due = d.jobDueIn ?? job.due_in;
  const late = due < 0;
  const share = Math.min(1, progress / job.size);
  return (
    <li
      className={`card card--job card--active${late ? " card--late" : ""}`}
      {...tip(
        job.title,
        `For ${job.client}.`,
        "Every line you and the team write goes into it.",
        "Ship in the first half of the deadline for a 25% tip. Late pays half and costs ★2.",
      )}
    >
      <span className="job__kicker">
        <span className="job__who">
          {job.rush ? "Rush job" : "In progress"} · {job.client}
        </span>
        {auto}
      </span>
      <span className="card__name">{job.title}</span>
      <span className="job__bar" style={{ "--fill": share } as CSSProperties}>
        <span />
      </span>
      <span className="job__row">
        <span className="loc">
          {formatNumber(progress)} / {formatNumber(job.size)}
        </span>
        <span className={late ? "bad" : due < job.deadline / 2 ? "warn" : "muted"}>
          {late ? `Late ${formatDuration(-due)}` : formatDuration(due)}
        </span>
      </span>
      <span className="job__row">
        <span className="money">{formatMoney(late ? job.payout / 2 : job.payout)}</span>
        <span className="job__rep">★+{job.rep}</span>
        <button
          type="button"
          className="job__drop"
          disabled={props.busy}
          onClick={props.onDrop}
          aria-label={`Drop ${job.title} (no pay, ★1 off)`}
          {...tip("Drop the job", "No pay, and ★1 off your reputation.")}
        >
          Drop
        </button>
      </span>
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
  // Can the team make it alone (good), with your clicks (warn), or hardly at all (bad)?
  const need = props.teamLps > 0 ? o.size / props.teamLps : Infinity;
  const fit = need <= o.deadline * 0.8 ? "good" : need <= o.deadline * 3 ? "warn" : "bad";
  const fitText =
    props.teamLps <= 0
      ? "No team yet: it's all your clicks."
      : need <= o.deadline
        ? `Your team needs about ${formatDuration(need)} on its own.`
        : `Your team alone needs ${formatDuration(need)}: you'll have to click.`;
  const why = o.locked
    ? `Needs ${o.min_stars} ★ reputation.`
    : !props.slotFree
      ? "Your one slot is busy."
      : null;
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
