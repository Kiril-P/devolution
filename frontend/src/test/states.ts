// Game states for tests, built with the real rules (economy.ts), not by hand.

import { DEFAULT_CATALOG } from "../game/defaults";
import { newGame, toGameState, type GameModel } from "../game/economy";
import type { GameState } from "../game/types";

/** A game at `stage` with `staff` hired ({tier: count}) and `upgrades` owned. */
export function stateWith(
  stage: number,
  staff: Record<string, number> = {},
  upgrades: string[] = [],
  money: Partial<Pick<GameModel, "cash" | "loc">> = {},
): GameState {
  const g: GameModel = { ...newGame("test", 0), stage, cash: 1e6, ...money };
  for (const [id, quantity] of Object.entries(staff)) {
    const t = DEFAULT_CATALOG.tiers.find((x) => x.id === id)!;
    g.tiers[id] = {
      name: t.name,
      quantity,
      lps: t.lps,
      wage: t.wage,
      home_stage: t.home_stage,
      global_mult: t.global_mult,
    };
  }
  for (const id of upgrades) {
    const u = DEFAULT_CATALOG.upgrades.find((x) => x.id === id)!;
    g.upgrades[id] = { name: u.name, effect: u.effect, target_tier: u.target_tier, value: u.value };
  }
  return toGameState(g);
}
