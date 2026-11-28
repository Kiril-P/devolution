// The audio engine: one AudioContext, one mixer graph, one lookahead scheduler.
//
//   stage players --dry--> [lowpass -> quiet -> duck -> music level] --+
//                 --wet--> [lowpass -> quiet -> duck -> music level] --> reverb --+
//   sound effects -------> [sfx level] -----------------------------------------+--> master
//                 --wet--> reverb                                                     |
//                                                    master -> limiter -> speakers <--+
//
// Everything is a no-op until the first user gesture creates the context, and forever when Web
// Audio is missing (SSR, tests, very old browsers).

import {
  impulseResponse,
  brownNoise,
  makeLoopable,
  normalize,
  pinkNoise,
  rainNoise,
  vinylCrackle,
  whiteNoise,
} from "./buffers";
import { StagePlayer } from "./player";
import type { BedName, EngineLink } from "./player";
import { createMuteStore, browserStorage } from "./prefs";
import type { MuteStore } from "./prefs";
import { SFX } from "./sfx";
import type { PlayOptions, SfxName } from "./sfx";
import { BOOT_THEME, STAGES, isStageId } from "./stages";
import { mulberry32, sfxKeyRoot } from "./theory";
import type { Rng } from "./theory";
import { mergeDuck } from "./timing";
import type { DuckState } from "./timing";
import { PluckBank, biquad, gainNode, holdAt } from "./voices";
import type { Kit } from "./voices";

export const DEFAULT_VOLUME = 0.6;
const MUSIC_LEVEL = 0.35;
const SFX_LEVEL = 0.8;
const CROSSFADE = 2;
/** The boot theme fades in slowly, and fades out completely before a stage loop starts. */
const BOOT_FADE_IN = 3;
const BOOT_FADE_OUT = 1.5;
const LOOKAHEAD = 0.2;
const TICK_MS = 25;
const QUIET_CUTOFF = 650;
const QUIET_GAIN = 0.45;
const QUIET_DETUNE = -22;
const OPEN_CUTOFF = 20000;

type Ctor = typeof AudioContext;

function audioContextCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

interface Strip {
  input: GainNode;
  filter: BiquadFilterNode;
  quiet: GainNode;
  duck: GainNode;
}

interface Graph {
  master: GainNode;
  music: [Strip, Strip];
  sfx: GainNode;
  sfxSend: GainNode;
  kit: Kit;
  plucks: PluckBank;
  beds: Map<BedName, AudioBuffer>;
}

export interface AudioState {
  available: boolean;
  unlocked: boolean;
  running: boolean;
  muted: boolean;
  quiet: boolean;
  stage: number;
  /** The loading screen's theme is wanted (it plays while no stage is set). */
  boot: boolean;
  volume: number;
}

export class AudioEngine {
  private readonly Ctor: Ctor | null;
  private readonly store: MuteStore;
  private readonly rng: Rng;
  private ctx: AudioContext | null = null;
  private graph: Graph | null = null;
  private players: StagePlayer[] = [];
  private current: StagePlayer | null = null;
  private stage = 0;
  private boot = false;
  /** Context time until which the boot theme is still fading out: a stage loop waits. */
  private bootFadeEnd = 0;
  private quiet = false;
  private volume = DEFAULT_VOLUME;
  private hidden = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;
  private duck: DuckState = { depth: 0, until: 0 };
  private readonly lastPlayed = new Map<SfxName, number>();
  private readonly stateListeners = new Set<() => void>();

  constructor(store: MuteStore = createMuteStore(browserStorage())) {
    this.store = store;
    this.Ctor = audioContextCtor();
    this.rng = mulberry32((Date.now() ^ 0x9e3779b9) >>> 0);
    this.store.subscribe(() => this.applyMute());
    if (!this.Ctor || typeof document === "undefined") return;

    const onGesture = () => this.unlock();
    for (const type of ["pointerdown", "pointerup", "keydown", "touchend"] as const) {
      window.addEventListener(type, onGesture, { capture: true, passive: true });
    }
    this.hidden = document.visibilityState === "hidden";
    document.addEventListener("visibilitychange", () => {
      this.hidden = document.visibilityState === "hidden";
      this.sync();
    });
  }

  // -------------------------------------------------------------------------------------------
  // Public API

  play(name: SfxName, opts: PlayOptions = {}): void {
    const ctx = this.ctx;
    const g = this.graph;
    if (!ctx || !g || !this.shouldRun()) return;
    if (ctx.state !== "running") {
      // The context the first gesture created may still be starting: play once it runs.
      if (ctx.state === "suspended") {
        ctx.resume().then(
          () => ctx.state === "running" && this.play(name, opts),
          () => undefined,
        );
      }
      return;
    }
    const def = SFX[name];
    if (!def) return;
    const now = ctx.currentTime;
    const last = this.lastPlayed.get(name) ?? -Infinity;
    if (now - last < def.minGap) return;
    this.lastPlayed.set(name, now);
    const spec = isStageId(this.stage) ? STAGES[this.stage] : STAGES[1];
    try {
      def.play(
        { kit: g.kit, out: g.sfx, send: g.sfxSend, root: sfxKeyRoot(spec.rootMidi, spec.mode) },
        now + 0.005,
        Math.max(0, Math.min(1, opts.volume ?? 1)),
        opts,
      );
      if (def.duck[0] > 0) this.applyDuck(now, def.duck[0], def.duck[1]);
    } catch {
      // A sound effect must never break the game.
    }
  }

