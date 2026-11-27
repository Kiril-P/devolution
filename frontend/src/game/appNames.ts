// Funny default names for custom apps. Parodies of tech and pop culture, never a real
// product name verbatim. Pure and seeded: the same save, genre, topic and roll always give
// the same name, so a reroll is just the next roll number.

import { hash } from "./rng";

/** Names that only make sense for one genre. */
const GENRE_NAMES: Record<string, string[]> = {
  "word-processor": [
    "Macrohard Wurd",
    "Clippy's Revenge",
    "Comic Sans Studio",
    "Lorem Ipsum Pro",
    "Notepad--",
    "Typo Royale",
    "Ctrl+Z Life",
    "Page Turner 3000",
    "Kerning Bad",
  ],
  spreadsheet: [
    "Excelent",
    "Sheet Happens",
    "Cell Phone",
    "VLOOKUP & Chill",
    "#REF! Rage",
    "Pivot Pivot Pivot",
    "Merge Cells Inc.",
    "Grid Expectations",
  ],
  accounting: [
    "QuickerBooks",
    "TurboTaxi",
    "Debit Card Games",
    "Ledger of Legends",
    "Creative Accounting",
    "Balance Sheet Fighter",
    "Tax Evasion Simulator",
    "Spreadsheets & Spreadsheets",
  ],
  "video-game": [
    "Quarter-Life 3",
    "Grand Theft Autosave",
    "Call of Doody: Bug Ops",
    "World of Warcrap",
    "Dark Souls of Excel",
    "Minecrash",
    "Super Mairo Kernel",
    "Leeroy Simulator",
    "Untitled Goose Clone",
    "Press F to Ship",
  ],
  "project-manager": [
    "Jirassic Park",
    "Ganttastic",
    "Kanban Kenobi",
    "Trellno",
    "Meeting About Meetings",
    "Sprint to Nowhere",
    "Asana Grande",
    "Deadline Dodger",
  ],
  "team-chat": [
    "Slackers",
    "Discordant",
    "Teams (Unread: 99+)",
    "Reply All Royale",
    "Per My Last Message",
    "You're on Mute",
    "Thumbs Up Only",
    "@channel Panic",
  ],
  "social-media": [
    "Facebrook",
    "Instagran",
    "TikTak",
    "My Space Odyssey",
    "Chirper But Worse",
    "LinkedOut",
    "Doomscroll Deluxe",
    "Ratio Royale",
    "Thoughts & Prayers",
  ],
  "dating-app": [
    "Tinderbox",
    "Swipe Left Right Now",
    "Bumblebore",
    "Hingeworthy",
    "Ghostbusters Dating",
    "It's a Match (Not)",
    "Plenty of Phish",
    "Love Is Blind Pull",
  ],
  "fitness-tracker": [
    "FitBitter",
    "Couch to 5K Never",
    "Leg Day Dodger",
    "Step Counter-Strike",
    "Sweatcoin Mine",
    "Starva Wars",
    "Bro Split Pro",
    "Rest Day Royale",
  ],
  "delivery-app": [
    "Uber Hungry",
    "DoorDashing",
    "Deliveroo-Boo",
    "Just Leave It",
    "Cold Fries Express",
    "Where's My Order?",
    "Grubbub",
    "Porch Pirate Deluxe",
  ],
};

/** A word for the topic, to put in front of a genre noun. */
const TOPIC_WORDS: Record<string, string[]> = {
  finance: ["Stonks", "HODL", "Moonshot", "Wall Street Bets", "Bear Market"],
  education: ["Big Brain", "Homework Hero", "Pop Quiz", "Galaxy Brain", "Duolingon't"],
  music: ["Spotifried", "Drop the Bass", "Lo-Fi Beats", "Air Guitar", "Never Gonna Give"],
  food: ["Pineapple Pizza", "Avocado Toast", "Gordon Rams-eh", "Sad Desk Salad", "Snacc"],
  travel: ["Jet Lag", "AirBnBnB", "Lost Luggage", "Are We There Yet", "Wanderlust"],
  "real-estate": ["Open House", "Zillowish", "Avocado Mortgage", "Tiny House", "Landlord"],
  healthcare: ["WebMed Says Cancer", "Dr. Goggle", "Hypochondria", "Copay", "Placebo"],
  cars: ["Vroom Vroom", "Check Engine", "Fast & Curious 11", "Nikola Volts", "Parallel Park"],
  esports: ["GG EZ", "Git Gud", "Rage Quit", "360 No Scope", "AFK", "Pay2Win"],
};

/** A noun for the genre, to put after a topic word. */
const GENRE_NOUNS: Record<string, string[]> = {
  "word-processor": ["Docs", "Writer", "Pages"],
  spreadsheet: ["Sheets", "Grid", "Cells"],
  accounting: ["Books", "Ledger", "Tax"],
  "video-game": ["Simulator", "Royale", "Quest", "Kart"],
  "project-manager": ["Board", "Sprint", "Planner"],
  "team-chat": ["Chat", "Huddle", "Threads"],
  "social-media": ["gram", "Feed", "Book"],
  "dating-app": ["Match", "Swipe", "Crush"],
  "fitness-tracker": ["Fit", "Steps", "Gains"],
  "delivery-app": ["Eats", "Dash", "Drop"],
};

/** Startup decorations, applied now and then. `$` is the name. */
const FLAVORS = [
  "$ Pro Max",
  "$ 2: Electric Boogaloo",
  "$.js",
  "i$",
  "$ (Beta)",
  "$ for Blockchain",
  "$ AI",
  "$ Enterprise Edition",
  "$ Lite",
  "$ 365",
  "Yet Another $",
  "$ but in Rust",
  "$ X",
];

const MAX = 40;

const pick = <T>(list: T[], ...parts: (string | number)[]): T =>
  list[Math.floor(hash(...parts) * list.length)];

/**
 * A funny name for an app of this genre and topic. `roll` 0 is the first suggestion;
 * 1, 2, 3... are rerolls. Unknown genres or topics (modded content) still get a name.
 */
export function appName(genre: string, topic: string, seed: number, roll = 0): string {
  const k = (part: string) => [seed, "app-name", part, genre, topic, roll] as const;
  const own = GENRE_NAMES[genre] ?? [];
  const words = TOPIC_WORDS[topic] ?? [];
  const nouns = GENRE_NOUNS[genre] ?? ["App"];
  // Mostly a genre parody; otherwise a topic word glued to a genre noun.
  const useOwn = own.length > 0 && (words.length === 0 || hash(...k("style")) < 0.6);
  let name = useOwn
    ? pick(own, ...k("own"))
    : joinNoun(
        pick(words.length ? words : ["Totally Original"], ...k("word")),
        pick(nouns, ...k("noun")),
      );
  if (hash(...k("flavor?")) < 0.3) {
    const flavored = pick(FLAVORS, ...k("flavor")).replace("$", name);
    if (flavored.length <= MAX) name = flavored;
  }
  return name.slice(0, MAX);
}

/** "Stonks" + "gram" = "Stonksgram"; "Stonks" + "Sheets" = "Stonks Sheets". */
function joinNoun(word: string, noun: string): string {
  return noun[0] === noun[0].toLowerCase() ? `${word}${noun}` : `${word} ${noun}`;
}

/** The next roll after `roll` whose name differs from the current one, so a reroll always changes it. */
export function nextNameRoll(genre: string, topic: string, seed: number, roll: number): number {
  const now = appName(genre, topic, seed, roll);
  let next = roll + 1;
  while (next < roll + 20 && appName(genre, topic, seed, next) === now) next++;
  return next;
}
