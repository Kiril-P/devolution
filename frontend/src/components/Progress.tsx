import { formatMoney } from "../format";
import type { Catalog, GameState } from "../game/types";
import { useDisplay, type LiveSource } from "../game/useGame";
import { Icon } from "./Icon";
import { tip } from "./Tooltip";

interface PermitProps {
  catalog: Catalog;
  state: GameState;
  live: LiveSource;
  busy: boolean;
  catalogOffline?: boolean;
  onExpand(stage: number): void;
}

/** The next stage as a compact card; the details live in its tooltip (spec §8). */
export function PermitCard(props: PermitProps) {
  const { catalog, state, live, busy, catalogOffline = false, onExpand } = props;
  const { cash } = useDisplay(live);
  const next = catalog.stages.find((s) => s.number === state.stage + 1);
  if (!next)
    return (
      <div className="permit permit--done">
        <Icon name={`stage-${state.stage}`} />
        <span className="permit__name">Nothing left to build.</span>
      </div>
    );
  const desks = catalog.tiers.filter((t) => t.home_stage === next.number).map((t) => t.name);
  const unlocks = catalog.tiers.filter((t) => t.unlock_stage === next.number).map((t) => t.name);
  return (
    <div
      className="permit"
      {...tip(
        next.name,
        next.description,
        desks.length > 0 && `Gives a desk to: ${desks.join(", ")}.`,
        unlocks.length > 0 && `Unlocks hiring: ${unlocks.join(", ")}.`,
      )}
    >
      <span className="permit__pic">
        <Icon name={`stage-${next.number}`} />
      </span>
      <span className="permit__text">
        <span className="permit__kicker">Next stage</span>
        <span className="permit__name">{next.name}</span>
      </span>
      <button
        type="button"
        className="btn permit__buy"
        disabled={busy || catalogOffline || cash < next.cost}
        onClick={() => onExpand(next.number)}
      >
        {catalogOffline ? (
          "Catalog offline"
        ) : (
          <>
            Build <Icon name="cash" /> {formatMoney(next.cost)}
          </>
        )}
      </button>
    </div>
  );
}

export function StagePath({ catalog, stage }: { catalog: Catalog; stage: number }) {
  return (
    <nav className="path" aria-label="Stages">
      <ol>
        {catalog.stages.map((s) => {
          const status = s.number === stage ? "now" : s.number < stage ? "done" : "next";
          return (
            <li
              key={s.number}
              className={`path__pip path__pip--${status}`}
              aria-current={status === "now" ? "step" : undefined}
              tabIndex={0}
              {...tip(
                s.name,
                status === "done"
                  ? "Built."
                  : status === "now"
                    ? "You are here."
                    : formatMoney(s.cost),
              )}
            >
              <Icon name={`stage-${s.number}`} label={s.name} />
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