  /** 1..5 crossfades to that stage's loop; anything else fades the music out. */
  setStage(n: number): void {
    const next = isStageId(n) ? n : 0;
    if (next === this.stage) return;
    this.stage = next;
    this.startStage();
    this.emit();
  }

  /**
   * The loading screen's theme on or off. It plays while no stage is set; a stage takes over
   * once the boot theme has faded out. Turning it on tries to start audio right away: a
   * browser that blocks autoplay keeps the context suspended, and the first pointerdown or
   * keydown resumes it (the gesture listeners in the constructor).
   */
  setBoot(on: boolean): void {
    if (on === this.boot) return;
    this.boot = on;
    if (on && !this.ctx && !this.store.get() && !this.hidden) this.unlock();
    else this.startStage();
    this.emit();
  }

  setQuiet(on: boolean): void {
    if (on === this.quiet) return;
    this.quiet = on;
    this.applyQuiet();
    this.emit();
  }

  setMuted(on: boolean): void {
    this.store.set(on);
  }

  isMuted(): boolean {
    return this.store.get();
  }

  setVolume(v: number): void {
    this.volume = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : DEFAULT_VOLUME;
    this.applyMaster(0.08);
    this.emit();
  }

  getVolume(): number {
    return this.volume;
  }

  subscribeMuted(listener: () => void): () => void {
    return this.store.subscribe(listener);
  }

  /** Snapshot for debugging and the lab page. */
  state(): AudioState {
    return {
      available: this.Ctor !== null,
      unlocked: this.ctx !== null,
      running: this.ctx?.state === "running",
      muted: this.store.get(),
      quiet: this.quiet,
      stage: this.stage,
      boot: this.boot,
      volume: this.volume,
    };
  }

  subscribeState(listener: () => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  // -------------------------------------------------------------------------------------------
  // Lifecycle

  private emit(): void {
    for (const l of [...this.stateListeners]) l();
  }

  private shouldRun(): boolean {
    return this.ctx !== null && !this.store.get() && !this.hidden;
  }

  private unlock(): void {
    if (!this.Ctor) return;
    if (!this.ctx) {
      try {
        this.ctx = new this.Ctor({ latencyHint: "interactive" });
        this.graph = this.buildGraph(this.ctx);
      } catch {
        this.ctx = null;
        this.graph = null;
        return;
      }
      this.ctx.onstatechange = () => this.emit();
      this.applyQuiet();
      this.startStage();
    }
    this.sync();
  }

  /** Brings the context, scheduler and master gain in line with muted / hidden / unlocked. */
  private sync(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.suspendTimer) {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.shouldRun()) {
      if (ctx.state !== "running") ctx.resume().catch(() => undefined);
      this.applyMaster(0.15);
      if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS);
      return;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.applyMaster(0.05);
    // Let the fade finish, then suspend to save CPU while muted or hidden.
    this.suspendTimer = setTimeout(
      () => {
        this.suspendTimer = null;
        if (!this.shouldRun() && ctx.state === "running") ctx.suspend().catch(() => undefined);
      },
      this.hidden ? 120 : 250,
    );
  }

  private tick(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running") return;
    const now = ctx.currentTime;
    for (const p of this.players) {
      try {
        p.pump(now, now + LOOKAHEAD);
      } catch {
        // Keep the scheduler alive even if one note fails.
      }
    }
    // Retire players whose fade-out has finished (and whose release tails have died away).
    const done = this.players.filter((p) => p !== this.current && now > p.endAt + 3);
    if (done.length) {
      for (const p of done) p.dispose();
      this.players = this.players.filter((p) => !done.includes(p));
    }
  }

  // -------------------------------------------------------------------------------------------
  // Graph

