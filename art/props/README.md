# Upgrade props

Everything a purchase adds to the room: the props for each upgrade, the wall TV for remote staff, the 10×10 TV faces and the purchase sparkle. `CONTRACT.md` is the spec. This file covers what was drawn, the frames and the offsets.

```
python3 art/props/build.py
```

The build draws every sprite pixel by pixel with the Night Shift palette (`art/palette.py`). It reuses the `Canvas` from `art/sprites/pix.py` (imported, not changed). It writes:

- `frontend/src/assets/props/*.png`, `props/faces/*.png` and `props/props.json`
- previews in `art/props/previews/`

It fails if any pixel is off-palette or has partial alpha, or if a strip's size doesn't match its manifest entry.

| Source | Draws |
|---|---|
| `room.py` | `tv`, `tv-idle`, `invoice`, `calendar`, `neon`, `ci-lamp`, `rack` |
| `desk.py` | `mech-keyboard`, `second-monitor`, `standing-desk`, `payroll-software` (desk offsets live here) |
| `overlays.py` | `slack-huddles`, `zoom-license` (TV), `stack-overflow` (junior-dev station), `sparkle` |
| `faces.py` | `faces/<tier>.png` × 11, `faces/large/<tier>.png` × 11, `faces/grain.png` |
| `common.py` | paths, the 3×5 pixel font |
| `build.py` | the manifest, checks, previews |

## Files

All animated sprites are horizontal strips of equal frames. In the manifest, `w`/`h` are the size of one frame and `ms` is the time per frame. Every strip loops.

### Room props (fixed size, placed at `ROOM_PROP_SPOTS`)

| File | Frame | Frames × ms | What |
|---|---|---|---|
| `tv.png` | 56×36 | 1 | Wall TV: webcam with its red light on, button column, power LED, cable dangling from the chin. **Screen: x 5, y 5, 45×23.** The 4×2 tiles go at screen + (1 + col·11, 1 + row·11), so the tile grid starts at (6, 6). The empty glass is night-0 with a faint glare. The bottom 4 rows (y 32–35) are only the cable. |
| `tv-idle.png` | 45×23 | 4 × 400 | Screensaver, drawn at the screen's x/y: an "AFK" badge bouncing top-left → bottom → top-right → bottom, with a new colour on every bounce. |
| `invoice.png` | 20×24 | 1 | Framed first invoice on a nail. The logo is the cat, in corporate amber. The total is "$1", double-underlined in red. |
| `calendar.png` | 20×24 | 1 | Wall calendar with spiral rings and a tiny palm tree in the header. Every Friday has a red X. The month ends on a Wednesday and the corner is dog-eared. |
| `neon.png` | 56×16 | 4 × 250 | "BILLABLE" in red tubes on a dark board. The last E's bottom tube is long dead, so it always reads BILLABLF. Frames: lit, lit (hotter highlights), flicker (ABLE goes out and a spark pops, leaving only **BILL**), lit (the second L still dim). |
| `ci-lamp.png` | 12×24 | 6 × 700 | Stack light on a wall bracket. Script: red, red, amber (building), green, red, red. Green lasts 700 ms out of 4.2 s. The lit lens throws little light rays sideways. |
| `rack.png` | 28×56 | 4 × 300 | Server rack. The bottom row is the floor line (casters at y 52–54). It holds a patch panel, a switch, three 2U servers, a UPS, a brass ship's-wheel sticker, a sticky note and cable spaghetti spilling out the right post. 17 LEDs blink on their own 4-frame patterns, so they never sync. One red LED is always on. |

### Desk props (anchor `desk`, offsets from `founder/desk.png`'s top-left)

All four use `layer: "under"`: they draw after the desk and before the founder. None of them reaches the founder (x 12–43) or the CRT screen (x 33–50, y 19–32), so the order only matters against the founder's chair and hands.

