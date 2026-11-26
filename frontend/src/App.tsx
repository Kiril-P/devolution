import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { audio } from "./audio";
import { compactCamera, COMPACT_MAX, desktopCamera } from "./app/camera";
import { useClickEffects, usePurchases } from "./app/effects";
import { useSoundtrack, useStageTransition, useViewport } from "./app/hooks";
import { useMilestones } from "./app/milestones";
import { Coins, Confetti, MovingDay, WhileAway } from "./app/overlays";
import { TABS, TabBody, Tabs, Taskbar, Window, type Tab } from "./app/shell";
import { Header } from "./components/Header";
import { PermitCard, StagePath } from "./components/Progress";
import { TooltipLayer } from "./components/Tooltip";
import { getConfig } from "./config";
import { createGameApi } from "./game/engine";
import { useGame, type Game } from "./game/useGame";
import { savePostcard } from "./scene/postcard";
import { propRects } from "./scene/props";
import { Scene } from "./scene/Scene";

export default function App() {
  // public/config.js picks the engine: the services, or the rules in the browser.
  const api = useMemo(() => createGameApi(getConfig()), []);
  const game = useGame(api);
  const { catalog, state } = game;
  const [tab, setTab] = useState<Tab | null>("roster");
  const [permit, setPermit] = useState(false);
  const cashRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const viewport = useViewport();
  const compact = viewport.w <= COMPACT_MAX;
  const purchases = usePurchases(game);
  const milestone = useMilestones(state, catalog);
  const transition = useStageTransition(state, catalog);
  useSoundtrack(state?.stage ?? null, state?.quiet_quitting ?? false, milestone);

  // Recomputed only when the stage, the props in the room, the window or the dock change,
  // not on every click flush, so the scene can skip renders.
  const dockOpen = tab !== null;
  const stage = state?.stage ?? null;
  const rectsKey = state ? JSON.stringify(propRects(state)) : "";
  const camera = useMemo(() => {
    if (stage === null) return null;
    if (compact) return compactCamera(viewport.w);
    return desktopCamera(viewport, stage, dockOpen, JSON.parse(rectsKey));
  }, [stage, rectsKey, compact, viewport, dockOpen]);

  const fx = useClickEffects(state, camera, viewRef, cashRef);
  const { onClick } = fx;
  const { writeCode: countClick } = game;
  const writeCode = useCallback(() => {
    countClick();
    onClick();
  }, [countClick, onClick]);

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

  if (!catalog || !state || !camera) return <Connecting game={game} />;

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
    <div className={gameCls} style={{ "--px": `${camera.ui}px` } as CSSProperties}>
      <div
        className="stage-view"
        ref={viewRef}
        style={compact ? { height: camera.height } : undefined}
      >
        <Scene
          state={state}
          catalog={catalog}
          stageName={stageName}
          scale={camera.scale}
          offset={camera.offset}
          pan={camera.pan}
          onWriteCode={writeCode}
          bursts={fx.bursts}
          typing={fx.typing}
          lastBought={purchases.lastBought}
          commit={fx.commit}
          cheer={milestone?.id ?? 0}
        />
        <div className="vignette" aria-hidden="true" />
      </div>

      <Header
        state={state}
        live={game.live}
        locPulse={fx.clicks}
        cashPulse={fx.cashPulse}
        cashRef={cashRef}
      />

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
      {milestone?.visible && <Confetti key={`c${milestone.id}`} seed={milestone.id} />}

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
            catalogOffline={game.catalogOffline}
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
          {game.catalogOffline && (activeTab === "roster" || activeTab === "upgrades") && (
            <p className="offline-note" role="status">
              Catalog offline. Hiring, upgrades and building are paused; writing code still works.
            </p>
          )}
          <TabBody
            tab={activeTab}
            catalog={catalog}
            state={state}
            game={game}
            onHire={purchases.hire}
            onBuy={purchases.buyUpgrade}
            onPostcard={() => void savePostcard(state, catalog, stageName)}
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

      <Coins coins={fx.coins} />
      {transition && <MovingDay stage={transition} scale={camera.scale} />}
      {game.away && <WhileAway away={game.away} onClose={game.dismissAway} />}

      {game.connection !== "ok" ? (
        <p className="toast toast--sticky" role="alert">
          {game.connection === "offline"
            ? "Lost the servers. Still trying every 30 s."
            : "Lost the servers. Reconnecting…"}
        </p>
      ) : (
        game.notice && (
          <p className="toast" role="status">
            {game.notice}
          </p>
        )
      )}

      <TooltipLayer />
    </div>
  );
}

/** Before the first game state: booting, or the servers are still waking up (spec §8). */
function Connecting({ game }: { game: Game }) {
  const { connection } = game;
  return (
    <main className="loading">
      <h1>DEVOLUTION</h1>
      {connection === "connecting" && <p>Booting the CRT…</p>}
      {connection === "waking" && <p role="status">Servers are waking up (≈30–60 s)…</p>}
      {connection === "offline" && (
        <>
          <p role="alert">The servers look offline. Still trying every 30 s.</p>
          <button type="button" className="btn" onClick={game.retry}>
            Try again now
          </button>
        </>
      )}
      {game.notice && <p className="muted">{game.notice}</p>}
    </main>
  );
}
