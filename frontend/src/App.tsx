import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { audio } from "./audio";
import { compactCamera, COMPACT_MAX, desktopCamera } from "./app/camera";
import { useClickEffects, usePurchases } from "./app/effects";
import { useSoundtrack, useStageTransition, useViewport } from "./app/hooks";
import { useMilestones } from "./app/milestones";
import { BootScreen } from "./app/Loading";
import { Coins, Confetti, MovingDay, WhileAway } from "./app/overlays";
import { dropInOverride, useProfessor } from "./app/professor";
import { useShipments } from "./app/shipments";
import { TABS, TabBody, Tabs, Taskbar, Window, tabsFor, type Tab } from "./app/shell";
import { CodeReview } from "./components/CodeReview";
import { Header } from "./components/Header";
import { Pitch } from "./components/Pitch";
import { PermitCard, StagePath } from "./components/Progress";
import { RowArrows } from "./components/RowArrows";
import { TooltipLayer } from "./components/Tooltip";
import { getConfig } from "./config";
import { createGameApi } from "./game/engine";
import { PIZZA_MS, PIZZA_MULT, RUSH_PAY, type JobView, type OfferView } from "./game/studio";
import { useGame, type Game } from "./game/useGame";
import { savePostcard } from "./scene/postcard";
import { propRects } from "./scene/props";
import { Scene } from "./scene/Scene";

