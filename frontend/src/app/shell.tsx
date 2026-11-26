import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useMuted } from "../audio";
import { Icon } from "../components/Icon";
import { Roster } from "../components/Roster";
import { Settings, Stats } from "../components/Stats";
import { Upgrades } from "../components/Upgrades";
import type { Catalog, GameState } from "../game/types";
import type { Game } from "../game/useGame";

// The desktop around the scene: windows, tabs, the taskbar and its tray.

export type Tab = "roster" | "upgrades" | "stats" | "settings";

export const TABS: { id: Tab; label: string; file: string }[] = [
  { id: "roster", label: "Roster", file: "ROSTER.EXE" },
  { id: "upgrades", label: "Upgrades", file: "UPGRADES.EXE" },
  { id: "stats", label: "Stats", file: "STATS.TXT" },
  { id: "settings", label: "Settings", file: "CONTROL.PNL" },
];

export function TabBody(props: {
  tab: Tab;
  catalog: Catalog;
  state: GameState;
  game: Game;
  engine: "local" | "http";
  onHire(id: string): void;
  onBuy(id: string): void;
  onPostcard?: () => void;
  onReset?: () => void;
}) {
  const { tab, catalog, state, game } = props;
  if (tab === "roster")
    return (
      <Roster
        catalog={catalog}
        state={state}
        live={game.live}
        busy={game.busy}
        catalogOffline={game.catalogOffline}
        onHire={props.onHire}
        onLayOff={(id) => void game.layOff(id)}
      />
    );
  if (tab === "upgrades")
    return (
      <Upgrades
        catalog={catalog}
        state={state}
        live={game.live}
        busy={game.busy}
        catalogOffline={game.catalogOffline}
        onBuy={props.onBuy}
      />
    );
  if (tab === "stats") return <Stats state={state} />;
  return <Settings engine={props.engine} onReset={props.onReset} onPostcard={props.onPostcard} />;
}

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

export function Tabs({ tab, onTab }: { tab: Tab; onTab(t: Tab): void }) {
  return (
    <div className="tabs" role="tablist">
      {TABS.map((t) => (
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
  roster: "roster",
  upgrades: "upgrades",
  stats: "stats",
  settings: "settings",
};

export function Taskbar(props: {
  tab: Tab | null;
  onTab(t: Tab | null): void;
  permit: boolean;
  /** The next stage is affordable: the Build button lights up. */
  canBuild: boolean;
  onPermit(): void;
  stage: number;
  stageName: string;
  children: ReactNode;
}) {
  const clock = useClock();
  return (
    <nav className="taskbar" aria-label="Windows">
      <span className="taskbar__logo" aria-hidden="true">
        <Icon name="cat" />
        DEVOLUTION
      </span>
      <span className="taskbar__items">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`taskbar__item taskbar__item--${t.id}${props.tab === t.id ? " taskbar__item--on" : ""}`}
            aria-pressed={props.tab === t.id}
            onClick={() => props.onTab(props.tab === t.id ? null : t.id)}
          >
            <Icon name={TAB_ICONS[t.id]} />
            {t.label}
          </button>
        ))}
        <button
          type="button"
          className={`taskbar__item${props.permit ? " taskbar__item--on" : ""}${props.canBuild ? " taskbar__item--ready" : ""}`}
          aria-pressed={props.permit}
          onClick={props.onPermit}
        >
          <Icon name={`stage-${Math.min(5, props.stage + 1)}`} />
          Build
        </button>
      </span>
      <span className="taskbar__key">{props.children}</span>
      <span className="taskbar__tray" title={props.stageName}>
        <Icon name={`stage-${props.stage}`} />
        <span className="taskbar__where">{props.stageName}</span>
        <time className="taskbar__clock">{clock}</time>
        <MuteButton />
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
