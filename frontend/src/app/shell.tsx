import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { useMuted } from "../audio";
import { Icon } from "../components/Icon";
import { Jobs } from "../components/Jobs";
import { Roster } from "../components/Roster";
import { Settings, Stats } from "../components/Stats";
import { Upgrades } from "../components/Upgrades";
import type { Catalog, GameState } from "../game/types";
import type { Game } from "../game/useGame";

// The desktop around the scene: windows, tabs, the taskbar and its tray.

export type Tab = "jobs" | "roster" | "upgrades" | "stats" | "settings";

export const TABS: { id: Tab; label: string; file: string }[] = [
  { id: "jobs", label: "Jobs", file: "JOBS.EXE" },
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
  onPitch(offerId: string): void;
  onReview(jobId: string): void;
  onPostcard?: () => void;
  onReset?: () => void;
}) {
  const { tab, catalog, state, game } = props;
  if (tab === "jobs")
    return (
      <Jobs
        state={state}
        live={game.live}
        busy={game.busy}
        onTake={(id) => void game.acceptContract(id)}
        onPitch={props.onPitch}
        onDrop={(id) => void game.dropContract(id)}
        onFocus={(id) => void game.focusJob(id)}
        onReview={props.onReview}
        onAutopilot={(on) => void game.setAutopilot(on)}
      />
    );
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

/** The tabs this game has: Jobs only in contracts mode. */
export function tabsFor(state: GameState) {
  return TABS.filter((t) => t.id !== "jobs" || state.studio);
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
  tabs?: typeof TABS;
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
        {(props.tabs ?? TABS).map((t) => (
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
          className={`taskbar__item taskbar__item--build${props.permit ? " taskbar__item--on" : ""}${props.canBuild ? " taskbar__item--ready" : ""}`}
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
