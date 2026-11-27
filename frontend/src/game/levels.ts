// What each studio level opens (docs/game-design-v3.md §6.8), worked out from the content:
// the `level` on every definition and balance.system_levels. Pure, so the level panel,
// the level-up card and the tests all read the same list.

import type { Content, GameSystem, Tier } from "./model";
import { CATEGORY_SYSTEM, levelTitle, monthLabel, systemLevel, xpFor } from "./rules";

export interface LevelStep {
  level: number;
  title: string;
  /** Total XP needed to reach it. */
  xp: number;
  /** One short line per kind of thing it opens. */
  unlocks: string[];
}

const SYSTEM_NAMES: Record<GameSystem, string> = {
  rnd: "R&D in Upgrades",
  market: "the Market and market research",
  devops: "DevOps upgrades",
  training: "Training upgrades",
  sequels: "Version 2.0 sequels",
};

const TIERS: Tier[] = ["small", "medium", "large"];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function unlocksAt(c: Content, level: number): string[] {
  const later = (year: number) =>
    year > c.balance.start_year ? ` (${monthLabel(c, year).replace(/^Jan /, "")})` : "";
  const named = (items: { name: string; year: number }[]) =>
    items.map((i) => i.name + later(i.year)).join(", ");
  const lines: string[] = [];

  const systems: string[] = [];
  if (c.balance.apps.small.level === level) systems.push("Apps");
  for (const s of Object.keys(SYSTEM_NAMES) as GameSystem[])
    if (level > 1 && systemLevel(c, s) === level) systems.push(SYSTEM_NAMES[s]);
  if (systems.length) lines.push(`Opens ${systems.join(", ")}`);

  const sizes = [
    ...TIERS.filter((t) => t !== "small" && c.balance.contracts[t].level === level).map(
      (t) => `${cap(t)} contracts`,
    ),
    ...TIERS.filter((t) => t !== "small" && level > 1 && c.balance.apps[t].level === level).map(
      (t) => `${cap(t)} apps`,
    ),
  ];
  if (sizes.length) lines.push(sizes.join(", "));

  const roles = c.roles.filter((r) => level > 1 && r.level === level);
  if (roles.length) lines.push(`Hire: ${named(roles)}`);
  const offices = c.offices.filter((o) => level > 1 && (o.level ?? 1) === level);
  if (offices.length) lines.push(`Move to: ${named(offices)}`);

  const upgrades = c.upgrades.filter((u) => {
    if (u.category === "training") return false;
    const system = CATEGORY_SYSTEM[u.category];
    return level > 1 && Math.max(u.level, system ? systemLevel(c, system) : 1) === level;
  });
  if (upgrades.length) lines.push(`Upgrades: ${named(upgrades)}`);

  const rnd = [...c.genres, ...c.topics, ...c.platforms, ...c.features].filter(
    (d) => !d.start && level > 1 && Math.max(d.level ?? 1, systemLevel(c, "rnd")) === level,
  );
  if (rnd.length) lines.push(`R&D: ${named(rnd)}`);

  if (level > 7) lines.push(`R&D ${Math.round(c.balance.rnd_discount_per_level * 100)}% cheaper`);
  return lines;
}

/** Levels 1 to `upTo` (default: the highest level any definition needs, at least 10). */
export function levelRoadmap(c: Content, upTo?: number): LevelStep[] {
  const top =
    upTo ??
    Math.min(
      c.balance.max_level,
      Math.max(
        10,
        ...c.roles.map((r) => r.level),
        ...c.upgrades.map((u) => u.level),
        ...c.offices.map((o) => o.level ?? 1),
      ),
    );
  return Array.from({ length: top }, (_, i) => ({
    level: i + 1,
    title: levelTitle(c, i + 1),
    xp: xpFor(c, i + 1),
    unlocks: unlocksAt(c, i + 1),
  }));
}
