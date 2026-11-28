// Public entry point for DEVOLUTION's synthesised audio. See README.md in this folder.

import { useSyncExternalStore } from "react";
import { AudioEngine } from "./engine";
import type { AudioState } from "./engine";
import type { PlayOptions, SfxName } from "./sfx";

export type { AudioState, PlayOptions, SfxName };

const engine = new AudioEngine();

export interface Audio {
  /** Plays a sound effect. Ignored until the first user gesture, while muted or hidden. */
  play(name: SfxName, opts?: PlayOptions): void;
  /** Crossfades (~2 s) to stage 1..5's loop. 0 (or anything else) fades the music out. */
  setStage(n: number): void;
  /** The loading screen's theme: plays until a stage is set, then fades out before it. */
  setBoot(on: boolean): void;
  /** Payroll bounced: muffle, lower and sag the music and drop the beat. */
  setQuiet(on: boolean): void;
  setMuted(on: boolean): void;
  isMuted(): boolean;
  /** Master volume 0..1 (default 0.6). */
  setVolume(master: number): void;
  getVolume(): number;
  state(): AudioState;
  subscribe(listener: () => void): () => void;
}

export const audio: Audio = {
  play: (name, opts) => engine.play(name, opts),
  setStage: (n) => engine.setStage(n),
  setBoot: (on) => engine.setBoot(on),
  setQuiet: (on) => engine.setQuiet(on),
  setMuted: (on) => engine.setMuted(on),
  isMuted: () => engine.isMuted(),
  setVolume: (v) => engine.setVolume(v),
  getVolume: () => engine.getVolume(),
  state: () => engine.state(),
  subscribe: (listener) => engine.subscribeState(listener),
};

const subscribeMuted = (listener: () => void) => engine.subscribeMuted(listener);
const getMuted = () => engine.isMuted();
const getServerMuted = () => false;

/** [muted, setMuted], persisted to localStorage ("devolution.audio.muted"). */
export function useMuted(): [boolean, (on: boolean) => void] {
  const muted = useSyncExternalStore(subscribeMuted, getMuted, getServerMuted);
  return [muted, audio.setMuted];
}
