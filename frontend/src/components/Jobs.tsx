import type { CSSProperties } from "react";
import { formatDuration, formatMoney, formatNumber } from "../format";
import type { OfferView } from "../game/studio";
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
}

/** JOBS.EXE: the one job slot, then the board of offers (contracts mode). */
export function Jobs({ state, live, busy, onTake, onPitch, onDrop }: Props) {
  const studio = state.studio;
  if (!studio) return null;
  const offers = [...studio.board].sort((a, b) => Number(b.rush) - Number(a.rush));
  return (
    <ul className="cards">
      <ActiveJob state={state} live={live} busy={busy} onDrop={onDrop} />
      {offers.map((o) => (
        <OfferCard
          key={o.id}
          offer={o}
          slotFree={!studio.job}
          busy={busy}
          onTake={onTake}
          onPitch={onPitch}
        />
      ))}
    </ul>
  );
}

function ActiveJob(props: { state: GameState; live: LiveSource; busy: boolean; onDrop(): void }) {
  const job = props.state.studio?.job;
  const d = useDisplay(props.live);
  if (!job)
    return (
      <li className="card card--job card--slot">
        <span className="job__kicker">Job slot · 1 of 1</span>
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
        {job.rush ? "Rush job" : "In progress"} · {job.client}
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
      </span>
      <button
        type="button"
        className="card__layoff job__drop"
        disabled={props.busy}
        onClick={props.onDrop}
        aria-label={`Drop ${job.title} (no pay, ★1 off)`}
        {...tip("Drop the job", "No pay, and ★1 off your reputation.")}
      >
        ×
      </button>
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
  busy: boolean;
  onTake(id: string): void;
  onPitch(id: string): void;
}) {
  const { offer: o } = props;
  const can = props.slotFree && !o.locked && !props.busy;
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
        `Pays ${formatMoney(o.payout)} and ★+${o.rep}. Pitch to ask for more, if you dare.`,
        why,
      )}
    >
      <span className="job__kicker">
        {o.rush ? <span className="job__rush">Rush 4×</span> : o.client}
        {o.min_stars > 0 && <Stars n={o.min_stars} of={o.min_stars} />}
      </span>
      <span className="card__name">{o.title}</span>
      <span className="job__row">
        <span className="loc">{formatNumber(o.size)}</span>
        <span className="muted">{formatDuration(o.deadline)}</span>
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
