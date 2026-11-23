import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { audio, useMuted } from "./audio";
import { Header } from "./components/Header";
import { Icon } from "./components/Icon";
import { TooltipLayer } from "./components/Tooltip";
import { PermitCard, StagePath } from "./components/Progress";
import { Roster } from "./components/Roster";
import { Settings, Stats } from "./components/Stats";
import { Upgrades } from "./components/Upgrades";
import { LocalGameApi } from "./game/api";
import { useGame } from "./game/useGame";
import type { Catalog, GameState } from "./game/types";
import { useBursts } from "./scene/fx";
import { LAYOUT, SAFE_W, SCENE_H, SCENE_W, SCENIC, contentBox } from "./scene/layout";
import { hash } from "./scene/life";
import { COMMITS, pick } from "./scene/lines";
import { savePostcard } from "./scene/postcard";
import { propRects, purchaseRect, type Purchase } from "./scene/props";
import { Scene } from "./scene/Scene";

type Tab = "roster" | "upgrades" | "stats" | "settings";

const TABS: { id: Tab; label: string; file: string }[] = [
  { id: "roster", label: "Roster", file: "ROSTER.EXE" },
  { id: "upgrades", label: "Upgrades", file: "UPGRADES.EXE" },
  { id: "stats", label: "Stats", file: "STATS.TXT" },
  { id: "settings", label: "Settings", file: "CONTROL.PNL" },
];

const COMPACT_MAX = 900;
// Desktop chrome sizes in UI pixels (--px); the camera keeps the stage's content clear of them.
const HUD_UI = 30;
const TASKBAR_UI = 30;
const DOCK_UI = 92;

interface Coin {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

export default function App() {
  // Until the progression service has game endpoints (#9, #10), the rules run locally.
  const api = useMemo(() => new LocalGameApi(), []);
  const game = useGame(api);
  const [tab, setTab] = useState<Tab | null>("roster");
  const { catalog, state, display } = game;
  const { bursts, spawn } = useBursts();
  const [clicks, setClicks] = useState(0);
  const [cashPulse, setCashPulse] = useState(0);
  const [coins, setCoins] = useState<Coin[]>([]);
  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<number | undefined>(undefined);
  const coinId = useRef(0);
  const cashRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const viewport = useViewport();
  const compact = viewport.w <= COMPACT_MAX;
  const [lastBought, setLastBought] = useState<Purchase | null>(null);
  const [punch, setPunch] = useState(false);
  const punchTimer = useRef<number | undefined>(undefined);
  const [commit, setCommit] = useState<{ id: number; text: string } | null>(null);
  const clickCount = useRef(0);
  const camera = !state
    ? null
    : compact
      ? compactCamera(viewport.w)
      : desktopCamera(
          viewport,
          state.stage,
          tab !== null,
          propRects(state),
          punch ? purchaseRect(lastBought, state) : null,
        );
  const milestone = useMilestones(state, catalog);
  const selectTab = useCallback((t: Tab | null) => {
    audio.play("tick");
    setTab(t);
  }, []);

  // Everything bought points the cat and, for a moment, the camera at the new thing.
  const bought = useCallback((kind: Purchase["kind"], id: string) => {
    setLastBought((p) => ({ kind, id, n: (p?.n ?? 0) + 1 }));
    setPunch(true);
    window.clearTimeout(punchTimer.current);
    punchTimer.current = window.setTimeout(() => setPunch(false), 900);
  }, []);
  const hire = useCallback(
    (id: string) => {
      game.hire(id);
      bought("hire", id);
      audio.play("hire");
    },
    [game, bought],
  );
  const buyUpgrade = useCallback(
    (id: string) => {
      game.buyUpgrade(id);
      bought("upgrade", id);
      audio.play("buy");
    },
    [game, bought],
  );

  const writeCode = useCallback(() => {
    game.writeCode();
    if (!state || !camera) return;
    audio.play("click", { mech: state.upgrades.includes("mech-keyboard") });
    spawn(state.stage, state.loc_per_click);
    setClicks((n) => n + 1);
    // Every dozen clicks, a commit message floats up from the CRT.
    clickCount.current += 1;
    if (clickCount.current % 12 === 0) {
      const id = clickCount.current;
      setCommit({ id, text: pick(COMMITS, id) });
      window.setTimeout(() => setCommit((c) => (c?.id === id ? null : c)), 2200);
    }
    setTyping(true);
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => setTyping(false), 1200);
    // A coin flies from the CRT to the cash counter: clicks bill cash (spec §4.5).
    const view = viewRef.current?.getBoundingClientRect();
    const target = cashRef.current?.getBoundingClientRect();
    if (view && target) {
      const f = (LAYOUT[state.stage] ?? LAYOUT[1]).founder;
      const x = view.left + camera.offset.x + (f.x + 46) * camera.scale;
      const y = view.top + camera.offset.y + (f.y + 12) * camera.scale;
      const id = coinId.current++;
      const coin = {
        id,
        x,
        y,
        dx: target.left + target.width / 2 - x,
        dy: target.top + target.height / 2 - y,
      };
      setCoins((all) => [...all.slice(-8), coin]);
      window.setTimeout(() => {
        setCoins((all) => all.filter((c) => c.id !== id));
        setCashPulse((n) => n + 1);
        audio.play("coin", { volume: 0.5 });
      }, 650);
    }
  }, [game, state, spawn, camera]);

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

