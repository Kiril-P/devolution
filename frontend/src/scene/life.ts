// Small things that keep the room alive: a shared clock, who idles, who talks, and the
// cat. Everything random is derived from the clock tick with a hash, so a render never
// changes what's on screen; only the tick does.

import { useEffect, useRef, useState } from "react";

/** A counter that ticks every `ms` (0 = stopped). */
export function useTicker(ms: number) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!ms) return;
    const id = window.setInterval(() => setN((v) => v + 1), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return n;
}

/** Keys that were not there on the first render: things bought while you watch. */
export function useFirstSeen(keys: string[]) {
  const [initial] = useState(() => new Set(keys));
  return (key: string) => !initial.has(key);
}

/** Deterministic 0..1 from a number. */
export function hash(n: number) {
  const v = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/** LIFE_TICK ms per tick of the room's clock. */
export const LIFE_TICK = 1500;

/** Whether station `i` takes a short break (idle frames) at tick `t`: about 1 in 6. */
export function isIdle(i: number, t: number) {
  return hash(i * 31.7 + Math.floor(t / 3) * 7.1) < 0.17;
}

/** A bubble every 5 ticks, shown for 3; `speaker` picks who says it. */
export function bubbleAt(t: number) {
  const round = Math.floor(t / 5);
  return { visible: t % 5 < 3, seed: round, speaker: hash(round * 3.3) };
}

// ---- the cat ------------------------------------------------------------------------

export interface CatPose {
  /** False while asleep on the CRT (the desk sprite shows the cat). */
  away: boolean;
  x: number;
  y: number;
  /** How long the move to (x, y) takes, ms; the CSS steps one scene pixel at a time. */
  ms: number;
  steps: number;
  mode: "walk" | "sit";
  left: boolean;
}

interface Spot {
  x: number;
  y: number;
}

const WALK_PX_PER_S = 28;
const HOP_MS = 280;
const SIT_MS = 11000;
const WANDER_EVERY_MS = 75000;
/** The cat lets itself be petted once a minute. */
export const PET_EVERY_MS = 60000;
const MEOW_MS = 1400;

export interface RoamingCat extends CatPose {
  /** Can be petted right now (the minute since the last pet is up). */
  pettable: boolean;
  /** True for a moment after a pet: show the "Meow!" bubble. */
  meowing: boolean;
  /** Pet the cat: it meows and moves to a new spot. False while it's still on cooldown. */
  pet(): boolean;
}

/**
 * The cat sleeps on the CRT. Now and then, whenever something is bought, and when it is
 * petted, it wakes, hops down, walks over, sits on the new thing (or a random spot) for a
 * while, and goes back to sleep.
 * `home` is where the cat sprite sits on the CRT; `floorY` is the cat's top on the floor.
 */
export function useRoamingCat(
  home: Spot,
  floorY: number,
  target: Spot | null,
  nonce: number,
  wanderXs: [number, number],
): RoamingCat {
  const [pose, setPose] = useState<CatPose>({
    away: false,
    x: home.x,
    y: home.y,
    ms: 0,
    steps: 1,
    mode: "sit",
    left: false,
  });
  const [wander, setWander] = useState(0);
  const [pets, setPets] = useState(0);
  const [pettable, setPettable] = useState(true);
  const [meowing, setMeowing] = useState(false);
  // The latest spots, read when a walk starts (a stage change mid-walk can't go stale).
  const spots = useRef({ home, floorY, target, wanderXs, pose });
  useEffect(() => {
    spots.current = { home, floorY, target, wanderXs, pose };
  });
  // Which of the three triggers fired last: a pet goes to a random spot, not the purchase.
  const lastPets = useRef(0);

  // An occasional stroll even when nothing is bought.
  useEffect(() => {
    const id = window.setInterval(() => setWander((n) => n + 1), WANDER_EVERY_MS);
    return () => window.clearInterval(id);
  }, []);

  // Cooldown and the meow bubble.
  useEffect(() => {
    if (pets === 0) return;
    const ready = window.setTimeout(() => setPettable(true), PET_EVERY_MS);
    const quiet = window.setTimeout(() => setMeowing(false), MEOW_MS);
    return () => {
      window.clearTimeout(ready);
      window.clearTimeout(quiet);
    };
  }, [pets]);

  useEffect(() => {
    if (nonce === 0 && wander === 0 && pets === 0) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const { home, floorY, target, wanderXs, pose: now } = spots.current;
    const petted = pets !== lastPets.current;
    lastPets.current = pets;
    const random = Math.round(
      wanderXs[0] + hash(wander * 5.1 + nonce + pets * 2.7) * (wanderXs[1] - wanderXs[0]),
    );
    const dest: Spot = (!petted && target) || { x: random, y: floorY };
    const ground = { x: home.x + 30, y: floorY };
    const timers: number[] = [];
    let at = 0;
    let from = now.away ? { x: now.x, y: now.y } : { x: home.x, y: home.y };
    const go = (to: Spot, mode: CatPose["mode"], ms?: number, hold = 0) => {
      const dist = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      const dur = ms ?? Math.max(200, Math.round((dist / WALK_PX_PER_S) * 1000));
      const left = to.x < from.x;
      const start = at;
      timers.push(
        window.setTimeout(
          () =>
            setPose({
              away: true,
              x: to.x,
              y: to.y,
              ms: dur,
              steps: Math.max(1, dist),
              mode,
              left,
            }),
          start,
        ),
      );
      from = to;
      at += dur + hold;
    };
    if (now.away) {
      // Already up and about: get down from whatever it's on and head off from there.
      if (from.y !== floorY) go({ x: from.x, y: floorY }, "walk", HOP_MS);
    } else {
      // Wake up and sit on the CRT for a beat, then hop down.
      go({ x: home.x, y: home.y }, "sit", 0, 700);
      go(ground, "walk", HOP_MS);
    }
    go({ x: dest.x, y: floorY }, "walk");
    if (dest.y !== floorY) go(dest, "walk", HOP_MS);
    go(dest, "sit", 0, SIT_MS);
    if (dest.y !== floorY) go({ x: dest.x, y: floorY }, "walk", HOP_MS);
    go(ground, "walk");
    go({ x: home.x, y: home.y }, "walk", HOP_MS);
    timers.push(window.setTimeout(() => setPose((p) => ({ ...p, away: false })), at));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, [nonce, wander, pets]);

  const pet = () => {
    if (!pettable) return false;
    setPettable(false);
    setMeowing(true);
    setPets((n) => n + 1);
    return true;
  };

  return { ...pose, pettable, meowing, pet };
}
