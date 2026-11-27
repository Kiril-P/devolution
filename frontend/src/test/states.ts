// Scene-shaped game states (game/types.ts) for the room's tests. The room still uses the
// Release 1 shape; v3 saves are mapped onto it by game/sceneState.ts.

import type { Catalog, GameState } from "../game/types";

const STAGES: [string, number][] = [
  ["The Basement", 0],
  ["The Garage", 500],
  ["Coworking Space", 6000],
  ["Tech Campus", 250000],
  ["Orbital HQ", 50000000],
];
// [id, name, home stage]: the stage whose room has a desk row for them.
const TIERS: [string, string, number][] = [
  ["intern", "Unpaid Intern", 2],
  ["junior-dev", "Junior Developer", 3],
  ["dev-farm", "Outsourced Dev Farm", 4],
  ["senior-10x", "Senior 10x Engineer", 4],
  ["scrum-team", "Agile Scrum Team", 4],
  ["ai-copilot", "AI Coding Copilot", 4],
  ["agent-swarm", "Autonomous Agent Swarm", 5],
  ["quantum-farm", "Quantum Server Farm", 5],
  ["alien", "Alien Freelancer", 5],
  ["singularity", "Singularity Core", 5],
  ["mike", "Mike", 5],
];
const UPGRADES = [
  "mech-keyboard",
  "invoice-template",
  "second-monitor",
  "slack-huddles",
  "stack-overflow",
  "standing-desk",
  "payroll-software",
  "zoom-license",
  "ci-pipeline",
  "hourly-rates",
  "kubernetes",
  "four-day-week",
];

export const DEFAULT_CATALOG: Catalog = {
  stages: STAGES.map(([name, cost], i) => ({ number: i + 1, name, description: "", cost })),
  tiers: TIERS.map(([id, name, home], i) => ({
    id,
    name,
    description: "",
    display_order: i + 1,
    unlock_stage: 1,
    home_stage: home,
    base_cost: 10,
    cost_growth: 1.15,
    lps: 1,
    wage: id === "intern" || id === "ai-copilot" ? 0 : 1,
    global_mult: 1,
    max_quantity: id === "mike" ? 1 : null,
  })),
  upgrades: UPGRADES.map((id, i) => ({
    id,
    name: id,
    description: "",
    category: "tech",
    required_stage: 1,
    cost_loc: 10,
    effect: "click_add",
    target_tier: null,
    value: 1,
    display_order: i * 10,
  })),
};

export function blankState(stage = 1): GameState {
  return {
    id: "test",
    stage,
    loc: 0,
    cash: 1e6,
    total_loc_earned: 0,
    total_cash_earned: 0,
    loc_per_click: 1,
    loc_per_second: 0,
    cash_per_second: 0,
    billing_rate: 0,
    wages_per_second: 0,
    remote_efficiency: 0.5,
    quiet_quitting: false,
    payroll_runs_out_in: null,
    staff: [],
    upgrades: [],
    server_time: "",
  };
}

/** A room at `stage` with `staff` hired ({tier: count}) and `upgrades` owned. */
export function stateWith(
  stage: number,
  staff: Record<string, number> = {},
  upgrades: string[] = [],
  money: { cash?: number; loc?: number } = {},
): GameState {
  return {
    ...blankState(stage),
    ...money,
    staff: Object.entries(staff).map(([id, quantity]) => {
      const t = DEFAULT_CATALOG.tiers.find((x) => x.id === id)!;
      return {
        tier_id: id,
        name: t.name,
        quantity,
        supervised: stage >= t.home_stage,
        loc_per_second: quantity,
        wages_per_second: t.wage * quantity,
      };
    }),
    upgrades,
  };
}
