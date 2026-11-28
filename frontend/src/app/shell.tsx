import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useMuted } from "../audio";
import { Icon } from "../components/Icon";
import { blockable, tip } from "../components/Tooltip";
import { formatMoney } from "../format";

// The desktop around the scene: windows, tabs, the taskbar and its tray.

export type Tab =
  | "jobs"
  | "apps"
  | "portfolio"
  | "roster"
  | "upgrades"
  | "market"
  | "news"
  | "stats"
  | "settings";

export const TABS: { id: Tab; label: string; file: string }[] = [
  { id: "jobs", label: "Contracts", file: "CONTRACTS.EXE" },
  { id: "apps", label: "New App", file: "APPMAKER.EXE" },
  { id: "portfolio", label: "My Apps", file: "PORTFOLIO.XLS" },
  { id: "roster", label: "Team", file: "TEAM.EXE" },
  { id: "upgrades", label: "Upgrades", file: "UPGRADES.EXE" },
  { id: "market", label: "Market", file: "MARKET.EXE" },
  { id: "news", label: "News", file: "NEWS.TXT" },
  { id: "stats", label: "Stats", file: "STATS.TXT" },
  { id: "settings", label: "Settings", file: "CONTROL.PNL" },
];

export function Window(props: {
  title: string;
  className?: string;
  onClose?: () => void;
  onWheel?: (e: React.WheelEvent) => void;
  children: ReactNode;
}) {
  return (
    <section
      className={`win ${props.className ?? ""}`}
      aria-label={props.title}
      onWheel={props.onWheel}
    >
      <header className="win__bar">
        <span className="win__title">{props.title}</span>
        <span className="win__buttons">
          {props.onClose ? (
            <button
              type="button"
              className="win__lights"
              onClick={props.onClose}
              aria-label={`Minimise ${props.title}`}
              title="Minimise"
            />
          ) : (
            <span className="win__lights" aria-hidden="true" />
          )}
        </span>
      </header>
      <div className="win__body">{props.children}</div>
    </section>
  );
}

