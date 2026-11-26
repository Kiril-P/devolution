// Shapes from docs/spec.md §5 (catalog) and §6 (progression).

import type { StudioView } from "./studio";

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

export type UpgradeCategory = "hardware" | "management" | "tech";
export type UpgradeEffect =
  | "click_add"
  | "click_mult"
  | "tier_mult"
  | "billing_mult"
  | "wage_mult"
  | "remote_add";

export interface Upgrade {
  id: string;
  name: string;
  description: string;
  category: UpgradeCategory;
  required_stage: number;
  cost_loc: number;
  effect: UpgradeEffect;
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
  /** Only on GET /games/{id}: what that load's settle covered (spec §6). */
  away?: AwaySummary;
  /** Contracts mode (local engine only, a Release 2 prototype): cash comes from jobs. */
  studio?: StudioView;
}

/** What one settle covered: the "While you were away" numbers (spec §4.4, §6). */
export interface AwaySummary {
  elapsed_seconds: number;
  /** The part that was credited: at most 8 h. */
  seconds: number;
  capped: boolean;
  loc: number;
  cash_billed: number;
  wages_paid: number;
  cash_change: number;
  quiet_quitting_started: boolean;
  payroll_ran_out_after: number | null;
}

/** Error body every non-2xx response carries (spec §3). */
export interface ApiErrorBody {
  error: string;
  message: string;
}
