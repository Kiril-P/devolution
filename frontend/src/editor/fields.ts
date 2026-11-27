import type { Item, Kind } from "./client";

/** Labels for the kind picker: [plural for the list, singular for "New ..."]. */
export const KIND_LABELS: Record<Kind, [string, string]> = {
  balance: ["Balance", "balance"],
  role: ["Roles", "role"],
  office: ["Offices", "office"],
  upgrade: ["Upgrades", "upgrade"],
  genre: ["Genres", "genre"],
  topic: ["Topics", "topic"],
  platform: ["Platforms", "platform"],
  feature: ["Features", "feature"],
  contract: ["Contracts", "contract"],
  rival: ["Rivals", "rival"],
  event: ["Market events", "event"],
  challenge: ["Challenges", "challenge"],
  achievement: ["Achievements", "achievement"],
};

/** Balance is one fixed object (row `default`): it can be edited, not created or deleted. */
export const BALANCE_ID = "default";

/** The id in the URL: `default` for balance, the item's own id for the rest. */
export function itemKey(kind: Kind, item: Item): string {
  return kind === "balance" ? BALANCE_ID : String(item.id);
}

/** What the list shows for an item: its name, title or prompt, else its id. */
export function itemLabel(kind: Kind, item: Item): string {
  if (kind === "balance") return "Balance (all tuning numbers)";
  for (const field of ["name", "title", "prompt"]) {
    const value = item[field];
    if (typeof value === "string" && value) return value;
  }
  return itemKey(kind, item);
}

export function pretty(item: Item): string {
  return JSON.stringify(item, null, 2);
}

export type Parsed = { ok: true; item: Item } | { ok: false; error: string };

/**
 * Parse the textarea. Only checks that it is a JSON object (with an id, except balance):
 * catalog owns the rules and its 422 message is shown under the textarea.
 */
export function parseItem(kind: Kind, text: string): Parsed {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { ok: false, error: "The definition must be a JSON object: { ... }." };
  }
  const item = value as Item;
  if (kind !== "balance" && (typeof item.id !== "string" || item.id === "")) {
    return { ok: false, error: 'The definition needs an "id" string.' };
  }
  return { ok: true, item };
}

/**
 * A starting point for a new item: a copy of the first one with a blank id, so every
 * field the catalog requires is already there.
 */
export function template(items: Item[]): Item {
  return items.length > 0 ? { ...structuredClone(items[0]), id: "" } : { id: "" };
}
