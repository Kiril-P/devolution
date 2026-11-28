# Sprites

All sprites are drawn in code (Python + Pillow, pixel by pixel) with the 36-colour Night Shift palette (`art/palette.py`). One exception: Borja's coach portrait (`fx/borja.png`) starts from a generated sheet, like the stage backgrounds; see below.

```
python3 art/sprites/build.py              # everything (also runs art/ui/build.py)
python3 art/sprites/build.py founder cat  # just some modules
```

The build writes PNGs to `frontend/src/assets/`, 6× previews to `art/sprites/previews/*.png`, and 4× animated previews to `art/sprites/previews/*.gif`: `founder`, `desk-life` (founder + cat + steam + zzz together), `intern`, `junior-dev`, `cat`, `cat-walk`, `cat-sit`, `moving-founder`, `fx-steam`, `fx-coin` and `fx-zzz`. `art/ui/previews/stage-1-cat-3x.png` (and `.gif`) shows the walking and sitting cat in the basement.

## Character sheets: 8 frames of 32×48 (256×48)

Files: `founder/sheet.png`, `tiers/intern/sheet.png` and `tiers/junior-dev/sheet.png`. The hips, legs and chair are identical in every frame, so a `steps(n)` animation never jitters.

| Frame | x offset | Role | Suggested timing |
|---|---|---|---|
| 0 | 0 | idle | 500 ms, alternate with frame 1 |
| 1 | 32 | idle, in-breath: shoulders and head up 1 px | 500 ms |
| 2 | 64 | typing 1: near hand lifted, far hand down | 100–130 ms per frame, loop 2→5 |
| 3 | 96 | typing 2: near hand strikes, far hand lifts, head nods 1 px | |
| 4 | 128 | typing 3: near hand lifted and shifted along the keys | |
| 5 | 160 | typing 4: strike and nod | |
| 6 | 192 | slack | 400 ms, alternate with frame 7 |
| 7 | 224 | slack variant | 400 ms |

What each character does:

- **Founder** (from behind, three-quarter view): typing alternates the right hand (2–3 px travel) with the left elbow popping up 2 px. The head nods on the strikes and the screen flickers on the cheek. Slack (6) is leaning back with hands clasped on the back of the head and elbows flared out. Slack (7) is a sigh: shoulders up 1 px and head tilted 1 px.
- **Intern** (side view): the near hand (lit) and the far hand (shadowed, behind the body) alternate on the laptop keys. Slack (6) is the phone held up to the face, thumb low. Slack (7) is the thumb flicking up, the screen changing, a half-blink and a 1 px nod.
- **Junior dev** (side view): the same typing rig on the desk keyboard. Slack (6) is leaning back with hands behind the head (the elbow pokes up behind the head), eyes closed, headphones on, and a cyan ♪ above. Slack (7) nods to the beat and the ♪ moves higher.

CSS: `background: url(sheet.png) 0 0 / 256px 48px` (× scale), with `animation: steps(4)` running over `background-position-x` from `-64px` to `-192px` (× scale) for the typing loop, and `steps(2)` over 0 to -64 for idle, or over -192 to -256 for slack.

## Founder desk: `founder/desk.png` (80×64)

The cat and the mug steam are no longer baked in. The CRT's top face is bare (vent slots and a lamp glint), so the desk also looks finished without the cat.