  private buildGraph(ctx: AudioContext): Graph {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    const master = gainNode(ctx, limiter, 0);

    const reverb = ctx.createConvolver();
    const sr = ctx.sampleRate;
    const [left, right] = impulseResponse(sr, 2.6, mulberry32(7));
    const ir = ctx.createBuffer(2, left.length, sr);
    ir.getChannelData(0).set(left);
    ir.getChannelData(1).set(right);
    reverb.buffer = ir;
    reverb.connect(gainNode(ctx, master, 0.8));

    const strip = (dest: AudioNode): Strip => {
      const input = gainNode(ctx, null, 1);
      const filter = biquad(ctx, "lowpass", OPEN_CUTOFF, 0.9);
      const quiet = gainNode(ctx, null, 1);
      const duck = gainNode(ctx, null, 1);
      const level = gainNode(ctx, dest, MUSIC_LEVEL);
      input.connect(filter).connect(quiet).connect(duck).connect(level);
      return { input, filter, quiet, duck };
    };

    const sfx = gainNode(ctx, master, SFX_LEVEL);
    const sfxSend = gainNode(ctx, reverb, SFX_LEVEL);
    const noise = ctx.createBuffer(1, sr * 4, sr);
    noise.getChannelData(0).set(whiteNoise(sr * 4, mulberry32(11)));
    const kit: Kit = { ctx, noise, rng: this.rng };

    return {
      master,
      music: [strip(master), strip(reverb)],
      sfx,
      sfxSend,
      kit,
      plucks: new PluckBank(kit),
      beds: new Map(),
    };
  }

  private bed(name: BedName): AudioBuffer {
    const g = this.graph!;
    const cached = g.beds.get(name);
    if (cached) return cached;
    const sr = g.kit.ctx.sampleRate;
    const rng = mulberry32(name.length * 7919 + 13);
    const data =
      name === "crackle"
        ? vinylCrackle(sr, 5, rng)
        : name === "rain"
          ? rainNoise(sr, 11, rng, false)
          : name === "metalRain"
            ? rainNoise(sr, 11, rng, true)
            : name === "brown"
              ? makeLoopable(normalize(brownNoise(sr * 6, rng)), sr / 4)
              : makeLoopable(normalize(pinkNoise(sr * 7, rng)), sr / 4);
    const buf = g.kit.ctx.createBuffer(1, data.length, sr);
    buf.getChannelData(0).set(data);
    g.beds.set(name, buf);
    return buf;
  }

  private link(): EngineLink {
    const g = this.graph!;
    return {
      kit: g.kit,
      plucks: g.plucks,
      musicDry: g.music[0].input,
      musicWet: g.music[1].input,
      bed: (name) => this.bed(name),
      quiet: () => this.quiet,
      detune: () => (this.quiet ? QUIET_DETUNE : 0),
    };
  }

  private startStage(): void {
    const ctx = this.ctx;
    if (!ctx || !this.graph) return;
    const now = ctx.currentTime;
    const spec = isStageId(this.stage) ? STAGES[this.stage] : this.boot ? BOOT_THEME : null;
    const old = this.current;
    if (old && old.spec === spec) return;
    if (old?.spec === BOOT_THEME) {
      // A different key and tempo: let the boot theme fade out before the stage comes in,
      // so the two never play over each other. Never heard (still suspended): just stop it.
      const fade = ctx.state === "running" ? BOOT_FADE_OUT : 0.05;
      old.fadeOut(now, fade);
      this.bootFadeEnd = now + fade;
    } else if (old) old.fadeOut(now, CROSSFADE);
    this.current = null;
    if (spec) {
      try {
        const p = new StagePlayer(
          this.link(),
          spec,
          Math.max(now + 0.05, this.bootFadeEnd),
          Math.floor(this.rng() * 2 ** 31),
          spec === BOOT_THEME ? BOOT_FADE_IN : CROSSFADE,
        );
        if (this.quiet) p.setDetune(QUIET_DETUNE, now);
        this.current = p;
        this.players.push(p);
      } catch {
        // No music rather than a broken game.
      }
    }
  }

  private applyMaster(timeConstant: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.graph) return;
    const target = this.shouldRun() ? this.volume : 0;
    const p = this.graph.master.gain;
    holdAt(p, ctx.currentTime);
    p.setTargetAtTime(target, ctx.currentTime, timeConstant);
  }

  private applyMute(): void {
    this.sync();
    this.emit();
  }

  private applyQuiet(): void {
    const ctx = this.ctx;
    if (!ctx || !this.graph) return;
    const now = ctx.currentTime;
    for (const s of this.graph.music) {
      holdAt(s.filter.frequency, now);
      s.filter.frequency.setTargetAtTime(
        this.quiet ? QUIET_CUTOFF : OPEN_CUTOFF,
        now,
        this.quiet ? 0.35 : 0.6,
      );
      holdAt(s.quiet.gain, now);
      s.quiet.gain.setTargetAtTime(this.quiet ? QUIET_GAIN : 1, now, 0.4);
    }
    for (const p of this.players) p.setDetune(this.quiet ? QUIET_DETUNE : 0, now);
  }

  private applyDuck(now: number, amount: number, hold: number): void {
    if (!this.graph) return;
    this.duck = mergeDuck(this.duck, now, amount, hold);
    for (const s of this.graph.music) {
      const p = s.duck.gain;
      holdAt(p, now);
      p.setTargetAtTime(1 - this.duck.depth, now, 0.03);
      p.setTargetAtTime(1, this.duck.until, 0.35);
    }
  }
}
