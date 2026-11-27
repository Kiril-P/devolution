// The Release 1 state shape the room (src/scene) and its helpers in src/app read. v3
// saves are described in this shape by sceneState.ts.

export interface Stage {
  number: number;
  name: string;
  description: string;
  cost: number;
}

export interface Tier {
  id: string;
  name: string;
  description: string;
  display_order: number;
  unlock_stage: number;
  home_stage: number;
  base_cost: number;
  cost_growth: number;
  lps: number;
  wage: number;
  global_mult: number;
  max_quantity: number | null;
}

export interface Upgrade {
  id: string;
  name: string;
  description: string;
  category: "hardware" | "management" | "tech";
  required_stage: number;
  cost_loc: number;
  effect: "click_add" | "click_mult" | "tier_mult" | "billing_mult" | "wage_mult" | "remote_add";
  target_tier: string | null;
  value: number;
  display_order: number;
}

export interface Catalog {
  stages: Stage[];
  tiers: Tier[];
  upgrades: Upgrade[];
}

export interface StaffRow {
  tier_id: string;
  name: string;
  quantity: number;
  supervised: boolean;
  loc_per_second: number;
  wages_per_second: number;
}

export interface GameState {
  id: string;
  stage: number;
  loc: number;
  cash: number;
  total_loc_earned: number;
  total_cash_earned: number;
  loc_per_click: number;
  loc_per_second: number;
  cash_per_second: number;
  billing_rate: number;
  wages_per_second: number;
  remote_efficiency: number;
  quiet_quitting: boolean;
  payroll_runs_out_in: number | null;
  staff: StaffRow[];
  upgrades: string[];
  server_time: string;
}
