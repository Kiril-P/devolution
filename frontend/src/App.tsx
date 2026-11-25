import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { audio } from "./audio";
import { useSoundtrack, useStageTransition, useViewport } from "./app/hooks";
import { useMilestones } from "./app/milestones";
import { TABS, TabBody, Tabs, Taskbar, Window, type Tab } from "./app/shell";
import { Header } from "./components/Header";
import { PermitCard, StagePath } from "./components/Progress";
import { TooltipLayer } from "./components/Tooltip";
import { LocalGameApi } from "./game/api";
import { useGame } from "./game/useGame";
import { stageBackground } from "./scene/assets";

const COMPACT_MAX = 900;

export default function App() {
  // Until the progression service has game endpoints (#9, #10), the rules run locally.
  const api = useMemo(() => new LocalGameApi(), []);
  const game = useGame(api);
  const { catalog, state } = game;
  const [tab, setTab] = useState<Tab | null>("roster");
  const [permit, setPermit] = useState(false);
  const cashRef = useRef<HTMLDivElement>(null);
  const viewport = useViewport();
  const compact = viewport.w <= COMPACT_MAX;
  // UI pixel size: 3 on big screens, else 2 (the scene camera takes this over later).
  const ui = !compact && viewport.w >= 1800 && viewport.h >= 1000 ? 3 : 2;
  const [clicks, setClicks] = useState(0);
  const milestone = useMilestones(state, catalog);
  const transition = useStageTransition(state, catalog);
  useSoundtrack(state?.stage ?? null, state?.quiet_quitting ?? false, milestone);

  const { writeCode: countClick, hire: apiHire, buyUpgrade: apiBuy } = game;
  const writeCode = useCallback(() => {
    countClick();
    audio.play("click");
    setClicks((n) => n + 1);
  }, [countClick]);
  const hire = useCallback(
    (id: string) => void apiHire(id).then((ok) => ok && audio.play("hire")),
    [apiHire],
  );
  const buyUpgrade = useCallback(
    (id: string) => void apiBuy(id).then((ok) => ok && audio.play("buy")),
    [apiBuy],
  );

  const selectTab = useCallback((t: Tab | null) => {
    audio.play("tick");
    setTab(t);
  }, []);

  // Space writes code, unless a button or field has focus.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat) return;
      const t = e.target as HTMLElement;
      if (t.closest("button, input, textarea, select, summary")) return;
      e.preventDefault();
      writeCode();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [writeCode]);

  if (!catalog || !state)
    return (
      <main className="loading">
        <h1>DEVOLUTION</h1>
        <p>{game.notice ?? "Booting the CRT…"}</p>
      </main>
    );

  const stageName = catalog.stages.find((s) => s.number === state.stage)?.name ?? "";
  const activeTab = compact ? (tab ?? "roster") : tab;
  const nextStage = catalog.stages.find((s) => s.number === state.stage + 1);
  const canBuild = Boolean(nextStage && state.cash >= nextStage.cost);
  const writeKey = (
    <button type="button" className="key-write" onClick={writeCode}>
      <span className="key-write__cap">Write code</span>
      <span className="key-write__hint">Space</span>
    </button>
  );
  const gameCls = [
    "game",
    compact ? "game--compact" : "",
    state.quiet_quitting ? "game--quiet" : "",
    transition ? "game--transition" : "",
    permit && !compact ? "game--permit" : "",
  ].join(" ");

  return (
    <div className={gameCls} style={{ "--px": `${ui}px` } as CSSProperties}>
      {/* The stage's backdrop for now; the layered, living scene replaces it (#15). */}
      <div className="stage-view">
        <img
          className="stage-view__backdrop"
          src={stageBackground(state.stage)}
          alt={`${stageName} background`}
          draggable={false}
        />
        <div className="vignette" aria-hidden="true" />
      </div>

      <Header state={state} live={game.live} locPulse={clicks} cashPulse={0} cashRef={cashRef} />

      {milestone?.visible && (
        <div
          key={milestone.id}
          className={`banner banner--milestone${state.quiet_quitting ? " banner--low" : ""}`}
          role="status"
        >
          <span className="banner__title">{milestone.title}</span>
          <span>{milestone.text}</span>
        </div>
      )}

      {state.quiet_quitting && (
        <p className="banner" role="alert">
          <span className="banner__title">Payroll bounced</span>
          <span>Your team is quietly quitting.</span>
        </p>
      )}

      {compact && writeKey}

      {(compact || permit) && (
        <Window
          title="PERMIT.TXT"
          className="win--permit"
          onClose={compact ? undefined : () => setPermit(false)}
        >
          <PermitCard
            catalog={catalog}
            state={state}
            live={game.live}
            busy={game.busy}
            onExpand={(n) => void game.expand(n)}
          />
          <StagePath catalog={catalog} stage={state.stage} />
        </Window>
      )}

      {activeTab && (
        <Window
          title={TABS.find((t) => t.id === activeTab)!.file}
          className="win--dock"
          onClose={compact ? undefined : () => setTab(null)}
          onWheel={(e) => {
            const row = (e.currentTarget as HTMLElement).querySelector(".cards");
            if (row && Math.abs(e.deltaY) > Math.abs(e.deltaX)) row.scrollLeft += e.deltaY;
          }}
        >
          {compact && <Tabs tab={activeTab} onTab={selectTab} />}
          <TabBody
            tab={activeTab}
            catalog={catalog}
            state={state}
            game={game}
            onHire={hire}
            onBuy={buyUpgrade}
            onReset={() => {
              if (!window.confirm("Start over? Your company, staff and cash are gone for good."))
                return;
              game.discardClicks(); // otherwise the reload's flush sends them to the new game
              api.reset();
              window.location.reload();
            }}
            engine={api.kind}
          />
        </Window>
      )}

      {!compact && (
        <Taskbar
          tab={tab}
          onTab={selectTab}
          permit={permit}
          canBuild={canBuild}
          onPermit={() => {
            audio.play("tick");
            setPermit((p) => !p);
          }}
          stage={state.stage}
          stageName={stageName}
        >
          {writeKey}
        </Taskbar>
      )}

      {game.notice && (
        <p className="toast" role="status">
          {game.notice}
        </p>
      )}

      <TooltipLayer />
    </div>
  );
}
