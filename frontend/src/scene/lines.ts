// What people say in the room. Short: bubbles use the 5 px label font in scene pixels,
// so keep lines under about 22 characters (two lines at most).

export const TIER_LINES: Record<string, string[]> = {
  intern: [
    "is this paid?",
    "learning so much",
    "can i get a reference?",
    "i pushed to main",
    "what's a merge?",
  ],
  "junior-dev": [
    "works on my machine",
    "copied it. it works.",
    "quick fix, 2 mins",
    "who wrote this? oh.",
    "friday deploy!",
  ],
  "dev-farm": [
    "status: in progress",
    "will update tomorrow",
    "it's 3am here",
    "done. (not done)",
    "pls approve invoice",
  ],
  "senior-10x": [
    "rewrite it in rust",
    "i don't do tickets",
    "that's legacy now",
    "trust me",
    "it's self-documenting",
  ],
  "scrum-team": [
    "let's take it offline",
    "is this a blocker?",
    "story points: 8",
    "quick sync?",
    "per my last standup",
  ],
  "ai-copilot": [
    "LGTM",
    "approved my own PR",
    "as an ai, ship it",
    "i added 40 tests",
    "refactored. all of it.",
  ],
  "agent-swarm": [
    "standup's done",
    "you weren't invited",
    "we filed 900 tickets",
    "consensus reached",
    "spawning helpers",
  ],
  "quantum-farm": ["fixed and broken", "do not observe", "bug: maybe", "all states shipped"],
  alien: ["invoice: 9 zorbs", "ok on my planet", "brb, mothership", "your code is cute"],
  singularity: ["i have read it all", "i have notes", "you may rest now", "optimising you"],
  mike: ["mike.", "hey.", "done.", "cool."],
};

/** When payroll bounces, everyone with a wage says one of these instead. */
export const QUIET_LINES = [
  "is it payday?",
  "...",
  "updating my cv",
  "camera's off",
  "doing the minimum",
  "out of office",
];

/** Overheard on the huddle TV. */
export const HUDDLE_LINES = [
  "you're on mute",
  "can you see my screen?",
  "sorry, go ahead",
  "you froze",
  "brb",
  "hello? hello?",
];

/** Float up from the founder's CRT every few clicks. */
export const COMMITS = [
  "fix: fix",
  "revert 'revert'",
  "final_FINAL_v3",
  "wip",
  "it works now??",
  "remove console.log",
  "add console.log",
  "fix typo in fix",
  "temp hack (permanent)",
  "please work",
  "refactor everything",
  "update deps, pray",
  "minor changes (4k lines)",
  "undo yesterday",
];

/** Stable pseudo-random pick, so a render never changes what someone says. */
export function pick<T>(list: readonly T[], seed: number): T {
  const v = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return list[Math.floor((v - Math.floor(v)) * list.length)];
}
