# Audio

All of DEVOLUTION's sound is synthesised at runtime with the Web Audio API. There are no audio files and no dependencies. Open `http://localhost:5173/audio-lab.html` while `npm run dev` runs to hear every sound and loop. The page is for development only: `vite build` only builds `index.html`.

## API

```ts
import { audio, useMuted } from "./audio";

audio.play("click", { mech: true }); // sound effect; opts.volume (0..1) scales one call
audio.setStage(2); // crossfade (~2 s) to stage 2's loop; 0 fades the music out
audio.setBoot(true); // the loading screen's theme, while no stage is set (app/Loading.tsx)
audio.setQuiet(true); // payroll bounced: muffled, lower, slightly flat, no beat
audio.setMuted(true); // persisted in localStorage "devolution.audio.muted"
audio.isMuted();
audio.setVolume(0.6); // master 0..1 (default 0.6)
audio.getVolume();
audio.state(); // { available, unlocked, running, muted, quiet, stage, volume }
audio.subscribe(fn); // state changes (for debug UIs)

const [muted, setMuted] = useMuted(); // React hook (useSyncExternalStore)
```

Sound effect names: `click`, `coin`, `buy`, `hire`, `stage`, `milestone`, `bounce`, `recover`, `tick`.

### Lifecycle

- **Autoplay.** The `AudioContext` is created on the first `pointerdown`, `pointerup`, `keydown` or `touchend`. The module registers these listeners once, in the capture phase. `pointerup` and `touchend` are included because on touch devices `pointerdown` alone does not count as a user activation. Before that first gesture, `play` is ignored. `setStage`, `setQuiet` and `setVolume` are remembered and applied once audio starts.
- **Boot screen.** `setBoot(true)` is the one call that tries to create the context before a gesture, so the loading theme can start right away where the browser allows autoplay. Where it doesn't, the context stays suspended and the first gesture resumes it. Muted, it waits for a gesture like everything else. When a stage is set, the boot theme fades out (1.5 s) and the stage loop starts only after that, so the two keys never overlap.
- **Hidden tab.** On `visibilitychange` to hidden, the master fades out and the context is suspended. When the tab is visible again, the context resumes and the master fades back in.
- **Muted.** The master fades out and the context is suspended, which saves CPU. `play` is ignored while muted.
- **No Web Audio** (SSR, Vitest, old browsers): every call is a no-op. The mute preference still works.
- **Errors.** Sound effects and scheduler ticks are wrapped in try/catch, so audio problems never break the game.

## Signal flow

```
stage player ─ dry ─> lowpass ─> quiet ─> duck ─> music 0.35 ─┐
             ─ wet ─> lowpass ─> quiet ─> duck ─> music 0.35 ─> reverb ─┐
sound effects ──────> sfx 0.8 ───────────────────────────────┤         │
             ─ wet ─────────────────────────────────────────── reverb  │
                                         master (volume) <────────────┘
                                         └─> limiter (DynamicsCompressor) ─> speakers
```

- **Reverb.** One `ConvolverNode` holds a generated 2.6 s stereo impulse response: early reflections, then a decaying tail that gets darker as it fades (`buffers.ts → impulseResponse`).
- **Ducking.** Sound effects dip both music strips; `stage` ducks hardest. Overlapping ducks merge: the deeper dip wins and the release waits for the later end (`timing.ts → mergeDuck`). `click` and `tick` never duck, so typing does not make the music pump.
- **Quiet mode.** Both music strips glide to a 650 Hz lowpass at 0.45 gain. New notes start 22 cents flat, the Orbital hum bends flat, and every beat voice (`BEAT_VOICES` in `stages.ts`) is skipped. Turning quiet off reverses all of this smoothly.
- **Limiter.** Threshold −8 dB, ratio 12, 3 ms attack. It catches peaks when many sounds stack up.

## Sound effects (`sfx.ts`)

Musical effects use the major pentatonic that fits the current stage's key (`theory.ts → sfxKeyRoot`): C for the Basement and Garage, E♭ for Coworking, F for the Campus, E for Orbital. A purchase therefore never clashes with the chord that is playing.

