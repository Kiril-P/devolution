import { useCallback, useRef, useState, type RefObject } from "react";
import { audio } from "../audio";
import type { GameState } from "../game/types";
import type { Game } from "../game/useGame";
import { useBursts } from "../scene/fx";
import { LAYOUT } from "../scene/layout";
import { COMMITS, pick } from "../scene/lines";
import type { Purchase } from "../scene/props";
import type { Camera } from "./camera";
import type { Coin } from "./overlays";

const PUNCH_MS = 900;
const TYPING_MS = 1200;
const COIN_MS = 650;
const COMMIT_EVERY = 12;
const COMMIT_MS = 2200;

/**
 * Hire and buy, plus what happens once the server says yes: the camera punches in on
 * the new thing, the cat goes to look, and a chime plays. A refused purchase does none
 * of that.
 */
export function usePurchases(game: Game) {
  const [lastBought, setLastBought] = useState<Purchase | null>(null);
  const [punch, setPunch] = useState(false);
  const punchTimer = useRef<number | undefined>(undefined);

  const bought = useCallback((kind: Purchase["kind"], id: string) => {
    setLastBought((p) => ({ kind, id, n: (p?.n ?? 0) + 1 }));
    setPunch(true);
    window.clearTimeout(punchTimer.current);
    punchTimer.current = window.setTimeout(() => setPunch(false), PUNCH_MS);
    audio.play(kind === "hire" ? "hire" : "buy");
  }, []);

  const { hire: apiHire, buyUpgrade: apiBuy } = game;
  const hire = useCallback(
    (id: string) => void apiHire(id).then((ok) => ok && bought("hire", id)),
    [apiHire, bought],
  );
  const buyUpgrade = useCallback(
    (id: string) => void apiBuy(id).then((ok) => ok && bought("upgrade", id)),
    [apiBuy, bought],
  );
  return { lastBought, punch, hire, buyUpgrade };
}

/**
 * Everything a click on the founder's desk sets off besides the rules: the keyboard
 * clack, a "+N" burst, the founder typing, a commit message now and then, and a coin
 * flying to the cash counter.
 */
export function useClickEffects(
  state: GameState | null,
  camera: Camera | null,
  viewRef: RefObject<HTMLDivElement | null>,
  cashRef: RefObject<HTMLDivElement | null>,
) {
  const { bursts, spawn } = useBursts();
  const [clicks, setClicks] = useState(0);
  const [cashPulse, setCashPulse] = useState(0);
  const [coins, setCoins] = useState<Coin[]>([]);
  const [typing, setTyping] = useState(false);
  const [commit, setCommit] = useState<{ id: number; text: string } | null>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const coinId = useRef(0);
  const clickCount = useRef(0);

  const onClick = useCallback(() => {
    if (!state || !camera) return;
    audio.play("click", { mech: state.upgrades.includes("mech-keyboard") });
    spawn(state.stage, state.loc_per_click);
    setClicks((n) => n + 1);

    clickCount.current += 1;
    if (clickCount.current % COMMIT_EVERY === 0) {
      const id = clickCount.current;
      setCommit({ id, text: pick(COMMITS, id) });
      window.setTimeout(() => setCommit((c) => (c?.id === id ? null : c)), COMMIT_MS);
    }

    setTyping(true);
    window.clearTimeout(typingTimer.current);
    typingTimer.current = window.setTimeout(() => setTyping(false), TYPING_MS);

    // A coin flies from the CRT to the cash counter: clicks bill cash (spec §4.5).
    const view = viewRef.current?.getBoundingClientRect();
    const target = cashRef.current?.getBoundingClientRect();
    if (!view || !target) return;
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
    }, COIN_MS);
  }, [state, camera, spawn, viewRef, cashRef]);

  return { onClick, bursts, clicks, cashPulse, coins, typing, commit };
}
