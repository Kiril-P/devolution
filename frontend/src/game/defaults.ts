import type { Catalog, Stage, Tier, Upgrade } from "./types";

// Default balance from docs/spec.md §4.8. The catalog seed migration is the real
// source; this copy feeds the local engine until the services are running.

const STAGES: Stage[] = [
  {
    number: 1,
    name: "The Basement",
    description: "Mum's basement. The Wi-Fi reaches, mostly.",
    cost: 0,
  },
  {
    number: 2,
    name: "The Garage",
    description: "Knock through the wall. Smells like oil and ambition.",
    cost: 500,
  },
  {
    number: 3,
    name: "Coworking Space",
    description: "Hot desks, cold brew, nobody talks.",
    cost: 6_000,
  },
  {
    number: 4,
    name: "Tech Campus",
    description: "A slide nobody uses. Badges for every door.",
    cost: 250_000,
  },
  {
    number: 5,
    name: "Orbital HQ",
    description: "Low orbit, high rent. The cat came too.",
    cost: 50_000_000,
  },
];

type TierRow = [string, string, string, number, number, number, number, number, Partial<Tier>?];

// prettier-ignore
const TIER_ROWS: TierRow[] = [
  ["intern", "Unpaid Intern", "Writes code. Mostly comments.", 1, 2, 15, 1, 0],
  ["junior-dev", "Junior Developer", "Copies from forums. Breaks prod on Fridays.", 2, 3, 120, 10, 3.5],
  ["dev-farm", "Outsourced Dev Farm", "Twelve time zones. One status update.", 3, 4, 1_300, 60, 21],
  ["senior-10x", "Senior 10x Engineer", "Rewrites everything in a weekend.", 3, 4, 14_000, 260, 91],
  ["scrum-team", "Agile Scrum Team", "Ships a burndown chart every sprint.", 3, 4, 150_000, 1_400, 490],
  ["ai-copilot", "AI Coding Copilot", "Approves its own pull requests.", 4, 4, 1_600_000, 7_800, 0],
  ["agent-swarm", "Autonomous Agent Swarm", "They held a standup without you.", 4, 5, 20_000_000, 44_000, 15_400],
  ["quantum-farm", "Quantum Server Farm", "Every bug, in every state, at once.", 4, 5, 330_000_000, 260_000, 91_000],
  ["alien", "Alien Freelancer", "Bills in a currency you can't spell.", 5, 5, 5.1e9, 1.6e6, 560_000],
  ["singularity", "Singularity Core", "Has read your code. Has notes.", 5, 5, 7.5e10, 1.0e7, 3.5e6],
  ["mike", "Mike", "Mike.", 5, 5, 1.0e12, 6.5e7, 1, { max_quantity: 1, global_mult: 2 }],
];

const TIERS: Tier[] = TIER_ROWS.map(
  ([id, name, description, unlock, home, cost, lps, wage, extra], i) => ({
    id,
    name,
    description,
    display_order: i + 1,
    unlock_stage: unlock,
    home_stage: home,
    base_cost: cost,
    cost_growth: 1.15,
    lps,
    wage,
    global_mult: 1,
    max_quantity: null,
    ...extra,
  }),
);

type UpgradeRow = [
  string,
  string,
  string,
  Upgrade["category"],
  number,
  number,
  Upgrade["effect"],
  string | null,
  number,
];

// prettier-ignore
const UPGRADE_ROWS: UpgradeRow[] = [
  ["mech-keyboard", "Mechanical Keyboard", "Louder. Not faster. A bit faster.", "hardware", 1, 50, "click_add", null, 1],
  ["invoice-template", "Invoice Template", "Now with a logo.", "management", 1, 200, "billing_mult", null, 1.5],
  ["second-monitor", "Second Monitor", "One for code, one for doubt.", "hardware", 2, 2_000, "click_mult", null, 2],
  ["slack-huddles", "Slack Huddles", "Remote staff now feel watched.", "management", 2, 3_000, "remote_add", null, 0.15],
  ["stack-overflow", "Stack Overflow Tab", "Juniors copy faster.", "tech", 2, 5_000, "tier_mult", "junior-dev", 2],
  ["standing-desk", "Standing Desk", "You stand. Briefly.", "hardware", 3, 25_000, "click_mult", null, 2],
  ["payroll-software", "Payroll Software", "Finds rounding errors. In your favour.", "management", 3, 40_000, "wage_mult", null, 0.9],
  ["zoom-license", "Zoom Pro Licence", "Cameras on. Spirits off.", "management", 3, 60_000, "remote_add", null, 0.15],
  ["ci-pipeline", "CI Pipeline", "Red, then green, then red.", "tech", 3, 100_000, "tier_mult", null, 1.5],
  ["hourly-rates", "Hourly Rates", "Every meeting is billable now.", "management", 4, 1_000_000, "billing_mult", null, 2],
  ["kubernetes", "Kubernetes", "Nobody knows how it works. It works.", "tech", 4, 2_500_000, "tier_mult", null, 2],
  ["four-day-week", "Four-Day Week", "Same pay, one less day of guilt.", "management", 5, 1e9, "wage_mult", null, 0.8],
];

const UPGRADES: Upgrade[] = UPGRADE_ROWS.map(
  ([id, name, description, category, stage, cost, effect, target, value], i) => ({
    id,
    name,
    description,
    category,
    required_stage: stage,
    cost_loc: cost,
    effect,
    target_tier: target,
    value,
    display_order: (i + 1) * 10,
  }),
);

export const DEFAULT_CATALOG: Catalog = { stages: STAGES, tiers: TIERS, upgrades: UPGRADES };
