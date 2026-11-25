# Tier sprites A: dev-farm, senior-10x, scrum-team, ai-copilot

Drawn in code like `intern.py` and `junior_dev.py`: Night Shift palette only, 1× pixels, a `cat-0` outline, light from the screen on the right. The format is the one in `README.md`: `tiers/<tier>/station.png` is 48×40, and `tiers/<tier>/sheet.png` is 8 frames of 32×48 (256×48) that sit at station **(0, -8)**, sharing the left and bottom edges.

```
python3 art/sprites/tiers_a.py          # all four tiers + the row composite
python3 art/sprites/dev_farm.py         # or one tier on its own
python3 art/sprites/senior_10x.py
python3 art/sprites/scrum_team.py
python3 art/sprites/ai_copilot.py
```

Each module has `render()`, `composites()` and `gifs()` with the same signatures as `intern.py`, so `build.py` can import them later. Previews in `art/sprites/previews/`:

- `<tier>.png`: all 8 frames over the station, at 6×.
- `<tier>.gif`: the animation at 4× (idle, then the work loop, then slack).
- `tiers-a-row.png`: junior-dev and the four new stations 50 px apart, at 3×. Rows are frame 0 (idle), frame 3 (work) and frame 6 (slack).

From row 34 down (hips, legs, chair), every frame of every sheet is identical, so `steps()` never jitters. On the scrum master, the only thing that changes in rows 30–33 is the idle hand resting on the hip.

Frame timing follows `README.md`: 0–1 idle at 500 ms, 2–5 work loop at 100–130 ms, 6–7 slack at 400 ms.

## dev-farm: Outsourced Dev Farm

*"Twelve time zones. One status update."* The account manager who fronts the farm (the headset person in the portrait): brown hair, a headset with a mic boom, a teal shirt with rolled sleeves, khakis, a mesh chair. The station is a wooden desk, a wide monitor with a 3×2 grid of video tiles (one camera off, a red REC dot) and a desk globe.

| Frame | What happens |
|---|---|
| 0 | idle, near hand on the keyboard |
| 1 | in-breath: shoulders and head up 1 px |
| 2–5 | typing (same rig as the junior) while talking: the mouth opens on 2 and 5, and the mic tip lights red |
| 6 | asleep on the call: chin dropped 2 px, eyes shut, mouth open, a small z |
| 7 | deeper: head down 1 px more, and the z rises and brightens |

## senior-10x: Senior 10x Engineer

*"Rewrites everything in a weekend."* As in the portrait: a ginger man bun, a beard, cyan-tinted glasses and a wine flannel (plaid bands on the torso), plus big navy headphones with cyan LEDs. He sits in a gaming chair with a cyan racing stripe. The station is a dark desk, a vertical monitor full of code, an RGB mechanical keyboard, a six-can energy-drink pyramid and a tower PC under the desk with a cyan light strip.

| Frame | What happens |
|---|---|
| 0–1 | idle and in-breath |
| 2–5 | furious typing: bigger hand travel than the junior (lift row 19), the head jabs 1 px forward and down on every strike, and amber or ivory sparks fly off the struck keys (drawn without an outline) |
| 6 | smug: arms crossed, chin up, leaning back |
| 7 | the same, plus an anime glint: the lenses flash and an ivory sparkle appears by the glasses |

## scrum-team: Agile Scrum Team

*"Ships a burndown chart every sprint."* The scrum master is the blue-shirted team member from the portrait: dark skin, short black hair, a lanyard badge. This is the only character who stands, so the module has its own standing body (copied arm helper, long sleeves, darker hands). The station is a kanban board on an easel: TODO, DOING and DONE (one lonely note in DONE), and a "burndown" chart on ivory paper whose red line goes **up**, past the dotted ideal line.

| Frame | What happens |
|---|---|
| 0–1 | idle and in-breath: the amber note sits in TODO and the near hand rests on the hip |
| 2 | grabs the amber note in TODO |
| 3 | carries it (mid-air) |
| 4 | sticks it in DOING, arm fully stretched |
| 5 | carries it back. The loop moves the same note TODO → DOING → TODO forever |
| 6 | mid-standup: a coffee mug at the chest, mouth open, a "…" speech bubble, steam |
| 7 | the sip: mug at the mouth, head tilted back, eyes shut |

The resting note (frames 0, 1, 6 and 7) is drawn after the outline, so it sits flat on the board. The carried note has an outline, so it reads as lifted.

## ai-copilot: AI Coding Copilot

*"Approves its own pull requests."* A boxy robot as in the portrait: a beige CRT head turned toward the viewer, an antenna with a bulb, a box torso with a three-LED chest panel, pipe arms with claw hands, pipe legs and foot blocks. It sits in a copy of the junior dev's cheap chair (it took the junior's seat), and a power cable runs from its back to the floor. The station is a grey lab bench, a monitor showing a PR whose author avatar sits next to one big teal approval tick, a red APPROVED rubber stamp, and a power strip on the floor that the cable runs to.

| Frame | What happens |
|---|---|
| 0 | idle: happy ^ ^ face with a big smile and pink cheeks |
| 1 | the antenna bulb dims and the head and torso rise 1 px |
| 2 | typing, square eyes glancing right at the monitor |
| 3 | typing, blink |
| 4 | typing, eyes further right |
| 5 | typing, happy face |
| 6–7 | a loading spinner replaces the face (a ring of 8 dots, with the bright head moved on 4 steps between frames), hands in the lap, the antenna bulb cyan |

Its wage is 0, so payroll never bounces, but frames 6–7 exist so the sheet has the standard layout.

## Weak spots

- At 1×, the dev-farm video tiles are 4×4 px. They read as "a grid of faces" but not as individual people.
- The senior's flannel plaid is subtle at 1×. Mostly it reads as a dark-red shirt.
- The robot's antenna reaches frame row 0. That is the top of the sheet: 8 px above the station, like the other heads, but 3–4 px taller than the humans.
- The scrum board is the largest flat shape in the row. Its surface is `dusk-3` so it does not glow brighter than the monitors around it.
