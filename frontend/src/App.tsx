import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { audio } from "./audio";
import { compactCamera, COMPACT_MAX, desktopCamera } from "./app/camera";
import { useClickEffects, usePurchases } from "./app/effects";
import { useSoundtrack, useStageTransition, useViewport } from "./app/hooks";
import { useMilestones } from "./app/milestones";
import { BootScreen } from "./app/Loading";
import { Coins, Confetti, Dialog, MovingDay } from "./app/overlays";
import { spaceAction } from "./app/keys";
import { dropInOverride, useProfessor } from "./app/professor";
import { TABS, Tabs, Taskbar, Window, type Tab } from "./app/shell";
import { AppWizard } from "./components/AppWizard";
import { BugQuiz } from "./components/BugQuiz";
import { Contracts } from "./components/Contracts";
import { Header } from "./components/Header";
import { Market } from "./components/Market";
import { Portfolio } from "./components/Portfolio";
import { Projects } from "./components/Projects";
import { nextStep } from "./app/steps";
import { freshParts, lockedTabs } from "./app/unlocks";
import { Levels } from "./components/Levels";
import { useFlashes } from "./app/flashes";
import { NewsLog, Settings, Stats } from "./components/Stats";
import { Team } from "./components/Team";
import { TooltipLayer } from "./components/Tooltip";
import { UpgradesTab } from "./components/UpgradesTab";
import { getConfig } from "./config";
import { createGameApi } from "./game/engine";
import type { AppSpec, UpgradeCategory } from "./game/model";
import { dateLabel, nextOffice, officeBlock } from "./game/rules";
import { formatMoney } from "./format";
import { sceneCatalog, sceneKey, sceneState } from "./game/sceneState";
import * as T from "./game/tycoon";
import { useTycoon } from "./game/useTycoon";
import { savePostcard } from "./scene/postcard";
import { propRects } from "./scene/props";
import { Scene } from "./scene/Scene";
import { Telemetry, setTelemetry, track } from "./telemetry/client";

type CompactTab = Tab | "projects";