Placement, in desk pixels (top-left of the other sprite relative to the desk's top-left):

| Sprite | Offset | Notes |
|---|---|---|
| founder `sheet.png` frame | **(12, 16)** | Draw it over the desk. |
| `founder/cat.png` frame | **(33, 0)** | Draw it after the desk. The cat's bottom row sits on the CRT's top face. |
| `fx/steam.png` frame | **(55, 24)** | The bottom row is just above the mug rim (mug at x 56–60, y 36). |
| `fx/zzz.png` frame | **(42, -6)** | Above the cat's head. Extends 6 px above the desk sprite. Show it only while the cat sleeps (frames 0–4). |

## Cat: `founder/cat.png`, 6 frames of 24×16 (144×16)

| Frame | Role |
|---|---|
| 0 | asleep |
| 1 | asleep, in-breath: back up 1 px |
| 2 | tail flick, tip lifts |
| 3 | tail flick, tip higher, curled |
| 4 | ear twitch: the far ear swivels back |
| 5 | wake & stretch: head up, amber eyes open, paws forward |

Suggested script (`desk-life.gif` plays it): alternate 0/1 at about 700 ms, every few seconds play 2-3-2 at 160 ms, now and then 4 for 200 ms, and rarely 5 for about 1.2 s (for example after a big purchase). For readability the body is cat-2, with a dusk rim light from the lamp along the head and back and a dusk-3 closed-eye line.

## Cat on the move: `founder/cat-walk.png` and `founder/cat-sit.png`

The same cat, awake (source: `cat.py`). Both are strips of 24×16 frames, and row 15 is the contact row in every frame: the planted paws when walking, the seat and paws when sitting. To stand the cat on a line at scene row `y`, put the frame's top at `y − 15`. On the floor, put `ui/shadow-person.png` under it first (centred under the feet, top = feet row − 1).

**`cat-walk.png`**, 6 frames (144×16), walking **right**. Mirror it (`transform: scaleX(-1)`) to walk left. Light then comes from the right, which is fine at this size.

| Frame | Role |
|---|---|
| 0 | Near hind leg reaches forward, near front leg pushes back |
| 1 | Legs slide back under the body |
| 2 | Pass: the back rises 1 px, the tail tip sways back |
| 3 | The opposite pair reaches |
| 4 | Slide |
| 5 | Pass: the back rises 1 px, the tail tip sways forward |

Loop it at **110 ms per frame** (660 ms per cycle) and move the sprite **2 scene px per frame** (about 18 px/s). Paws stay put on the ground, so a 2 px/frame glide doesn't skate. Use 1 px/frame (and 150 ms) for a slow prowl. The amber eyes look ahead.

**`cat-sit.png`**, 4 frames (96×16), sitting upright and facing the viewer at 3/4, the same head as the wake frame of `cat.png`.

| Frame | Role |
|---|---|
| 0 | Sit: the tail rests along the floor to the right, tip up |
| 1 | Tail swish: the tail sweeps up and curls |
| 2 | Slow blink: eyes closed (dusk-3 lines) |
| 3 | Tail swish the other way: wrapped round the front paws |

Suggested script (`cat-sit.gif`): hold 0 for about 900 ms, flick to 1 or 3 for 220 ms, back to 0, and now and then 2 for 450 ms (a slow blink: cats do it to say they trust you). The body spans x 3–17 and the tail reaches x 21 in frame 1.

To sit the cat on a prop, put the bottom row on the prop's top surface. On the founder desk it goes where the sleeping cat lies, at **desk (33, 0)**: the CRT's top face. Don't draw `cat.png` at the same time.

## Moving day: `fx/moving-founder.png` and `fx/moving-boxes.png` (source: `moving.py`)

**`moving-founder.png`**, 8 frames of 32×48 (256×48): the founder from the side, walking **right** with an open cardboard box. The cat's head (the awake head from `cat.png`) and two paws hang over the rim. It's the same founder as `sheet.png`: messy brown hair, wine hoodie with a lighter hood on the back, now with dark jeans and dark shoes. The soles stand on **row 47** in every frame.

| Frame | Role | Body bob |
|---|---|---|
| 0 | Contact: near heel strikes ahead | 0 |
| 1 | Down: weight on the near leg | +1 (down) |
| 2 | Pass | 0 |
| 3 | Up: pushing off. The cat blinks | −1 (up) |
| 4 | Contact: far leg ahead | 0 |
| 5 | Down | +1 |
| 6 | Pass. The cat's far ear swivels back | 0 |
| 7 | Up | −1 |

Loop it at **110 ms per frame** and move about **2 scene px per frame**. Mirror it to walk left. The box reaches x 30 (outline at 31), and the founder's back is at x ~6.

**`moving-boxes.png`**, 48×32, one frame: a stack of four taped cartons in amber cardboard, lit from the top-left, with marker labels **MISC** and **CAT** (top row, the CAT box has air holes in its lid) and **CODE** and **DO NOT OPEN** (bottom row, the warning in wine-2). The bottom row is the floor line. Put `ui/shadow-desk.png` (56×6) under it, centred: shadow at (−4, 28), so its vertical centre is on the bottom row.

## Stations: `tiers/<tier>/station.png` (48×40)

The station is unchanged. The sheet frame goes at station **(0, -8)**: both share the left edge and the bottom edge.

## FX: `fx/`, horizontal strips

| File | Frames | Use |
|---|---|---|
| `steam.png` | 6 × 8×12 | Looping mug steam, about 120 ms per frame. The puffs rise 2 px per frame and lean right, away from the CRT. No outline. |
| `code-particle.png` | 8 × 8×8 | Click-burst glyphs, not an animation: pick a random frame per particle. In order: `;` `{` `}` `0` `1` `<` `>` `#`. Cyan with a night-0 outline. |
| `coin.png` | 6 × 8×8 | Coin spin loop, about 90 ms per frame. Face widths 6→4→2→1→2→4. |
| `zzz.png` | 4 × 8×8 | A z rising and growing, then dissolving, about 350 ms per frame. No outline. |

## Portraits

`portraits/*.png` (from `portraits.py`) are unchanged in this pass.

## Borja's coach portrait: `fx/borja.png`, 4 frames of 48×48 (192×48)

The professor's head-and-shoulders portrait for the tutorial box (`frontend/src/components/Coach.tsx`). Like the stages, it starts from an image-model sheet kept in the repo (`borja/source-a.png`, prompt in `borja/prompts.md`, attempt 2) and everything after is scripted:

```
python3 art/sprites/borja/snap.py      # writes frontend/src/assets/fx/borja.png (sheet A)
python3 art/sprites/borja/snap.py b    # preview of sheet B (glasses, lanyard) only
```

The script keys out the magenta, finds the model's own pixel grid per axis (the sheets come back stretched sideways, so its pixels aren't square), takes each cell's most common palette colour, drops the model's outline along the cut-off bottom, and locks the body to frame 0 so only the face and the hand move. Previews go to `borja/previews/` (not committed).

| Frame | Role |
|---|---|
| 0 | idle: mouth shut, smug half-smile |
| 1 | talking: mouth open, brow up (alternates with 0 while a line types out) |
| 2 | lecturing: finger raised |
| 3 | pointing a red marker at the step he wants done |

Sheet B (round glasses, chalk dust, a lanyard) was the more "teacher" variation, but its thin glasses turn into dark smudges at 48 px, so sheet A is the one in the game.