  const transition = useStageTransition(state, catalog);
  useSoundtrack(state?.stage ?? null, state?.quiet_quitting ?? false, milestone);

  if (!catalog || !state || !camera)
    return (
      <main className="loading">
        <h1>DEVOLUTION</h1>
        <p>{game.notice ?? "Booting the CRT…"}</p>
      </main>
    );

  const stageName = catalog.stages.find((s) => s.number === state.stage)?.name ?? "";
  const activeTab = compact ? (tab ?? "roster") : tab;
  const panel = activeTab && (
    <TabBody
      tab={activeTab}
      catalog={catalog}
      state={state}
      game={game}
      onHire={hire}
      onBuy={buyUpgrade}
      onPostcard={() => void savePostcard(state, catalog, stageName)}
      onReset={() => {
        api.reset();
        window.location.reload();
      }}
      engine={api.kind}
    />
  );
  const writeKey = (
    <button type="button" className="key-write" onClick={writeCode}>
      <span className="key-write__cap">Write code</span>
      <span className="key-write__hint">Space</span>
    </button>
  );

  return (
    <div
      className={`game${compact ? " game--compact" : ""}${state.quiet_quitting ? " game--quiet" : ""}${transition ? " game--transition" : ""}`}
      style={{ "--px": `${camera.ui}px` } as CSSProperties}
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
          bursts={bursts}
          typing={typing}
          lastBought={lastBought}
          commit={commit}
          cheer={milestone?.id ?? 0}
        />
        <div className="vignette" aria-hidden="true" />
      </div>

      <Header
        state={state}
        display={display}
        locPulse={clicks}
        cashPulse={cashPulse}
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

      <Window title="PERMIT.TXT" className="win--permit">
        <PermitCard
          catalog={catalog}
          state={state}
          cash={display.cash}
          busy={game.busy}
          onExpand={game.expand}
        />
        <StagePath catalog={catalog} stage={state.stage} />
      </Window>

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
          {panel}
        </Window>
      )}

      {!compact && (
        <Taskbar tab={tab} onTab={selectTab} stage={state.stage} stageName={stageName}>
          {writeKey}
        </Taskbar>
      )}

      {coins.map((c) => (
        <span
          key={c.id}
          className="coin"
          style={{ left: c.x, top: c.y, "--dx": `${c.dx}px`, "--dy": `${c.dy}px` } as CSSProperties}
          aria-hidden="true"
        >
          <span className="coin__y">
            <span className="coin__img" />
          </span>
        </span>
      ))}

      {transition && <MovingDay stage={transition} scale={camera.scale} />}

      {game.notice && (
        <p className="toast" role="status">
          {game.notice}
        </p>
      )}

      <TooltipLayer />
    </div>
  );
}