export function Tabs(props: { tab: Tab; onTab(t: Tab): void; tabs?: typeof TABS }) {
  const { tab, onTab } = props;
  return (
    <div className="tabs" role="tablist">
      {(props.tabs ?? TABS).map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          className={`tabs__tab${tab === t.id ? " tabs__tab--on" : ""}`}
          onClick={() => onTab(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export const TAB_ICONS: Record<Tab, string> = {
  jobs: "desk",
  apps: "tech",
  portfolio: "cash",
  roster: "roster",
  upgrades: "upgrades",
  market: "rate",
  news: "management",
  stats: "stats",
  settings: "settings",
};

export const MAIN_TABS: Tab[] = ["jobs", "apps", "portfolio", "roster", "upgrades", "market"];
const TRAY_TABS: Tab[] = ["news", "stats", "settings"];

export function Taskbar(props: {
  tab: Tab | null;
  onTab(t: Tab | null): void;
  /** The next office and why it can't be moved into yet (null: it can). No office left: null. */
  move: { cost: number; block: string | null } | null;
  onMove(): void;
  stage: number;
  stageName: string;
  /** Small badges on tabs, e.g. open bugs or new offers. */
  badges?: Partial<Record<Tab, number>>;
  /** Windows the studio level hasn't opened yet, with their level (app/unlocks.ts). */
  locked?: Partial<Record<Tab, number>>;
  /** Windows kept out of sight altogether, even greyed (the opening, app/unlocks.ts). */
  hidden?: Tab[];
  /** Open windows not used yet: marked NEW. */
  fresh?: Tab[];
  /** Hide UI: every window is hidden, and the button toggles that. */
  uiHidden?: boolean;
  onHideUi?(): void;
  children: ReactNode;
}) {
  const clock = useClock();
  const locked = props.locked ?? {};
  const hidden = props.hidden ?? [];
  // Only the next window to open shows (greyed, with its level); later ones stay hidden.
  const nextLevel = Math.min(...Object.values(locked));
  const tabs = TABS.filter(
    (t) =>
      MAIN_TABS.includes(t.id) &&
      !hidden.includes(t.id) &&
      (locked[t.id] ?? nextLevel) <= nextLevel,
  );
  return (
    <nav className="taskbar" aria-label="Windows">
      <span className="taskbar__side taskbar__side--left">
        <span className="taskbar__logo" aria-hidden="true">
          <Icon name="cat" />
          DEVOLUTION
        </span>
        <span className="taskbar__items">
          {tabs.map((t) =>
            locked[t.id] ? (
              <button
                key={t.id}
                type="button"
                className={`taskbar__item taskbar__item--${t.id} taskbar__item--locked`}
                disabled
                title={`Opens at studio level ${locked[t.id]}`}
              >
                <Icon name={TAB_ICONS[t.id]} />
                {t.label}
                <span className="taskbar__lock">LV {locked[t.id]}</span>
              </button>
            ) : (
              <button
                key={t.id}
                type="button"
                className={`taskbar__item taskbar__item--${t.id}${props.tab === t.id ? " taskbar__item--on" : ""}`}
                aria-pressed={props.tab === t.id}
                onClick={() => props.onTab(props.tab === t.id ? null : t.id)}
              >
                <Icon name={TAB_ICONS[t.id]} />
                {t.label}
                {props.badges?.[t.id] ? (
                  <span className="taskbar__badge">{props.badges[t.id]}</span>
                ) : props.fresh?.includes(t.id) ? (
                  <span className="taskbar__badge taskbar__badge--new">NEW</span>
                ) : null}
              </button>
            ),
          )}
        </span>
      </span>
      <span className="taskbar__key">{props.children}</span>
      <span className="taskbar__side">
        {props.move && (
          <button
            type="button"
            className={`taskbar__item taskbar__item--build${props.move.block ? " taskbar__item--off" : " taskbar__item--ready"}`}
            {...blockable(
              props.move.block,
              props.onMove,
              undefined,
              "A bigger office fits more staff and projects.",
            )}
          >
            <Icon name={`stage-${Math.min(5, props.stage + 1)}`} />
            <span className="taskbar__move">
              Move office
              <span className="taskbar__cost">{formatMoney(props.move.cost)}</span>
            </span>
          </button>
        )}
        {props.onHideUi && (
          <button
            type="button"
            className={`taskbar__item taskbar__item--hide${props.uiHidden ? " taskbar__item--on" : ""}`}
            aria-pressed={Boolean(props.uiHidden)}
            onClick={props.onHideUi}
            {...tip(
              undefined,
              props.uiHidden
                ? "Bring the windows back. (H)"
                : "Hide every window and just watch the room. (H)",
            )}
          >
            <Icon name="coffee" />
            {props.uiHidden ? "Show UI" : "Hide UI"}
          </button>
        )}
        <span className="taskbar__tray" title={props.stageName}>
          {TRAY_TABS.map((id) => (
            <button
              key={id}
              type="button"
              className={`taskbar__mute${props.tab === id ? " taskbar__mute--on" : ""}`}
              onClick={() => props.onTab(props.tab === id ? null : id)}
              aria-pressed={props.tab === id}
              aria-label={TABS.find((t) => t.id === id)!.label}
              title={TABS.find((t) => t.id === id)!.label}
            >
              <Icon name={TAB_ICONS[id]} />
            </button>
          ))}
          <Icon name={`stage-${props.stage}`} />
          <span className="taskbar__where">{props.stageName}</span>
          <time className="taskbar__clock">{clock}</time>
          <MuteButton />
        </span>
      </span>
    </nav>
  );
}

export function useClock() {
  const fmt = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const [t, setT] = useState(fmt);
  useEffect(() => {
    const id = window.setInterval(() => setT(fmt()), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return t;
}

/** Speaker toggle in the tray; the choice is remembered in this browser. */
export function MuteButton() {
  const [muted, setMuted] = useMuted();
  return (
    <button
      type="button"
      className="taskbar__mute"
      onClick={() => setMuted(!muted)}
      aria-pressed={muted}
      aria-label={muted ? "Sound off" : "Sound on"}
      title={muted ? "Sound off" : "Sound on"}
    >
      <Icon name={muted ? "sound-off" : "sound"} />
    </button>
  );
}
