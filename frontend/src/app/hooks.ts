import { useEffect, useRef, useState } from "react";
import { audio } from "../audio";
import type { Catalog, GameState } from "../game/types";
import type { Milestone } from "./milestones";

export function useViewport() {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = () => setVp(read());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return vp;
}

/** Moving day: shown for a while whenever the stage goes up. */
export function useStageTransition(state: GameState | null, catalog: Catalog | null) {
  const stage = state?.stage ?? null;
  const [seen, setSeen] = useState<number | null>(stage);
  // The first stage we see is where we start, recorded right away, so a stage bought
  // in the very first moment still gets its moving day.
  if (seen === null && stage !== null) setSeen(stage);
  useEffect(() => {
    if (stage === null || seen === null || stage <= seen) return;
    const id = window.setTimeout(() => setSeen(stage), MOVING_MS);
    return () => window.clearTimeout(id);
  }, [stage, seen]);
  if (stage === null || seen === null || stage <= seen || !catalog) return null;
  return catalog.stages.find((s) => s.number === stage) ?? null;
}

const MOVING_MS = 3600;

/**
 * Music follows the stage (with a fanfare when a new one is built), goes muffled while
 * payroll has bounced, and plays an arpeggio on milestones.
 */
export function useSoundtrack(stage: number | null, quiet: boolean, milestone: Milestone | null) {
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
