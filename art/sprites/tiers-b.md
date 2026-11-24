# Late-game tier sprites (set B)

Five stage-5 (Orbital HQ) hires: `agent-swarm`, `quantum-farm`, `alien`, `singularity` and `mike`. They use the same format as the intern and junior dev (see `README.md`):

- `frontend/src/assets/tiers/<tier>/station.png`: 48×40, static.
- `frontend/src/assets/tiers/<tier>/sheet.png`: 8 frames of 32×48 (256×48). Frames 0–1 are idle, 2–5 the work loop, 6–7 slack (shown when payroll bounces).
- The sheet frame goes at station **(0, −8)**: the two share their left and bottom edges.

```
python3 art/sprites/agent_swarm.py     # or quantum_farm / alien / singularity / mike
python3 art/sprites/tiers_b_kit.py     # stage-5 composite preview
```

Each module writes its two PNGs, `previews/<tier>.png` (all 8 frames on the station, 6×) and `previews/<tier>.gif` (4×). Each module also exposes `render()`, `composites()` and `gifs()` like `intern.py`, so you can add it to `MODULES` in `build.py` (the module names are `agent_swarm`, `quantum_farm`, `alien`, `singularity` and `mike`). `tiers_b_kit.py` holds the shared helpers and writes `previews/tiers-b-stage5.png` (3×). That preview has three rows: two work frames and the slack frame, with the five tiers placed by `frontend/src/scene/layout.ts`. It also writes `tiers-b-stage5.gif`.

**How the room plays these sheets:** `Scene.tsx` plays only `work` (frames 2–5, `steps(4)`, 120 ms each, looped) and `slack` (frames 6–7, 800 ms each) for tier stations. Idle (0–1) never shows in the room. So each work loop is designed to read well at a fixed, uniform 120 ms per frame.

Every frame keeps the planted base identical, so `steps()` never jitters. Each module checks this with `same_rows()` when it is imported: the chairs, hips, legs and shoes for the alien and Mike, and the rack base for the quantum farm. The plinths and docks are in the station, so they can't move. The PNGs use palette colours only, at 1× native pixels, with alpha either 0 or 255 and a cat-0 outline. Glows, rings, speed streaks and ghost copies are left without an outline on purpose.

## agent-swarm: "They held a standup without you."

**Station:** a three-cradle charging dock on the left, a standing terminal on a post in the middle and a kanban board on an easel on the right. TODO and DOING are empty and DONE is full.

**Sheet:** three tiny monitor-headed bots, the portrait's bot shrunk to 7×7, with amber thruster pixels underneath. The terminal screen's content is drawn in the sheet so it can change from frame to frame.

| Frame | What happens |
|---|---|
| 0 standup | The three bots huddle in front of the screen and face each other. A speech bubble hangs over the middle one. The screen shows a video call of three bot faces. |
| 1 standup-2 | The bots bob 1 px and the bubble moves to the left bot. |
| 2–5 zip | The three bots lap the terminal clockwise, a third of a lap apart (3 of 12 positions per frame). Each has a cyan speed streak pointing back toward where it was. The code on the screen scrolls. |
| 6 docked | All three sit in their cradles with the thrusters off, dim eyes and dim amber antenna lamps. The screen is on standby with one amber dot. |
| 7 docked-blink | The same, but the middle bot's antenna blinks red (low battery). |

## quantum-farm: "Every bug, in every state, at once."

**Station:** a rack plinth on the left. On the right is a gold dilution-fridge "chandelier" (four gold plates narrowing downward, rods, coiled coax and a cyan chip at the tip) inside a frosted glass cylinder on a lit plinth, piped across the top and cabled along the floor.

**Sheet:** the rack from the portrait in two states at once. A solid, outlined rack stands with a see-through dithered cyan copy and amber copy offset to either side.

| Frame | What happens |
|---|---|
| 0 idle | The copies sit ±3 px on either side and the LEDs alternate cyan and amber. |
| 1 idle-2 | The copies breathe out to ±4 px, 1 px up or down. |
| 2 flux-1 | The copies swing out to ±7 px, the LEDs scramble and a cyan `0` and an amber `1` pop above. |
| 3 flux-2 | The copies come in to ±5 px with the vertical offset flipped. |
| 4 flux-3 | The copies **swap sides** (cyan on the right, amber on the left) at ±7 px. |
| 5 flux-4 | Swapped, at ±5 px. The bits keep moving. |
| 6 collapsed | The state has been observed: one dull rack, every LED dark except one red. |
| 7 collapsed-flicker | The same, with a faint cyan-0 outline of a copy flickering 1 px to the side. |

## alien: "Bills in a currency you can't spell."

**Station:** a dark desk on a single column with teal hover lights, a desk keyboard, a monitor full of glyphs nobody can read and an ivory invoice taped to the bezel with a red currency glyph.

**Sheet:** a hooded freelancer in the portrait's colours (dusk hoodie, teal face) on a hover chair, in three-quarter view so all three eye slits show: the small one on the forehead over the near and far eyes, as in the portrait. The hoodie's sleeves are cut off, so the arms show as bare teal. It has three arms, each with one job:

- **Phone arm** (lit): an extra arm sprouts from the back of the shoulder. Its elbow sticks out behind the hood at head height and its hand holds a dark phone against the back of the hood, with the screen's cyan edge glowing. It is the only limb on the left of the head, so its silhouette reads against the room.
- **Near typing arm** (lit, teal): the upper arm hangs down the torso and the forearm comes up to the near end of the keyboard.
- **Far typing arm** (shadowed, cyan-1): it comes out from under the jaw and arches over the near hand to the far end of the keyboard. The keys and a gap of background sit between the two hands.

The glowing amber drink stands on the desk between the keyboard and the monitor. Each limb is drawn on its own layer with a 1 px edge where it crosses something (dusk-1 over the hoodie, cat-0 elsewhere), so no arm melts into the body or the jaw.

| Frame | What happens |
|---|---|
| 0 idle | On the phone, both typing hands resting on the keys. |
| 1 idle-breath | The shoulders, head, phone and phone elbow come up 1 px. |
| 2–5 type | The near and far hands alternate between lifted and striking (near lifts 1 px, far lifts 2 px), shifting along the keys on frames 4–5. The head and phone nod 1 px on each near strike. The far arm's arch stays fixed. |
| 6 slack-sip | Payroll bounced: the phone arm drops and hangs over the back of the chair, phone dark. All three eyes close. The near hand holds the drink up with the straw in its mouth. |
| 7 slack-sip-2 | It sips: the level drops 1 px and bubbles rise beside the glass. |

## singularity: "Has read your code. Has notes."

**Station:** a stepped plinth with an emitter dish and status lights. On the right, a dot-matrix printer on a stand keeps printing: paper rises out of the slot and runs down the front, and the fanfold piles up on the floor, every page marked in red.

**Sheet:** the portrait's amber orb (15 px across, outlined) floating over the dish. A tilted cyan ring passes behind and in front of it. An unoutlined dithered glow surrounds it, and levitation motes rise off the dish.

| Frame | What happens |
|---|---|
| 0 idle | The eye is closed (a lid slit). An ivory spark travels around the ring. |
| 1 idle-pulse | The glow halo widens by 1 px and the spark moves on. |
| 2–4 read | The eye opens (cyan iris) and its pupil reads left, centre, right. The spark goes round the ring once per loop. |
| 5 read-4 | At the end of the line the eye narrows, a skeptical squint. The pupil snaps back left on frame 2. |
| 6 slack | Payroll bounced: the orb dims to amber-0–2, the ring turns slate grey, the glow goes out and the eye gives you a half-lidded look. |
| 7 slack-2 | The lid drops further and the spark barely moves (2.2 → 2.4 rad). |

## mike: "Mike."

**Station:** a plain laminate desk with a grey drawer pedestal and a monitor showing one teal checkmark. A big brass nameplate on the desk reads **MIKE** in 4 px engraved letters.

**Sheet:** a completely ordinary guy in the portrait's look: bald, plain navy tee, khakis and brown shoes, on the junior dev's cheap chair, with an ivory mug. The only odd thing is a faint unoutlined amber halo 3 px over his head, which nobody mentions (the portrait has it too).

| Frame | What happens |
|---|---|
| 0 lean-back | He leans back with his hands behind his head, eyes shut, content. |
| 1 lean-back-2 | The same, with the head 1 px lower (a breath). |
| 2 poise | One finger rests over the one key. |
| 3 keystroke | The finger goes down and the key lights cyan. His head **does not move**. |
| 4–5 rest | Identical to frame 2. At 120 ms that is one unhurried tap every half second, next to an alien typing with three. |
| 6 sip | Payroll bounced. He lifts the mug, perfectly calm, eyes closed. |
| 7 sip-2 | He sips. |

## Weak spots / notes for the integrator

- **Alien arms (redrawn):** the old version had four arms crowding the 10×10 px in front of the torso, so they read as a teal tangle. Now there are three arms with separate silhouettes: the phone arm's elbow out behind the hood, the near arm's L on the torso, and the far arm's arch over the keys. They read at 1× in the stage-5 preview. The weakest read is the near arm, a thin teal L on the hoodie: at 1× it reads as "arm to the keys" rather than a detailed limb. The far arm's root is hidden under the jaw, so it can look a little like it grows from the chin.
- **Mike's keystroke** is a 1 px hand drop plus a lit key, so it is subtle on purpose. If the room ever supports per-tier timings, the idle lean-back would make a nice "satisfied" beat after the tap.
- **Agent-swarm's standup** (the description joke) is in the idle frames, which the room never plays. The work loop shows the bots zipping round the terminal instead. If idle frames are ever used for tiers (roster screen, hire animation), the standup is there.
- **Overlaps in stage 5 (from `layout.ts`):** the alien's hood covers Mike's shoes, and the quantum farm's amber copy and pipe overlap the bottom of the singularity's paper pile. Both are expected with the back row 38 px above the middle row, and neither hides anything that matters.
- The kanban board is the brightest surface in the middle row and appears twice (two swarm slots). It is toned down to beige-2, but it still draws the eye.