| File | Frame | Frames × ms | Offset | What |
|---|---|---|---|---|
| `mech-keyboard.png` | 25×8 | 4 × 200 | (31, 38) | Chunky dark board with two rows of tall caps, an amber Esc and a cyan Enter. It fully covers the old beige keyboard (x 31–50, y 41–44). Its bottom row is an RGB under-glow on the desk's front lip that slides 2 px per frame (red → amber → teal → cyan). The founder's hands land on its left half. |
| `second-monitor.png` | 26×29 | 3 × 450 | (53, 13) | Flat screen right of the CRT, over the CRT's side face, with a "?" sticky note. Code scrolls up 2 lines per frame, and one line in the loop is red. **It covers the mug, so the strip includes a pixel-exact copy of the mug in front of the monitor's foot.** The mug stays where it was, so **steam stays at (55, 24); just draw the steam after the desk props** (it already draws after the founder). |
| `standing-desk.png` | 72×21 | 2 × 1200 | (3, 43) | Telescopic steel legs over both wooden legs (wide upper tube, narrow lower tube, T foot). A height display hangs off the right corner (desk x 63–72, y 43–49) and reads **72**, then **73**: you stand, briefly. |
| `payroll-software.png` | 20×24 | 4 × 160 | (-16, 40) | Dot-matrix printer on the floor left of the desk (desk x -16 to 3; its bottom row is the desk's bottom row, the floor). Green-bar paper with tractor holes feeds up 2 px per frame and is printed with "$" and amounts. The head moves along the slot, the LED blinks, and a folded pile of paycheques sits on the floor. |

The desk props stay inside the desk sprite's 80 px width, except the printer, which reaches 16 px left. With the current `LAYOUT`, the nearest station on the left is 2 px away on stages 4 and 5 (ai-copilot slot 2 ends at x 294 and the printer starts at 296) and 34 px away on stage 3.

### TV overlays (anchor `tv`, offsets from `tv.png`'s top-left)

| File | Frame | Frames × ms | Offset | What |
|---|---|---|---|---|
| `slack-huddles.png` | 14×22 | 2 × 500 | (48, -5) | A headset slung over the TV's top-right corner. The front cup sits on the right bezel (TV x 50–54), clear of the tile grid. The band goes over the corner and the back cup peeks out past the right edge. A mic boom runs down the bezel. The teal "speaking" LED on the cup blinks. It reaches 5 px above the TV and 6 px right of it. The green speaking ring on the tiles is code (teal, 1 px, around the tile; preview `tv-6x.png`). |
| `zoom-license.png` | 18×21 | 1 | (-6, -16) | A ring light on a short gooseneck, clamped to the top-left bezel. The ring is ivory and amber-4 with LED dots, lit from its own top-left. It reaches 16 px above the TV and 6 px left of it. It never covers the screen. |

Draw TV overlays after the tiles, so the headset sits on top of the bezel and the outline on its left edge (TV x 49) falls in the 1 px screen margin, never on a tile.

### Station overlay (anchor `station:junior-dev`)

| File | Frame | Offset | What |
|---|---|---|---|
| `stack-overflow.png` | 9×9 | (29, 4) | Replaces the junior dev's monitor glass (station x 29–37, y 4–12) with a browser: orange tab, orange page header, a question line and the accepted answer with a teal tick. It doesn't touch the bezel or the sticky note. Draw it over `station.png`. The sheet frame (station (0, -8)) doesn't overlap the screen, so the order against the character doesn't matter. |

### Sparkle

`sparkle.png`: 16×16, 6 × 70 ms, **not looping in use**: play it once (420 ms) centred on the new thing. The frames are spark → star → full burst (with cyan motes) → thin arms with flying motes → twinkle → fading motes. It has no outline, like the other FX.

### Faces (`faces/<tier>.png`, 10×10, opaque)

Each face is a full video tile with its own background (the person's room), so the code just blits it.

| Tier | Read at 1× |
|---|---|
| intern | Red cap, freckles, big grin, teal shirt |
| junior-dev | Messy black hair, "oh no" open mouth, dusk hoodie with strings |
| dev-farm | Four 5×5 feeds in one tile (teal, wine, amber, navy). The grey-haired one is asleep, with a z. |
| senior-10x | Top-knot, cyan shades, enormous ginger beard, plaid |
| scrum-team | Three heads in front of a sticky-note board |
| ai-copilot | Beige monitor head with a happy cyan face and an antenna |
| agent-swarm | One bright robot with dark copies behind it |
| quantum-farm | A server cabinet staring into the webcam |
| alien | Green face, big slanted eyes, hood, suit with a red heart |
| singularity | The amber eye with a cyan halo and orbit specks |
| mike | Bald, halo, content |

`faces/grain.png` (10×10) is 24 opaque specks out of 100 (night-1, dusk-3, beige-1), plus a darker scan row at y 6. The rest is transparent. Draw it over every tile until Zoom Pro is bought. It is still static: shifting it by 1 px every few hundred ms (or flipping it) would make it crawl.

### Large faces (`faces/large/<tier>.png`, 21×21, opaque)

Use these when only one or two people are on the call. Each is a 1:1 crop of the tier's roster portrait (`portraits/<tier>.png`, drawn by `art/sprites/portraits.py`), so colours and features match exactly and every pixel reads at 1×. The crop windows are in `faces.LARGE_CROP`. Dev-farm is rebuilt as a 2×2 grid of 10×10 crops of the portrait's four call tiles (talking with a teal active-speaker frame, frozen mid-sneeze, muted, asleep) on the cat-2 bezel, with a 1 px gap.

Placement on the TV screen (x 5, y 5, 45×23):

- **Two people:** at screen + **(1, 1)** and screen + **(23, 1)**, which is TV (6, 6) and (28, 6). The two tiles and the 1 px gap fill the 43×21 tile area.
- **One person:** centred, at screen + **(12, 1)**, which is TV (17, 6).
- **Three or more:** switch to the 10×10 grid.

The speaking ring (teal, 1 px around the tile) works the same way. `faces/grain.png` is 10×10, so to keep the pre-Zoom grain on a large tile, tile it 3×3 and clip it to 21×21, or draw it at (0, 0), (11, 0), (0, 11) and (11, 11). Previews: `faces-large-6x.png` (all 11 large faces over their 10×10 versions, and the TV with one and two large tiles) and `faces-large-1x.png` / `-2x.png` (real size).

## Previews (`art/props/previews/`)

- `sheet-6x.png`: every strip (all frames) and every face.
- `desk-4x.png`: the founder desk before and after all four desk props. `desk-4x.gif` shows them animated with the founder typing.
- `tv-6x.png`: the idle screensaver; 8 grainy tiles; 8 crisp tiles with a speaking ring, the headset and the ring light.
- `station-6x.png`: the junior-dev station before and after the Stack Overflow tab.
- `stage-1-3x.png`, `stage-2-3x.png`: each stage with its light layer (screen blend), room props at their `ROOM_PROP_SPOTS`, TV tiles, the stage-appropriate desk props and a sparkle on the invoice.
- `real-1x.png`, `real-2x.png`: everything at real size, to check readability.
- `faces-large-6x.png`, `faces-large-1x.png`, `faces-large-2x.png`: the 21×21 faces (see above).
- One GIF per animated strip (`neon`, `ci-lamp`, `rack`, `mech-keyboard`, `second-monitor`, `standing-desk`, `payroll-software`, `slack-huddles`, `sparkle`, `tv-idle`).
