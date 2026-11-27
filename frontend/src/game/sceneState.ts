// The room (src/scene) was drawn for the Release 1 state shape. These adapters describe
// a v3 save in that shape, so the scene, its props and its characters keep working:
// offices are stages, roles with art are tiers, upgrades with a prop are upgrades.

import type { Content, Role, Save } from "./model";
import { deskOrder, deskSplit, effects, locPerClick, roleLps } from "./rules";
import type { Catalog, GameState, StaffRow } from "./types";

export function sceneCatalog(c: Content): Catalog {
  return {
    stages: c.offices.map((o) => ({
      number: o.number,
      name: o.name,
      description: o.description,
      cost: o.cost,
    })),
    tiers: c.roles
      .filter((r) => r.art)
      .map((r, i) => ({
        id: r.art!,
        name: r.name,
        description: r.description,
        display_order: i,
        unlock_stage: 1,
        home_stage: 1,
        base_cost: r.hire,
        cost_growth: c.balance.hire_growth,
        lps: r.lps,
        wage: r.salary,
        global_mult: 1,
        max_quantity: r.max,
      })),
    upgrades: c.upgrades
      .filter((u) => u.prop)
      .map((u) => ({
        id: u.prop!,
        name: u.name,
        description: u.description,
        category: "tech" as const,
        required_stage: 1,
        cost_loc: u.cost,
        effect: "click_add" as const,
        target_tier: null,
        value: 1,
        display_order: u.order,
      })),
  };
}

/** Changes only when something visible in the room changes. */
export function sceneKey(save: Save): string {
  return JSON.stringify([
    save.office,
    save.staff,
    save.upgrades,
    save.strike,
    Math.floor(Math.log10(1 + save.stats.loc_written)),
    Math.floor(Math.log10(1 + save.stats.earned)),
  ]);
}

export function sceneState(c: Content, save: Save): GameState {
  const e = effects(c, save);
  // People at a desk first, in desk order (they fill the room's spots in that order),
  // then everyone working from home, who joins on the wall TV.
  const atDesk = deskSplit(c, save, e);
  const row = (r: Role, quantity: number, supervised: boolean): StaffRow => ({
    tier_id: r.art!,
    name: r.name,
    quantity,
    supervised,
    loc_per_second: roleLps(c, save, r, e) * quantity,
    wages_per_second: r.salary > 0 ? 1 : 0,
  });
  const drawn = deskOrder(c, e).filter((r) => r.art && (save.staff[r.id] ?? 0) > 0);
  const staff: StaffRow[] = [
    ...drawn.filter((r) => atDesk[r.id] > 0).map((r) => row(r, atDesk[r.id], true)),
    ...drawn
      .filter((r) => save.staff[r.id] > atDesk[r.id])
      .map((r) => row(r, save.staff[r.id] - atDesk[r.id], false)),
  ];
  const props = new Set(
    save.upgrades
      .map((id) => c.upgrades.find((u) => u.id === id)?.prop)
      .filter(Boolean) as string[],
  );
  return {
    id: save.id,
    stage: save.office,
    loc: save.bank,
    cash: save.cash,
    total_loc_earned: save.stats.loc_written,
    total_cash_earned: save.stats.earned,
    loc_per_click: locPerClick(c, save, e),
    loc_per_second: 0,
    cash_per_second: 0,
    billing_rate: 0,
    wages_per_second: 0,
    remote_efficiency: 1,
    quiet_quitting: save.strike,
    payroll_runs_out_in: null,
    staff,
    upgrades: [...props],
    server_time: "",
  };
}