export default function App() {
  // public/config.js picks the engine: the services, or the rules in the browser.
  const api = useMemo(() => createGameApi(getConfig()), []);
  const game = useGame(api);
  const { catalog, state } = game;
  const [tab, setTab] = useState<Tab | null>("jobs");
  const [pitch, setPitch] = useState<OfferView | null>(null);
  const jobRef = useRef<HTMLButtonElement>(null);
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
  const ship = useShipments(state, jobRef, cashRef);
  // A sound and a word when an event shows up, so it isn't missed.
  const event = state?.studio?.event ?? null;
  const eventId = event?.id;
  const eventKind = event?.kind;
  const { show } = ship;
  useEffect(() => {
    if (!eventId) return;
    if (eventKind === "rush") audio.play("ring");
    else if (eventKind === "pizza") audio.play("buy");
    else {
      audio.play("bounce");
      show(
        eventKind === "coffee"
          ? { tone: "bad", title: "Coffee machine broke", text: "Half speed until you fix it." }
          : { tone: "bad", title: "Prod is down!", text: "Squash the bugs before they spread." },
      );
    }
  }, [eventId, eventKind, show]);
  const { claimEvent: apiClaim } = game;
  const claimEvent = useCallback(
    (id: string, part?: number) => {
      const before = event;
      void apiClaim(id, part).then((ok) => {
        if (!ok || !before) return;
        if (before.kind === "coffee") {
          if ((before.taps ?? 1) <= 1) {
            audio.play("recover");
            show({ tone: "good", title: "Coffee's back", text: "Full speed again." });
          } else audio.play("click", { mech: true });
          return;
        }
        if (before.kind === "outage") {
          audio.play("coin", { volume: 0.8 });
          if ((before.crawling?.length ?? 1) <= 1)
            show({ tone: "great", title: "Prod is back up", text: "Every bug squashed. ★+1" });
          return;
        }
        audio.play("milestone");
        show(
          before.kind === "pizza"
            ? {
                tone: "great",
                title: "Pizza Friday!",
                text: `Everyone writes ${PIZZA_MULT}× code for ${PIZZA_MS / 1000} s.`,
              }
            : {
                tone: "info",
                title: "Rush job!",
                text: `${RUSH_PAY}× pay on the board, 30 s to take it.`,
              },
        );
        if (before.kind === "rush") setTab("jobs");
      });
    },
    [apiClaim, event, show],
  );
  const [review, setReview] = useState<JobView | null>(null);
  // He waits until moving day and any minigame are over.
  const [dropEvery] = useState(() => dropInOverride(window.location.search));
  const professor = useProfessor(state, Boolean(transition || pitch || review || game.away), {
    everyMs: dropEvery,
  });
  // While he talks (not while he walks out), Space moves him on to his next line.
  const nextLine = professor && !professor.leaving ? professor.next : undefined;
  const { onClick } = fx;
  const { writeCode: countClick } = game;
  // Contracts mode: clicking with no job on banks code but earns nothing. Say so, once.
  const idleClicks = useRef(0);
  const noJob = Boolean(state?.studio && !state.studio.job);
  const writeCode = useCallback(() => {
    countClick();
    onClick();
    if (noJob && ++idleClicks.current === 15)
      show({
        tone: "info",
        title: "No job on",
        text: "This code is banked for upgrades. Only shipped jobs pay: take one in Jobs.",
      });
  }, [countClick, onClick, noJob, show]);

  const selectTab = useCallback((t: Tab | null) => {
    audio.play("tick");
    setTab(t);
  }, []);

  // Space writes code unless a control has focus or a dialog is open.
  const awayOpen = game.away !== null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.repeat || pitch || review || awayOpen) return;
      const t = e.target as HTMLElement;
      if (t.closest("button, input, textarea, select, summary")) return;
      e.preventDefault();
      if (nextLine) nextLine();
      else writeCode();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [writeCode, pitch, review, awayOpen, nextLine]);

  if (!catalog || !state || !camera) return <Connecting game={game} />;

  const stageName = catalog.stages.find((s) => s.number === state.stage)?.name ?? "";
  const tabs = tabsFor(state);
  // Jobs only exists in contracts mode; anywhere else it falls back to the roster.
  const known = (t: Tab | null) => (t && tabs.some((x) => x.id === t) ? t : t && "roster");
  const activeTab = compact ? (known(tab) ?? tabs[0].id) : known(tab);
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
    <div
      className={gameCls}
      style={{ "--px": `${camera.ui}px` } as CSSProperties}
      data-tour={professor?.focus ?? undefined}
    >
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
          onClaimEvent={state.studio ? claimEvent : undefined}
          professor={professor}
        />
        <div className="vignette" aria-hidden="true" />
      </div>

      <Header
        state={state}
        live={game.live}
        locPulse={fx.clicks}
        cashPulse={fx.cashPulse + ship.pulse}
        cashRef={cashRef}
        jobRef={jobRef}
        onJobs={() => selectTab("jobs")}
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
          {compact && <Tabs tab={activeTab} onTab={selectTab} tabs={tabs} />}
          {!compact && (
            <RowArrows
              watch={`${activeTab}:${JSON.stringify(state.studio?.jobs.length)}:${state.staff.length}:${state.upgrades.length}:${state.stage}`}
            />
          )}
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
            onReview={(id) => {
              const job = state.studio?.jobs.find((j) => j.id === id);
              if (job) setReview(job);
            }}
            onPitch={(id) => {
              const offer = state.studio?.board.find((o) => o.id === id);
              if (offer) setPitch(offer);
            }}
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
          tabs={tabs}
        >
          {writeKey}
        </Taskbar>
      )}

      <Coins coins={[...fx.coins, ...ship.coins]} />

      {ship.flash && (
        <div key={ship.flash.id} className={`ship ship--${ship.flash.tone}`} role="status">
          <span className="ship__title">{ship.flash.title}</span>
          <span>{ship.flash.text}</span>
        </div>
      )}

      {review && (
        <CodeReview
          title={review.title}
          onClose={() => setReview(null)}
          onDone={(spotted, missed) => {
            const job = review;
            setReview(null);
            void game.reviewJob(job.id, spotted, missed).then((ok) => {
              if (!ok) return;
              show({
                tone: spotted >= 2 ? "great" : spotted > 0 ? "good" : "bad",
                title: "Review merged",
                text:
                  spotted > 0
                    ? `${spotted} of 3 bugs caught on ${job.title}.`
                    : `Nothing caught. ${job.client} will notice.`,
              });
            });
          }}
        />
      )}

      {pitch && (
        <Pitch
          offer={pitch}
          onClose={() => setPitch(null)}
          onDeal={(m) => {
            setPitch(null);
            void game.acceptContract(pitch.id, m);
          }}
          onWalk={() => {
            setPitch(null);
            void game.walkAway(pitch.id);
          }}
        />
      )}
      {transition && (
        <MovingDay
          key={transition.number}
          stage={transition}
          stages={catalog.stages}
          scale={camera.scale}
        />
      )}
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
  const status =
    connection === "waking" ? (
      <span role="status">Servers are waking up (≈30–60 s)…</span>
    ) : connection === "offline" ? (
      <span role="alert">The servers look offline. Still trying every 30 s.</span>
    ) : (
      <span>Booting the CRT…</span>
    );
  return (
    <BootScreen status={status}>
      {connection === "offline" && (
        <button type="button" className="btn" onClick={game.retry}>
          Try again now
        </button>
      )}
      {game.notice && <p className="boot__notice">{game.notice}</p>}
    </BootScreen>
  );
}