function TabBody(props: {
  tab: Tab;
  catalog: Catalog;
  state: GameState;
  game: ReturnType<typeof useGame>;
  engine: "local" | "http";
  onHire(id: string): void;
  onBuy(id: string): void;
  onPostcard(): void;
  onReset?: () => void;
}) {
  const { tab, catalog, state, game } = props;
  if (tab === "roster")
    return (
      <Roster
        catalog={catalog}
        state={state}
        cash={game.display.cash}
        busy={game.busy}
        onHire={props.onHire}
        onLayOff={game.layOff}
      />
    );
  if (tab === "upgrades")
    return (
      <Upgrades
        catalog={catalog}
        state={state}
        loc={game.display.loc}
        busy={game.busy}
        onBuy={props.onBuy}
      />
    );
  if (tab === "stats") return <Stats state={state} />;
  return <Settings engine={props.engine} onReset={props.onReset} onPostcard={props.onPostcard} />;
}

function Window(props: {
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

function Tabs({ tab, onTab }: { tab: Tab; onTab(t: Tab): void }) {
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

const TAB_ICONS: Record<Tab, string> = {
  roster: "roster",
  upgrades: "upgrades",
  stats: "stats",
  settings: "settings",
};

function Taskbar(props: {
  tab: Tab | null;
  onTab(t: Tab | null): void;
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
            className={`taskbar__item${props.tab === t.id ? " taskbar__item--on" : ""}`}
            aria-pressed={props.tab === t.id}
            onClick={() => props.onTab(props.tab === t.id ? null : t.id)}
          >
            <Icon name={TAB_ICONS[t.id]} />
            {t.label}
          </button>
        ))}
      </span>
      <span className="taskbar__key">{props.children}</span>
      <span className="taskbar__tray">
        <Icon name={`stage-${props.stage}`} />
        <span className="taskbar__where">{props.stageName}</span>
        <time className="taskbar__clock">{clock}</time>
        <MuteButton />
      </span>
    </nav>
  );
}

