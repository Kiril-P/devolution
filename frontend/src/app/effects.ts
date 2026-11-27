import { useCallback, useRef, useState, type RefObject } from "react";
import { audio } from "../audio";
import type { GameState } from "../game/types";
import { useBursts, useTimers } from "../scene/fx";
import { COMMITS, pick } from "../scene/lines";
import type { Purchase } from "../scene/props";
import type { Camera } from "./camera";
import type { Coin } from "./overlays";

const TYPING_MS = 1200;
const COIN_MS = 650;
const COMMIT_EVERY = 12;
const COMMIT_MS = 2200;

/** What was just bought, so the room can sparkle it and the cat can go and look. */
export function usePurchases() {
  const [lastBought, setLastBought] = useState<Purchase | null>(null);
  const bought = useCallback((kind: Purchase["kind"], id: string) => {
    setLastBought((p) => ({ kind, id, n: (p?.n ?? 0) + 1 }));
    audio.play(kind === "hire" ? "hire" : "buy");
  }, []);
  return { lastBought, bought };
}

/**
 * Everything a click on the founder's desk sets off besides the rules: the keyboard
 * clack, a "+N" burst, the founder typing, a commit message now and then, and a coin
 * flying to the cash counter.
 */
export function useClickEffects(
  state: GameState | null,
  camera: Camera | null,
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
  const later = useTimers();

  const onClick = useCallback(() => {
    if (!state || !camera) return;
    audio.play("click", { mech: state.upgrades.includes("mech-keyboard") });
    spawn(state.stage, state.loc_per_click);
    setClicks((n) => n + 1);

    clickCount.current += 1;
    if (clickCount.current % COMMIT_EVERY === 0) {
      const id = clickCount.current;
      setCommit({ id, text: pick(COMMITS, id) });
      later(() => setCommit((c) => (c?.id === id ? null : c)), COMMIT_MS);
    }

    setTyping(true);
    window.clearTimeout(typingTimer.current);
    typingTimer.current = later(() => setTyping(false), TYPING_MS);
  }, [state, camera, spawn, later]);

  /** A coin flies from `from` (a payout) to the cash counter. */
  const coin = useCallback(
    (from: DOMRect | undefined) => {
      const target = cashRef.current?.getBoundingClientRect();
      if (!from || !target) return;
      const x = from.left + from.width / 2;
      const y = from.top + from.height / 2;
      const id = coinId.current++;
      const c = {
        id,
        x,
        y,
        dx: target.left + target.width / 2 - x,
        dy: target.top + target.height / 2 - y,
      };
      setCoins((all) => [...all.slice(-8), c]);
      later(() => {
        setCoins((all) => all.filter((k) => k.id !== id));
        setCashPulse((n) => n + 1);
        audio.play("coin", { volume: 0.6 });
      }, COIN_MS);
    },
    [cashRef, later],
  );

  return { onClick, coin, bursts, clicks, cashPulse, coins, typing, commit };
}
