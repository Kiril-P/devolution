import { useCallback, useEffect, useRef, useState } from "react";
import { LAYOUT } from "./layout";

export interface Burst {
  id: number;
  text: string;
  x: number;
  y: number;
  particles: { dx: number; dy: number; frame: number; delay: number }[];
}

/** "+N" pops and a spray of code glyphs from the founder's CRT, one per click. */
export function useBursts() {
  const [bursts, setBursts] = useState<Burst[]>([]);
  const nextId = useRef(0);
  const later = useTimers();
  const spawn = useCallback(
    (stage: number, perClick: number) => {
      const desk = (LAYOUT[stage] ?? LAYOUT[1]).founder;
      const id = nextId.current++;
      const burst: Burst = {
        id,
        text: `+${Number.isInteger(perClick) ? perClick : perClick.toFixed(1)}`,
        x: desk.x + 46 + Math.round(Math.random() * 10 - 5),
        y: desk.y + 10,
        particles: Array.from({ length: 2 }, (_, i) => ({
          dx: Math.round((i === 0 ? -1 : 1) * (10 + Math.random() * 22)),
          dy: -Math.round(16 + Math.random() * 22),
          frame: Math.floor(Math.random() * 8),
          delay: Math.round(Math.random() * 60),
        })),
      };
      setBursts((all) => [...all.slice(-10), burst]);
      later(() => setBursts((all) => all.filter((b) => b.id !== id)), 1000);
    },
    [later],
  );
  return { bursts, spawn };
}

/** setTimeout that is cleared when the component unmounts. */
export function useTimers() {
  const ids = useRef(new Set<number>());
  useEffect(() => {
    const live = ids.current;
    return () => {
      for (const id of live) window.clearTimeout(id);
      live.clear();
    };
  }, []);
  return useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      ids.current.delete(id);
      fn();
    }, ms);
    ids.current.add(id);
    return id;
  }, []);
}
