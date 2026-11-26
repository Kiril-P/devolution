import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { audio } from "../audio";
import { formatMoney } from "../format";
import type { Delivery } from "../game/studio";
import type { GameState } from "../game/types";
import { useTimers } from "../scene/fx";
import type { Coin } from "./overlays";

export interface Flash {
  id: number;
  tone: "good" | "great" | "bad" | "info";
  title: string;
  text: string;
}

const FLASH_MS = 3600;
const COIN_MS = 650;

function describe(d: Delivery): Omit<Flash, "id"> {
  const f = timing(d);
  const q = d.quality ?? 1;
  if (d.paid > 0 && q < 1) {
    f.text += ` · buggy, ${Math.round(q * 100)}% pay`;
    if (q < 0.75 && f.tone !== "bad") f.tone = "bad";
  }
  if (d.retainer) {
    f.title += " · retainer signed";
    f.tone = "great";
  }
  return f;
}

function timing(d: Delivery): Omit<Flash, "id"> {
  const stars = d.rep >= 0 ? `★+${d.rep}` : `★${d.rep}`;
  switch (d.outcome) {
    case "early":
      return {
        tone: "great",
        title: "Shipped early",
        text: `${d.title}: ${formatMoney(d.paid)} with a tip, ${stars}`,
      };
    case "on_time":
      return {
        tone: "good",
        title: "Shipped",
        text: `${d.title}: ${formatMoney(d.paid)}, ${stars}`,
      };
    case "late":
      return {
        tone: "bad",
        title: "Shipped late",
        text: `${d.title}: half pay, ${formatMoney(d.paid)}, ${stars}`,
      };
    case "dropped":
      return { tone: "bad", title: "Job dropped", text: `${d.client} is not impressed. ${stars}` };
    case "walked":
      return { tone: "bad", title: "Client walked", text: `${d.client} found someone cheaper.` };
  }
}

/**
 * Contracts mode: notices each new delivery once (toast, sound, coins flying from the job
 * widget to the cash counter), plus short flashes for events the player claims.
 */
export function useShipments(
  state: GameState | null,
  jobRef: RefObject<HTMLElement | null>,
  cashRef: RefObject<HTMLElement | null>,
) {
  const [flash, setFlash] = useState<Flash | null>(null);
  const [coins, setCoins] = useState<Coin[]>([]);
  const [pulse, setPulse] = useState(0);
  const seen = useRef<Set<string> | null>(null);
  const flashId = useRef(0);
  const coinId = useRef(1_000_000);
  const later = useTimers();

  const show = useCallback(
    (f: Omit<Flash, "id">) => {
      const id = ++flashId.current;
      setFlash({ ...f, id });
      later(() => setFlash((x) => (x?.id === id ? null : x)), FLASH_MS);
    },
    [later],
  );

  const shower = useCallback(
    (n: number) => {
      const from = jobRef.current?.getBoundingClientRect();
      const to = cashRef.current?.getBoundingClientRect();
      if (!from || !to) return;
      for (let i = 0; i < n; i++) {
        later(() => {
          const id = coinId.current++;
          const x = from.left + from.width / 2 + (i % 3) * 6 - 6;
          const y = from.top + from.height / 2;
          setCoins((all) => [
            ...all.slice(-12),
            { id, x, y, dx: to.left + to.width / 2 - x, dy: to.top + to.height / 2 - y },
          ]);
          later(() => {
            setCoins((all) => all.filter((c) => c.id !== id));
            setPulse((p) => p + 1);
            audio.play("coin", { volume: 0.6 });
          }, COIN_MS);
        }, i * 90);
      }
    },
    [jobRef, cashRef, later],
  );

  const deliveries = state?.studio?.deliveries;
  useEffect(() => {
    if (!deliveries) return;
    // The first state only fills the memory: no fanfare for what happened before load.
    if (seen.current === null) {
      seen.current = new Set(deliveries.map((d) => d.id + d.outcome));
      return;
    }
    for (const d of deliveries) {
      const key = d.id + d.outcome;
      if (seen.current.has(key)) continue;
      seen.current.add(key);
      show(describe(d));
      if (d.paid > 0) {
        audio.play(d.outcome === "early" ? "milestone" : "buy");
        shower(d.outcome === "late" ? 3 : d.outcome === "early" ? 8 : 5);
      } else {
        audio.play("bounce");
      }
    }
  }, [deliveries, show, shower]);

  return { flash, show, coins, pulse };
}