| Name        | How it is made                                                                                                                                                                                                                                                                                                            | Ducks music   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `click`     | Bandpassed noise "key-top" tick plus a tiny triangle "thock" with a falling pitch. Each call varies pitch ±12% and pans slightly. With `mech: true` it is lower and louder, adds a second bottom-out transient about 18 ms later and a faint spring ring. Rate-limited to one every 20 ms, which comfortably allows 15/s. | no            |
| `tick`      | 2.4 kHz sine blip plus a 4 ms highpassed noise tick, very quiet.                                                                                                                                                                                                                                                          | no            |
| `coin`      | FM tink (ratio 2.76, inharmonic like a small coin) on a random pentatonic note, then a softer bounce about 70 ms later.                                                                                                                                                                                                   | slightly      |
| `buy`       | Three rising FM bell notes, 70 ms apart (warm ratio 2), with a soft highpassed shimmer.                                                                                                                                                                                                                                   | yes           |
| `hire`      | Two-note chime, up a fourth, from a soft vibraphone-like FM bell (ratio 1.4).                                                                                                                                                                                                                                             | yes           |
| `stage`     | About 2 s: a noise whoosh sweeping up, a detuned-saw pad swelling through an opening filter, an 8-note rising bell arpeggio, then a landing chord with a sub thump and a shimmer.                                                                                                                                         | strongly, 2 s |
| `milestone` | A 7-note pentatonic arpeggio in glassy bells doubled by soft triangles, then four random high sparkles.                                                                                                                                                                                                                   | yes           |
| `bounce`    | Two muted, detuned saw and square notes through a resonant lowpass "wah", plus a sub. The second note slides down five semitones: a sad, sagging power-down.                                                                                                                                                              | yes           |
| `recover`   | Two relay clicks, then a mains hum spinning up from 48 to 60 Hz while its filter opens, then a soft major chord as the lights settle.                                                                                                                                                                                     | yes           |

## Stage loops (`stages.ts` composes, `player.ts` plays)

Each stage is a `StageSpec`: tempo, swing, key and mode, chord colour, a Markov table of chord moves and a list of parts. A `Composer` turns this into one bar of note events at a time, from a seeded RNG. Several independent sources of variety keep a loop from repeating within a minute (the tests check this):

- chords follow the Markov table, never repeat back to back, and usually return home at phrase starts;
- every 8-bar phrase picks an energy level (sparse, medium or full; never two sparse phrases in a row) and new patterns;
- melodies are random walks over the scale that snap to chord tones on strong beats and sometimes reuse the previous bar's rhythm;
- drum hits, ghost notes and fills are probabilistic, and every note gets a few milliseconds of timing jitter.

| Stage             | Tempo / key                                                 | Instruments                                                                                                                                                                                                            | Beds                                                           |
| ----------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1 The Basement    | 72 bpm, swing 0.18, D dorian, rootless 9th chords           | FM Rhodes (1:1 FM bark plus a tine ping) slowly auto-panned, round sine bass, brushed snare, dusty lowpassed kit, occasional Rhodes melody                                                                             | vinyl crackle, rain                                            |
| 2 The Garage      | 80 bpm, A aeolian, 7th chords                               | Karplus-Strong plucked strings, fingerpicked in 4 patterns, each note doubled +9 cents 12 ms later for the detuned feel; soft bass; roomy kit; random metal raindrop tinks                                             | rain on a tin roof (bright, ringing drops)                     |
| 3 Coworking Space | 104 bpm, F dorian, rootless chords, 2 bars per chord        | Deep-house pad (2 detuned saws plus a sub triangle) through a slowly moving filter, with a sidechain "pump" on each kick; offbeat bass; four-on-the-floor kit with open hats, claps and shaker; Rhodes stabs           | room murmur (brown noise), espresso machine every 7 to 16 bars |
| 4 Tech Campus     | 96 bpm, F ionian, maj7 chords                               | Marimba (fundamental, 3.93× partial, mallet tick) playing 16th ostinatos from 4 rhythm masks; a quiet pad; glassy bell melodies; polite kit. "Hollow" comes from a 900 Hz EQ dip, a 200 Hz highpass and lots of reverb | air conditioning (pink noise)                                  |
| 5 Orbital HQ      | 64 bpm, E lydian, 9th chords                                | Slow-attack wide pad, an 8th-note glass arpeggio with two echoes, a sub, rare high bell twinkles. No drums                                                                                                             | distant hum (55, 110.4 and 165 Hz) breathing slowly            |
| Boot screen       | 66 bpm, swing 0.12, D aeolian, 7th chords, 2 bars per chord | Dark pad with a slowly breathing filter, a soft square-wave chip arpeggio (`chip` in `voices.ts`) drifting left and right, a held bass, a sleepy brushed beat                                                          | rain, faint vinyl crackle                                      |

