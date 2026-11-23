import { asset } from "../scene/assets";

const FALLBACK: Record<string, string> = {
  loc: "{}",
  cash: "$",
  rate: "↑",
  lock: "▣",
  wage: "−$",
  warning: "!",
  settings: "⚙",
  stats: "▤",
  roster: "☺",
  upgrades: "✚",
};

/** A 12×12 pixel icon from assets/ui/icons, drawn at the UI scale. */
export function Icon({ name, label }: { name: string; label?: string }) {
  const src = asset(`ui/icons/${name}.png`);
  if (src)
    return (
      <img className="icon" src={src} alt={label ?? ""} aria-hidden={!label} draggable={false} />
    );
  return (
    <span className="icon icon--text" aria-hidden={!label}>
      {FALLBACK[name] ?? "·"}
    </span>
  );
}