function useClock() {
  const fmt = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const [t, setT] = useState(fmt);
  useEffect(() => {
    const id = window.setInterval(() => setT(fmt()), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return t;
}

function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = () => setVp(read());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return vp;
}

interface Camera {
  scale: number;
  ui: number;
  offset: { x: number; y: number };
  /** A slow pan for rooms bigger than the view (screen px; see Scene). */
  pan?: { x: number; y: number };
  height?: number;
}

/**
 * Desktop camera. The room is shown close up: at most about 320×180 of it fills the window
 * (like the target mockup), at a whole-number scale, as long as the stage's content
 * (founder + stations) still fits between the top bar and the windows at the bottom.
 * The content is then centred in that free band.
 */
function desktopCamera(
  vp: { w: number; h: number },
  stage: number,
  dockOpen: boolean,
  props: ReturnType<typeof propRects>,
  focus: { x: number; y: number; w: number; h: number } | null,
): Camera {
  const ui = vp.w >= 1800 && vp.h >= 1000 ? 3 : 2;
  const top = HUD_UI * ui;
  const bottom = (TASKBAR_UI + (dockOpen ? DOCK_UI + 6 : 0)) * ui;
  const freeH = vp.h - top - bottom;
  const box = contentBox(stage, props);
  const close = Math.max(2, Math.floor(vp.h / 180));
  const fit = Math.floor(Math.min(vp.w / (box.x1 - box.x0), freeH / (box.y1 - box.y0)));
  let scale = Math.max(1, Math.min(close, fit));
  // The scene covers the window, except that it may end behind the taskbar; that lets
  // busy late stages zoom out one step instead of cropping their wall props.
  while (SCENE_W * scale < vp.w || SCENE_H * scale < vp.h - TASKBAR_UI * ui) scale += 1;

  // Punch-in: one step closer, centred on what was just bought.
  if (focus) {
    const s = scale + 1;
    const x = clamp(vp.w / 2 - (focus.x + focus.w / 2) * s, vp.w - SCENE_W * s, 0);
    const y = clamp(top + freeH / 2 - (focus.y + focus.h / 2) * s, vp.h - SCENE_H * s, 0);
    return { scale: s, ui, offset: { x: Math.round(x), y: Math.round(y) }, pan: { x: 0, y: 0 } };
  }

  const w = SCENE_W * scale;
  const h = SCENE_H * scale;
  const cx = ((box.x0 + box.x1) / 2) * scale;
  const cy = ((box.y0 + box.y1) / 2) * scale;
  let x = clamp(vp.w / 2 - cx, vp.w - w, 0);
  // If it doesn't all fit, keep the floor (founder and stations) and let wall props crop.
  const fitsY = (box.y1 - box.y0) * scale <= freeH;
  const wantY = fitsY ? top + freeH / 2 - cy : vp.h - bottom - box.y1 * scale;
  const y = clamp(wantY, vp.h - bottom - h, 0);

  // Rooms bigger than the view (and the Earth in orbit) get a slow pan to show the rest.
  const scenic = SCENIC[stage];
  const u = scenic
    ? {
        x0: Math.min(box.x0, scenic.x),
        y0: Math.min(box.y0, scenic.y),
        x1: Math.max(box.x1, scenic.x + scenic.w),
      }
    : box;
  const panY = Math.max(0, Math.min(-y, top - u.y0 * scale - y));
  let panX = 0;
  if ((u.x1 - u.x0) * scale > vp.w) {
    x = clamp(-u.x0 * scale, vp.w - w, 0);
    panX = Math.min(0, Math.max(vp.w - w - x, vp.w - u.x1 * scale - x));
  }
  const snap = (v: number) => Math.round(v / scale) * scale;
  return {
    scale,
    ui,
    offset: { x: Math.round(x), y: Math.round(y) },
    pan: { x: snap(panX), y: snap(panY) },
  };
}

function compactCamera(width: number): Camera {
  const scale = Math.max(1, Math.floor(width / SAFE_W));
  const w = SCENE_W * scale;
  return {
    scale,
    ui: 2,
    offset: { x: Math.round((width - w) / 2), y: 0 },
    height: SCENE_H * scale,
  };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** A title card when a new stage is built. */
function useStageTransition(state: GameState | null, catalog: Catalog | null) {
  const [seen, setSeen] = useState<number | null>(null);
  const stage = state?.stage ?? null;
  useEffect(() => {
    if (stage === null) return;
    const delay = seen === null ? 0 : stage > seen ? 3600 : -1;
    if (delay < 0) return;
    const id = window.setTimeout(() => setSeen(stage), delay);
    return () => window.clearTimeout(id);
  }, [stage, seen]);
  if (stage === null || seen === null || stage <= seen || !catalog) return null;
  return catalog.stages.find((s) => s.number === stage) ?? null;
}

interface Milestone {
  id: number;
  title: string;
  text: string;
  visible: boolean;
}

const POWERS = [100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1e11, 1e12, 1e13, 1e15];
const short = (n: number) =>
  n >= 1e12
    ? `${n / 1e12}T`
    : n >= 1e9
      ? `${n / 1e9}B`
      : n >= 1e6
        ? `${n / 1e6}M`
        : n >= 1e3
          ? `${n / 1e3}K`
          : `${n}`;

/**
 * Lifetime totals crossing a power of ten, and the first hire of every tier, get a
 * banner, confetti and a cheer from the office. Crossings are noticed while you play;
 * a reload never replays them.
 */
function useMilestones(state: GameState | null, catalog: Catalog | null): Milestone | null {
  const snap = state && {
    loc: state.total_loc_earned,
    cash: state.total_cash_earned,
    tiers: state.staff.filter((s) => s.quantity > 0).map((s) => s.tier_id),
  };
  const [prev, setPrev] = useState(snap);
  const [shown, setShown] = useState<Milestone | null>(null);
  const changed =
    snap &&
    (!prev ||
      prev.loc !== snap.loc ||
      prev.cash !== snap.cash ||
      prev.tiers.length !== snap.tiers.length);
  if (snap && changed) {
    setPrev(snap);
    if (prev) {
      const newTier = snap.tiers.find((t) => !prev.tiers.includes(t));
      const loc = [...POWERS].reverse().find((p) => prev.loc < p && snap.loc >= p);
      const cash = [...POWERS].reverse().find((p) => prev.cash < p && snap.cash >= p);
      const tierName = newTier && catalog?.tiers.find((t) => t.id === newTier)?.name;
      const m = tierName
        ? { title: "New hire", text: newTier === "mike" ? "Mike." : `Your first ${tierName}.` }
        : cash
          ? { title: "Milestone", text: `$${short(cash)} billed, all time.` }
          : loc
            ? { title: "Milestone", text: `${short(loc)} lines of code written.` }
            : null;
      if (m) setShown({ id: (shown?.id ?? 0) + 1, ...m, visible: true });
    }
  }
  const visibleId = shown?.visible ? shown.id : 0;
  useEffect(() => {
    if (!visibleId) return;
    const t = window.setTimeout(
      () => setShown((s) => (s && s.id === visibleId ? { ...s, visible: false } : s)),
      3400,
    );
    return () => window.clearTimeout(t);
  }, [visibleId]);
  return shown;
}

/** Code glyphs and coins raining from the milestone banner. */
function Confetti({ seed }: { seed: number }) {
  return (
    <div className="confetti" aria-hidden="true">
      {Array.from({ length: 28 }, (_, i) => {
        const r = (k: number) => hash(seed * 97 + i * 13 + k);
        return (
          <span
            key={i}
            className={`confetti__bit${r(1) > 0.6 ? " confetti__bit--coin" : ""}`}
            style={
              {
                left: `${Math.round(20 + r(2) * 60)}%`,
                "--fx": `${Math.round((r(3) - 0.5) * 240)}px`,
                "--fy": `${Math.round(260 + r(4) * 300)}px`,
                "--frame": Math.floor(r(5) * 8),
                animationDelay: `${Math.round(r(6) * 500)}ms`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/** Moving day: boxes, the founder carrying the cat across, then the new room. */
function MovingDay({ stage, scale }: { stage: Catalog["stages"][number]; scale: number }) {
  return (
    <div className="moving" role="status">
      <div className="moving__strip" style={{ "--s": scale } as CSSProperties}>
        <span className="moving__boxes" />
        <span className="moving__walk">
          <span className="moving__founder" />
        </span>
        <span className="moving__floor" />
      </div>
      <div className="transition">
        <span className="transition__icon">
          <Icon name={`stage-${stage.number}`} />
        </span>
        <p className="transition__kicker">Moving day · Stage {stage.number}</p>
        <p className="transition__name">{stage.name}</p>
        <p className="transition__desc">{stage.description}</p>
      </div>
    </div>
  );
}

/** Speaker toggle in the tray; the choice is remembered in this browser. */
function MuteButton() {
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

/**
 * Music follows the stage (with a fanfare when a new one is built), goes muffled while
 * payroll has bounced, and plays an arpeggio on milestones.
 */
function useSoundtrack(stage: number | null, quiet: boolean, milestone: Milestone | null) {
  const prev = useRef<{ stage: number | null; quiet: boolean | null }>({
    stage: null,
    quiet: null,
  });
  useEffect(() => {
    if (stage === null) return;
    audio.setStage(stage);
    if (prev.current.stage !== null && stage > prev.current.stage) audio.play("stage");
    prev.current.stage = stage;
  }, [stage]);
  useEffect(() => {
    if (stage === null) return;
    audio.setQuiet(quiet);
    if (prev.current.quiet !== null && quiet !== prev.current.quiet)
      audio.play(quiet ? "bounce" : "recover");
    prev.current.quiet = quiet;
  }, [quiet, stage]);
  const shownId = milestone?.visible ? milestone.id : 0;
  useEffect(() => {
    if (shownId) audio.play("milestone");
  }, [shownId]);
}