**Scheduler.** One `setInterval` runs every 25 ms for the whole engine. Each tick, every active player schedules the steps that start in the next 200 ms (`timing.ts → StepClock`). Step times are always `start + step × stepDuration`, so there is no drift. After a stall, the clock skips ahead instead of firing a burst of late notes.

**Crossfade.** `setStage` fades the old player's dry and wet faders out with an equal-power curve over 2 s while the new player fades in. The old player stops scheduling new notes at the end of the fade, and it is disposed (sources stopped, nodes disconnected) 3 s later.

**CPU.** Each voice creates a few nodes, stops its sources after the release, and disconnects itself in `onended`. Noise uses one shared 4 s buffer, read from random offsets. Beds are looped buffers generated once per engine. Plucks are rendered once per pitch and cached.

## Tuning

| What                                                                                 | Where                                                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Overall balance                                                                      | `engine.ts`: `MUSIC_LEVEL` (0.35), `SFX_LEVEL` (0.8), `DEFAULT_VOLUME`, the limiter settings in `buildGraph` |
| Quiet mode                                                                           | `engine.ts`: `QUIET_CUTOFF`, `QUIET_GAIN`, `QUIET_DETUNE`                                                    |
| Crossfade length, lookahead                                                          | `engine.ts`: `CROSSFADE`, `LOOKAHEAD`, `TICK_MS`                                                             |
| How much each effect ducks the music, and its rate limit                             | `sfx.ts`: the `SFX` table (`duck: [depth, hold]`, `minGap`)                                                  |
| A stage's mix: bus levels, filters, reverb sends, bed levels, pad attack and release | `player.ts → buildRig`, one `case` per stage                                                                 |
| A stage's music: tempo, key, mode, chord colour, chord moves, energy weights         | `stages.ts → STAGES`                                                                                         |
| Patterns: what each part plays                                                       | the part functions in `stages.ts` (for example `basementKeys` or `houseDrums`)                               |
| Instrument timbre                                                                    | `voices.ts`: `rhodes`, `pad`, `PluckBank`, `marimba`, `bell`, `glass`, `bass` and the drums                  |
| Bed textures                                                                         | `buffers.ts`: `vinylCrackle`, `rainNoise`, `impulseResponse`                                                 |

Tips:

- To make a loop busier or calmer, change `energyWeights`; the order is sparse, medium, full.
- To change the harmonic flavour, edit the Markov table. Row = from degree, column = to degree, and 0 forbids a move.
- Velocity reaches the voices as `vel` (0..1). Each voice's peak gain is the constant multiplied by `vel` near its top.
- After changing a pure part, run `npx vitest run src/audio`. The stage tests catch out-of-range events and loops that repeat too soon.

## Files

| File         | Role                                                                 |
| ------------ | -------------------------------------------------------------------- |
| `index.ts`   | Public API singleton and `useMuted`                                  |
| `engine.ts`  | Context, graph, unlock, visibility, mute, quiet, ducking, scheduler  |
| `player.ts`  | One stage: composer plus mixer buses plus beds                       |
| `stages.ts`  | Pure composition: stage specs, parts, `Composer`                     |
| `voices.ts`  | Instruments and drums (Web Audio)                                    |
| `sfx.ts`     | Sound effects (Web Audio)                                            |
| `buffers.ts` | Pure sample generators: noise beds, impulse response, Karplus-Strong |
| `theory.ts`  | Pure: RNG, scales, chords, voice leading, Markov steps               |
| `timing.ts`  | Pure: step clock, swing, duck merging, fade curves                   |
| `prefs.ts`   | Mute store with localStorage persistence                             |
| `lab.ts`     | Script for `/audio-lab.html`                                         |
