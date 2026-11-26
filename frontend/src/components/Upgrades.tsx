import { formatNumber } from "../format";
import type { Catalog, GameState, Upgrade } from "../game/types";
import { useDisplay, type LiveSource } from "../game/useGame";
import { Icon } from "./Icon";
import { tip } from "./Tooltip";

interface Props {
  catalog: Catalog;
  state: GameState;
  live: LiveSource;
  busy: boolean;
  catalogOffline?: boolean;
  onBuy(upgradeId: string): void;
}

/** Upgrades as cards: available now, then next stage's as previews, then owned ones as chips. */
export function Upgrades({ catalog, state, live, busy, catalogOffline = false, onBuy }: Props) {
  const { loc } = useDisplay(live);
  const owned = new Set(state.upgrades);
  const shop = catalog.upgrades
    .filter((u) => !owned.has(u.id) && u.required_stage <= state.stage + 1)
    .sort((a, b) => a.required_stage - b.required_stage || a.display_order - b.display_order);
  const bought = catalog.upgrades.filter((u) => owned.has(u.id));
  const stageName = (n: number) => catalog.stages.find((s) => s.number === n)?.name ?? `Stage ${n}`;

  return (
    <ul className="cards">
      {shop.map((u) => {
        const locked = u.required_stage > state.stage;
        const ready = !locked && loc >= u.cost_loc;
        return (
          <li
            key={u.id}
            className={`card card--upgrade${locked ? " card--locked" : ""}${ready ? " card--ready" : ""}`}
            tabIndex={locked ? 0 : undefined}
            {...tip(
              u.name,
              u.description,
              describeEffect(u, catalog),
              locked && `Unlocks at ${stageName(u.required_stage)}.`,
            )}
          >
            <span className="card__cat">
              <Icon name={u.category} />
              <span className="card__catname">{u.category}</span>
            </span>
            <span className="card__name">{u.name}</span>
            <span className="card__effect">{describeEffect(u, catalog)}</span>
            {locked ? (
              <span className="card__lock">
                <Icon name="lock" />
                <Icon name={`stage-${u.required_stage}`} />
              </span>
            ) : (
              <button
                type="button"
                className="btn card__buy"
                disabled={busy || catalogOffline || !ready}
                title={catalogOffline ? "Catalog offline" : undefined}
                onClick={() => onBuy(u.id)}
              >
                <Icon name="loc" /> {formatNumber(u.cost_loc)}
              </button>
            )}
          </li>
        );
      })}
      {shop.length === 0 && (
        <li className="card card--empty">Nothing left to buy here. Build the next stage.</li>
      )}
      {bought.length > 0 && (
        <li className="card card--owned">
          <span className="card__catname">Owned · {bought.length}</span>
          <ul className="chips">
            {bought.map((u) => (
              <li
                key={u.id}
                className="chip"
                tabIndex={0}
                {...tip(u.name, describeEffect(u, catalog))}
              >
                <Icon name={u.category} label={u.name} />
              </li>
            ))}
          </ul>
        </li>
      )}
    </ul>
  );
}

export function describeEffect(u: Upgrade, catalog: Catalog): string {
  switch (u.effect) {
    case "click_add":
      return `+${u.value} LoC per click`;
    case "click_mult":
      return `×${u.value} LoC per click`;
    case "tier_mult": {
      const who = u.target_tier
        ? (catalog.tiers.find((t) => t.id === u.target_tier)?.name ?? u.target_tier)
        : "Everyone";
      return `${who} ×${u.value}`;
    }
    case "billing_mult":
      return `×${u.value} $ per LoC`;
    case "wage_mult":
      return `Wages −${Math.round((1 - u.value) * 100)}%`;
    case "remote_add":
      return `Remote +${Math.round(u.value * 100)}% effort`;
  }
}
