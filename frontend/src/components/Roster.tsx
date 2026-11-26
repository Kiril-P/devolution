import { formatCents, formatMoney, formatRate, formatShortMoney } from "../format";
import { QUIET_QUITTING_FACTOR, hirePrice } from "../game/economy";
import type { Catalog, GameState, StaffRow, Tier } from "../game/types";
import { useDisplay, type LiveSource } from "../game/useGame";
import * as art from "../scene/assets";
import { Icon } from "./Icon";
import { tip } from "./Tooltip";

interface Props {
  catalog: Catalog;
  state: GameState;
  live: LiveSource;
  busy: boolean;
  /** Hiring needs catalog; laying off doesn't (spec §6). */
  catalogOffline?: boolean;
  onHire(tierId: string): void;
  onLayOff(tierId: string): void;
}

/** Every unlocked tier as a card, plus the next locked one as a silhouette. */
export function Roster(props: Props) {
  const { catalog, state, live, busy, catalogOffline = false, onHire, onLayOff } = props;
  const { cash } = useDisplay(live);
  const tiers = [...catalog.tiers].sort((a, b) => a.display_order - b.display_order);
  const stageName = (n: number) => catalog.stages.find((s) => s.number === n)?.name ?? `Stage ${n}`;
  const firstLocked = tiers.findIndex((t) => t.unlock_stage > state.stage);
  const visible = firstLocked === -1 ? tiers : tiers.slice(0, firstLocked + 1);

  return (
    <ul className="cards">
      {visible.map((tier) =>
        tier.unlock_stage > state.stage ? (
          <li
            key={tier.id}
            className="card card--locked"
            tabIndex={0}
            {...tip(tier.name, tier.description, `Unlocks at ${stageName(tier.unlock_stage)}.`)}
          >
            <Portrait tier={tier} locked />
            <span className="card__name">{tier.name}</span>
            <span className="card__lock">
              <Icon name="lock" />
              <Icon name={`stage-${tier.unlock_stage}`} />
            </span>
          </li>
        ) : (
          <TierCard
            key={tier.id}
            tier={tier}
            staff={state.staff.find((s) => s.tier_id === tier.id)}
            state={state}
            homeName={stageName(tier.home_stage)}
            cash={cash}
            busy={busy}
            catalogOffline={catalogOffline}
            onHire={onHire}
            onLayOff={onLayOff}
          />
        ),
      )}
    </ul>
  );
}

function TierCard(props: {
  tier: Tier;
  staff?: StaffRow;
  state: GameState;
  homeName: string;
  cash: number;
  busy: boolean;
  catalogOffline: boolean;
  onHire(id: string): void;
  onLayOff(id: string): void;
}) {
  const { tier, staff, state } = props;
  const owned = staff?.quantity ?? 0;
  const price = hirePrice(tier, owned);
  const maxed = tier.max_quantity !== null && owned >= tier.max_quantity;
  const supervised = state.stage >= tier.home_stage;
  const quiet = state.quiet_quitting && tier.wage > 0;
  // Quiet quitting scales whatever they were doing, so a remote tier drops to remote × 20%.
  const effort = (supervised ? 1 : state.remote_efficiency) * (quiet ? QUIET_QUITTING_FACTOR : 1);
  const badge = quiet ? "quiet" : supervised ? "supervised" : "remote";
  const badgeText = quiet ? "Quiet" : supervised ? "Desk" : "Remote";
  const affordable = !maxed && props.cash >= price;

  return (
    <li
      className={`card${affordable ? " card--ready" : ""}`}
      {...tip(
        tier.name,
        tier.description,
        supervised
          ? "Has a desk: works at 100%."
          : `Works from home at ${Math.round(state.remote_efficiency * 100)}% until ${props.homeName}.`,
        tier.wage > 0 ? `Wage ${formatCents(tier.wage)}/s each.` : "Unpaid.",
      )}
    >
      <Portrait tier={tier} />
      <span className="card__owned" aria-label={`${owned} hired`}>
        <span className="card__x">×</span>
        {owned}
      </span>
      {owned > 0 && (
        <button
          type="button"
          className="card__layoff"
          disabled={props.busy}
          onClick={() => props.onLayOff(tier.id)}
          aria-label={`Lay off one ${tier.name} (no refund)`}
          {...tip("Lay off one", "No refund.")}
        >
          −
        </button>
      )}
      <span className="card__name">{tier.name}</span>
      <span className={`badge badge--${badge}`}>
        {badgeText} {Math.round(effort * 100)}%
      </span>
      <span className="card__rates">
        <span className="loc">{formatRate(staff?.loc_per_second ?? 0)}/s</span>
        <span className={tier.wage > 0 ? "money" : "muted"}>
          −{formatShortMoney(staff?.wages_per_second ?? 0)}/s
        </span>
      </span>
      <button
        type="button"
        className="btn card__buy"
        disabled={props.busy || props.catalogOffline || !affordable}
        title={props.catalogOffline ? "Catalog offline" : undefined}
        onClick={() => props.onHire(tier.id)}
      >
        {maxed ? (
          "Hired"
        ) : (
          <>
            <Icon name="cash" /> {formatMoney(price)}
          </>
        )}
      </button>
    </li>
  );
}

function Portrait({ tier, locked }: { tier: Tier; locked?: boolean }) {
  const src = art.portrait(tier.id);
  return (
    <span className={`card__pic${locked ? " card__pic--locked" : ""}`} aria-hidden="true">
      {src ? <img src={src} alt="" draggable={false} /> : tier.name.slice(0, 2)}
      {locked && <span className="card__unknown">?</span>}
    </span>
  );
}