export default function App() {
  // public/config.js picks the engine: the services, or the browser only.
  const api = useMemo(() => createGameApi(getConfig()), []);
  const game = useTycoon(api);
  const { content, save, derived, act } = game;
  const [tab, setTab] = useState<CompactTab | null>("jobs");
  const [upgradeTab, setUpgradeTab] = useState<UpgradeCategory>("rnd");
  const [wizardSpec, setWizardSpec] = useState<{ spec: AppSpec; n: number } | null>(null);
  const [quiz, setQuiz] = useState<string | null>(null);
  const [levelsOpen, setLevelsOpen] = useState(false);
  const [confirmMove, setConfirmMove] = useState(false);
  const quizCount = useRef(0);
  const cashRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const viewport = useViewport();
  const compact = viewport.w <= COMPACT_MAX;
  const purchases = usePurchases();

  // The room only re-renders when something visible in it changes.
  const key = save ? sceneKey(save) : "";
  const catalog = useMemo(() => (content ? sceneCatalog(content) : null), [content]);
  const state = useMemo(
    () => (content && save ? sceneState(content, save) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content, key],
  );
  const milestone = useMilestones(state, catalog);
  const transition = useStageTransition(state, catalog);
  useSoundtrack(state?.stage ?? null, state?.quiet_quitting ?? false, milestone);

  const stage = state?.stage ?? null;
  const rectsKey = state ? JSON.stringify(propRects(state)) : "";
  const sideOpen = tab !== null && tab !== "projects";
  const camera = useMemo(() => {
    if (stage === null) return null;
    if (compact) return compactCamera(viewport.w);
    return desktopCamera(viewport, stage, sideOpen, JSON.parse(rectsKey));
  }, [stage, rectsKey, compact, viewport, sideOpen]);

  const fx = useClickEffects(state, camera, cashRef);
  const flash = useFlashes(content, save);
  const [dropEvery] = useState(() => dropInOverride(window.location.search));
  const professor = useProfessor(state, Boolean(transition || quiz), { everyMs: dropEvery });
  const talking = Boolean(professor?.talking);

  const { onClick } = fx;
  const writeCode = useCallback(() => {
    if (act((c, s) => T.writeCode(c, s, 1))) onClick();
  }, [act, onClick]);

  const selectTab = useCallback((t: CompactTab | null) => {
    audio.play("tick");
    setTab(t);
  }, []);

  // Space writes code and P pauses, wherever focus is, except while typing or in a
  // dialog. Caught in the capture phase so Space never also "clicks" the last button
  // you used (Chrome clicks a focused button on Space's keyup). During the bug quiz and
  // while Borja talks, Space does nothing at all (see spaceAction).
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return Boolean(t?.closest?.("input, textarea, select, [contenteditable], dialog"));
    };
    const space = (e: KeyboardEvent) =>
      spaceAction({ typing: typing(e), quiz: Boolean(quiz), cutscene: talking });
    const onDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        const what = space(e);
        if (what === "pass") return;
        e.preventDefault();
        if (what === "write" && !e.repeat) writeCode();
      } else if (quiz || typing(e)) {
        return;
      } else if (e.code === "KeyP" && !e.repeat && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        act((c, s) => T.setPaused(c, s, !s.paused));
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space" && space(e) !== "pass") e.preventDefault();
    };
    window.addEventListener("keydown", onDown, true);
    window.addEventListener("keyup", onUp, true);
    return () => {
      window.removeEventListener("keydown", onDown, true);
      window.removeEventListener("keyup", onUp, true);
    };
  }, [writeCode, quiz, talking, act]);

  // A sound for every headline.
  const headline = save?.news[0];
  const headlineKey = headline ? `${headline.day}:${headline.text}` : "";
  const firstHeadline = useRef(headlineKey);
  useEffect(() => {
    if (!headline || headlineKey === firstHeadline.current) return;
    firstHeadline.current = headlineKey;
    audio.play(
      headline.tone === "bad" ? "bounce" : headline.tone === "great" ? "milestone" : "tick",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headlineKey]);

  // Playtest telemetry (http engine only): sessions, windows, tutorial steps, errors and
  // failed saves. The server works out the rest from the saves.
  const saveId = save?.id ?? null;
  useEffect(() => {
    if (api.kind !== "http" || !saveId) return;
    const t = new Telemetry({ url: getConfig().progressionUrl });
    setTelemetry(t);
    t.start(saveId);
    return () => setTelemetry(null);
  }, [api, saveId]);
  useEffect(() => {
    if (tab) track("window_opened", { window: tab });
  }, [tab]);
  useEffect(() => {
    if (tab === "upgrades") track("window_opened", { window: `upgrades:${upgradeTab}` });
  }, [tab, upgradeTab]);
  useEffect(() => {
    if (wizardSpec) track("window_opened", { window: "app_wizard" });
  }, [wizardSpec]);
  useEffect(() => {
    if (quiz) track("window_opened", { window: "bug_quiz" });
  }, [quiz]);
  useEffect(() => {
    if (levelsOpen) track("window_opened", { window: "levels" });
  }, [levelsOpen]);
  useEffect(() => {
    if (confirmMove) track("window_opened", { window: "move_office" });
  }, [confirmMove]);
  const tourStep =
    content && save && derived ? (nextStep(content, save, derived)?.focus ?? "done") : null;
  useEffect(() => {
    if (tourStep) track("tutorial_step", { step: tourStep });
  }, [tourStep]);
  useEffect(() => {
    if (game.saveOffline) track("save_problem", { reason: "offline" });
  }, [game.saveOffline]);

  if (game.status !== "ready" || !content || !save || !derived || !state || !catalog || !camera)
    return <Connecting status={game.status} onRetry={game.retry} />;

  const office = content.offices.find((o) => o.number === save.office);
  const step = nextStep(content, save, derived);
  const stageName = office?.name ?? "";
  const next = nextOffice(content, save);
  const move = next
    ? {
        cost: next.cost,
        block:
          officeBlock(content, save) ??
          (save.cash < next.cost ? `${next.name} costs ${formatMoney(next.cost)}.` : null),
      }
    : null;
  const quizProject = quiz ? save.projects.find((p) => p.id === quiz) : undefined;
  const badges: Partial<Record<Tab, number>> = { jobs: save.offers.length };
  const locked = lockedTabs(content, save);
  const fresh = freshParts(content, save).tabs;

  const openUpgrades = (t: UpgradeCategory) => {
    setUpgradeTab(t);
    selectTab("upgrades");
  };
  const ship = (id: string, el: HTMLElement | null) => {
    const kind = save.projects.find((p) => p.id === id)?.kind;
    const before = save.cash;
    if (!act((c, s) => T.ship(c, s, id))) return;
    audio.play(kind === "app" ? "milestone" : "coin");
    if (kind === "contract" || save.cash !== before) fx.coin(el?.getBoundingClientRect());
  };

  const projects = (
    <Projects
      content={content}
      save={save}
      derived={derived}
      onPriority={(id, level) => act((c, s) => T.setPriority(c, s, id, level))}
      onBank={(id) => act((c, s) => T.pourBank(c, s, id))}
      onFight={(id) => {
        quizCount.current++;
        setQuiz(id);
      }}
      onShip={ship}
      onCancel={(id) => act((c, s) => T.cancelProject(c, s, id))}
      onOpen={(t) => selectTab(t)}
      step={step}
    />
  );

  const body = (t: CompactTab) => {
    switch (t) {
      case "projects":
        return projects;
      case "jobs":
        return (
          <Contracts
            content={content}
            save={save}
            derived={derived}
            onAccept={(id) => {
              if (!act((c, s) => T.acceptOffer(c, s, id))) return;
              audio.play("buy");
              // On a phone the project is on another tab: go there.
              if (compact) setTab("projects");
            }}
          />
        );
      case "apps":
        return (
          <AppWizard
            key={wizardSpec?.n ?? 0}
            content={content}
            save={save}
            derived={derived}
            initial={wizardSpec?.spec}
            onStart={(spec, name) => {
              const ok = act((c, s) => T.startApp(c, s, spec, name));
              if (ok) {
                audio.play("buy");
                setWizardSpec(null);
                if (compact) setTab("projects");
              }
              return ok;
            }}
            onOpenRnd={() => openUpgrades("rnd")}
          />
        );
      case "portfolio":
        return (
          <Portfolio
            content={content}
            save={save}
            onSequel={(spec) => {
              setWizardSpec({ spec, n: Date.now() });
              selectTab("apps");
            }}
          />
        );
      case "roster":
        return (
          <Team
            content={content}
            save={save}
            derived={derived}
            onHire={(id) => {
              if (act((c, s) => T.hire(c, s, id))) {
                const art = content.roles.find((r) => r.id === id)?.art;
                if (art) purchases.bought("hire", art);
                else audio.play("hire");
              }
            }}
            onFire={(id) => act((c, s) => T.fire(c, s, id))}
          />
        );
      case "upgrades":
        return (
          <UpgradesTab
            key={upgradeTab}
            content={content}
            save={save}
            tab={upgradeTab}
            onBuy={(id) => {
              if (act((c, s) => T.buyUpgrade(c, s, id))) {
                const prop = content.upgrades.find((u) => u.id === id)?.prop;
                if (prop) purchases.bought("upgrade", prop);
                else audio.play("buy");
              }
            }}
            onUnlock={(kind, id) => act((c, s) => T.unlock(c, s, kind, id)) && audio.play("buy")}
            onResearch={(g) => act((c, s) => T.research(c, s, g)) && audio.play("buy")}
            onMove={() => act((c, s) => T.moveOffice(c, s))}
          />
        );
      case "market":
        return <Market content={content} save={save} />;
      case "news":
        return <NewsLog content={content} save={save} />;
      case "stats":
        return <Stats content={content} save={save} />;
      case "settings":
        return (
          <Settings
            engine={api.kind}
            onPostcard={() => void savePostcard(state, catalog, stageName)}
            onReset={() => {
              if (window.confirm("Start over? Your studio, staff and apps are gone for good."))
                game.reset();
            }}
          />
        );
    }
  };

  const compactTabs = [
    { id: "projects" as const, label: "Projects", file: "PROJECTS.EXE" },
    ...TABS.filter((t) => !locked[t.id]),
  ];
  // A window the studio level hasn't opened yet (a sequel link, an old click) shows nothing.
  const openTab = tab && tab !== "projects" && locked[tab] ? null : tab;
  const activeTab: CompactTab | null = compact ? (openTab ?? "projects") : openTab;
  const tabInfo = compactTabs.find((t) => t.id === activeTab);
  const writeKey = (
    <button type="button" className="key-write" onClick={writeCode}>
      <span className="key-write__cap">Write code</span>
      <span className="key-write__hint">Space</span>
    </button>
  );
  const gameCls = [
    "game",
    compact ? "game--compact" : "",
    save.strike ? "game--quiet" : "",
    transition ? "game--transition" : "",
    sideOpen ? "game--side" : "",
  ].join(" ");

  return (
    <div
      className={gameCls}
      style={{ "--px": `${camera.ui}px` } as CSSProperties}
      data-tour={step?.focus ?? professor?.focus ?? undefined}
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
          professor={professor}
        />
        <div className="vignette" aria-hidden="true" />
      </div>

      <Header
        content={content}
        save={save}
        derived={derived}
        locPulse={fx.clicks}
        cashPulse={fx.cashPulse}
        cashRef={cashRef}
        onPause={(p) => act((c, s) => T.setPaused(c, s, p))}
        onLevels={() => setLevelsOpen(true)}
      />

      {milestone?.visible && !flash && (
        <div
          key={milestone.id}
          className={`banner banner--milestone${save.strike ? " banner--low" : ""}`}
          role="status"
        >
          <span className="banner__title">{milestone.title}</span>
          <span>{milestone.text}</span>
        </div>
      )}
      {milestone?.visible && !flash && <Confetti key={`c${milestone.id}`} seed={milestone.id} />}

      {save.strike && (
        <p className="banner" role="alert">
          <span className="banner__title">On strike</span>
          <span>
            Payroll bounced: the team works at 25% until you're back above $0. Deliver or publish
            something, or let people go in Team.
          </span>
        </p>
      )}
      {save.paused && !compact && (
        <p className="banner banner--paused" role="status">
          <span className="banner__title">Paused</span>
          <span>Press P or click the date to carry on.</span>
        </p>
      )}

      {compact && writeKey}

      {!compact && (
        <Window
          title={`PROJECTS.EXE · ${save.projects.length}/${derived.slots}`}
          className="win--projects"
        >
          {projects}
        </Window>
      )}

      {activeTab && (!compact ? activeTab !== "projects" : true) && (
        <Window
          title={tabInfo?.file ?? ""}
          className={compact ? "win--dock" : "win--side"}
          onClose={compact ? undefined : () => setTab(null)}
        >
          {compact && (
            <Tabs tab={activeTab as Tab} onTab={selectTab} tabs={compactTabs as typeof TABS} />
          )}
          <div className="win__scroll">{body(activeTab)}</div>
        </Window>
      )}

      {!compact && (
        <Taskbar
          tab={tab === "projects" ? null : tab}
          onTab={selectTab}
          move={move}
          onMove={() => setConfirmMove(true)}
          stage={save.office}
          stageName={stageName}
          badges={badges}
          locked={locked}
          fresh={fresh}
        >
          {writeKey}
        </Taskbar>
      )}

      {!compact && headline && (
        <button
          type="button"
          key={headlineKey}
          className={`ticker ticker--${headline.tone}`}
          onClick={() => selectTab("news")}
        >
          <span className="ticker__date">{dateLabel(content, headline.day)}</span>
          {headline.text}
        </button>
      )}

      <Coins coins={fx.coins} />

      {flash && (
        <div key={flash.id} className={`flash flash--${flash.tone}`} role="status">
          <span className="flash__title">{flash.title}</span>
          {flash.lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      )}

      {quizProject && (
        <BugQuiz
          content={content}
          save={save}
          projectName={quizProject.name}
          attempt={quizCount.current + save.stats.bugs_by_hand * 7}
          onAnswer={(right) => {
            const id = quizProject.id;
            setQuiz(null);
            if (act((c, s) => T.answerBug(c, s, id, right))) audio.play(right ? "coin" : "bounce");
          }}
        />
      )}

      {levelsOpen && <Levels content={content} save={save} onClose={() => setLevelsOpen(false)} />}
      {confirmMove && next && (
        <Dialog
          title={`Move to ${next.name}?`}
          kicker="Moving day"
          onClose={() => setConfirmMove(false)}
        >
          <p className="away__note">
            It costs {formatMoney(next.cost)}. A bigger office fits more staff and projects.
          </p>
          <div className="dialog__actions">
            <button type="button" className="btn" onClick={() => setConfirmMove(false)} autoFocus>
              Not yet
            </button>
            <button
              type="button"
              className="btn btn--go"
              onClick={() => {
                setConfirmMove(false);
                act((c, s) => T.moveOffice(c, s));
              }}
            >
              Move for {formatMoney(next.cost)}
            </button>
          </div>
        </Dialog>
      )}

      {transition && (
        <MovingDay
          key={transition.number}
          stage={transition}
          stages={catalog.stages}
          scale={camera.scale}
        />
      )}

      {(game.contentOffline || game.saveOffline) && (
        <p className="toast toast--sticky" role="status">
          {game.saveOffline
            ? "Can't reach the server: saving in this browser for now."
            : "Catalog offline: using saved definitions."}
        </p>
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

/** Before the game is ready: booting, or the servers are still waking up. */
function Connecting({ status, onRetry }: { status: string; onRetry(): void }) {
  return (
    <BootScreen
      status={
        status === "error" ? (
          <span role="alert">Couldn't load the game. The servers may be waking up (≈30-60 s).</span>
        ) : (
          <span>Booting the CRT…</span>
        )
      }
    >
      {status === "error" && (
        <button type="button" className="btn" onClick={onRetry}>
          Try again
        </button>
      )}
    </BootScreen>
  );
}
