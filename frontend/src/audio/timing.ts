// Pure timing math for the lookahead scheduler, ducking and crossfades.

/** Seconds per step (a 16th note when stepsPerBeat is 4). */
export function stepDuration(bpm: number, stepsPerBeat = 4): number {
  return 60 / bpm / stepsPerBeat;
}

/** Swing delays every odd step by `swing` (0..0.5) of a step. */
export function swingOffset(step: number, stepDur: number, swing: number): number {
  return step % 2 === 1 ? swing * stepDur : 0;
}

/**
 * A drift-free step clock. Step times are always computed as start + step * stepDur, so no
 * floating-point error accumulates over a long session.
 */
export class StepClock {
  step = 0;
  readonly startTime: number;
  readonly stepDur: number;

  constructor(startTime: number, stepDur: number) {
    this.startTime = startTime;
    this.stepDur = stepDur;
  }

  get nextTime(): number {
    return this.startTime + this.step * this.stepDur;
  }

  /**
   * Calls `onStep` for every step that starts before `horizon`. If the clock has fallen more than
   * `maxLag` seconds behind `now` (a throttled timer, a resumed context) it skips ahead to the next
   * step after `now` instead of firing a burst of late notes. Returns the number of steps fired.
   */
  advance(
    now: number,
    horizon: number,
    onStep: (step: number, time: number) => void,
    maxLag = 0.1,
  ): number {
    if (this.nextTime < now - maxLag) {
      this.step += Math.ceil((now - this.nextTime) / this.stepDur);
    }
    let fired = 0;
    while (this.nextTime < horizon) {
      onStep(this.step, this.nextTime);
      this.step++;
      fired++;
    }
    return fired;
  }
}

export interface DuckState {
  depth: number;
  until: number;
}

/**
 * Combines a new duck request with one that may still be active: the deeper of the two wins and
 * the release waits for the later end time.
 */
export function mergeDuck(state: DuckState, now: number, amount: number, hold: number): DuckState {
  const active = now < state.until;
  return {
    depth: active ? Math.max(state.depth, amount) : amount,
    until: Math.max(active ? state.until : 0, now + hold),
  };
}

/** Equal-power fade curve with `n` points, scaled to start (fade out) or end (fade in) at `level`. */
export function equalPowerCurve(n: number, direction: "in" | "out", level = 1): Float32Array {
  const curve = new Float32Array(Math.max(2, n));
  const last = curve.length - 1;
  for (let i = 0; i <= last; i++) {
    const x = i / last;
    const v = direction === "in" ? Math.sin((x * Math.PI) / 2) : Math.cos((x * Math.PI) / 2);
    curve[i] = v * level;
  }
  return curve;
}
