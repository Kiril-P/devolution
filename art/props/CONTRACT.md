# Upgrade props: contract between the art and the scene code

Every upgrade, every hire and every stage you buy changes the room. This file says what each purchase shows and where it goes. The code side is `frontend/src/scene/` (`layout.ts`, `Scene.tsx`, `props.ts`). The art side is `art/props/*.py`, which writes `frontend/src/assets/props/`.

Rules from `art/sprites/README.md` and `art/ui/README.md` apply: native pixels at 1×, only the Night Shift palette (`art/palette.py`), lit from the top-left (the founder's lamp), a 1 px dark outline where a shape meets a lighter background, and no anti-aliasing. Animated sprites are horizontal strips of equal frames.

## What each purchase shows

| Purchase | Stage | What changes in the scene | Kind |
|---|---|---|---|
| Hire, any tier, working **remotely** (stage < home stage) | 1+ | One more video tile of that tier's face on the TV. Past 8 tiles, the last tile turns into "+N". | TV tiles (code) |
| Hire, any tier, **at a desk** (stage ≥ home stage) | 2+ | One more station with that person. Past the row's slots, a "+N" tag above the row. | Stations (existing) |
| Any hire or upgrade, the moment it is bought | all | The new thing drops in with a sparkle (`props/sparkle.png`). | Code + `props/sparkle.png` |
| Mechanical Keyboard | 1+ | Founder's keyboard becomes a chunky mech board with an RGB under-glow cycle. | Desk prop |
| Invoice Template | 1+ | Framed first invoice with a little logo on the wall. | Room prop `invoice` |
| Second Monitor | 2+ | A second screen on the founder's desk, scrolling code. | Desk prop |
| Slack Huddles | 2+ | Headset bar under the TV; video tiles get a green "speaking" ring that hops between people. | TV overlay + code |
| Stack Overflow Tab | 2+ | An orange browser tab on every junior dev's screen (stations), and an orange corner on junior tiles. | Station overlay + code |
| Standing Desk | 3+ | The founder's desk gets telescopic legs and a little height display. | Desk prop |
| Payroll Software | 3+ | A dot-matrix printer by the desk printing paycheques. | Desk prop |
| Zoom Pro Licence | 3+ | A ring light clamped on the TV; tiles go from grainy to crisp. | TV overlay + code |
| CI Pipeline | 3+ | Build status light on the wall: red, then green, then red. | Room prop `ci-lamp` |
| Hourly Rates | 4+ | "BILLABLE" neon sign, flickering. | Room prop `neon` |
| Kubernetes | 4+ | Server rack with blinking LEDs and a ship's-wheel sticker. | Room prop `rack` |
| Four-Day Week | 5 | Wall calendar, every Friday crossed out. | Room prop `calendar` |
| Expand to a stage | — | A new room (`stages/N.png`, `N-light.png`, `N-fg.png`). | Stage art |

No brand logos: no Slack, Zoom, Stack Overflow or Kubernetes marks. Use generic shapes (headset, ring light, orange tab, ship's wheel).

## Room props: fixed sizes, spots per stage

Sizes and spots are in `frontend/src/scene/layout.ts` (`ROOM_PROP_SIZE`, `ROOM_PROP_SPOTS`). Guides showing every station, the founder desk and the prop spots are in `art/stages/guides/stage-N.png`.

| Prop | Size | Notes |
|---|---|---|
| `tv` | 56×36 | Wall-mounted TV. The screen area is listed in the manifest; the code draws tiles in it. Also draw `tv-idle.png`, a screen-only strip that shows when nobody is remote (a screensaver: a bouncing logo or a sleeping cat). |
| `invoice` | 20×24 | Hangs on the wall. |
| `calendar` | 20×24 | Hangs on the wall. |
| `neon` | 56×16 | Animated: lit, lit, flicker, lit. |
| `ci-lamp` | 12×24 | Animated: red for a while, green for a while, back to red. |
| `rack` | 28×56 | Stands on the floor; its bottom row is the floor line. Animated LEDs. |

## Desk props, TV overlays and station overlays: offsets chosen by the artist

These line up with sprites that already exist, so the artist picks the offsets and writes them to the manifest.

- **Desk props** are relative to the founder desk sprite's top-left (`founder/desk.png`, 80×64; founder sheet frame at (12, 16), cat at (33, 0), mug steam at (55, 24)). They may reach outside the 80×64 box, by up to 24 px left or right. `layer: "under"` draws between the desk and the founder; `"over"` draws over the founder and under the cat.
- **TV overlays** are relative to the TV's top-left.
- **Station overlays** are relative to a station's top-left (`tiers/<tier>/station.png`, 48×40).

## Faces for the TV

`props/faces/<tier>.png`: 10×10 head-and-shoulders for each of the 11 tiers (ids in `frontend/src/game/defaults.ts`), readable at that size and matching the portraits (`portraits/<tier>.png`) in colours and key features. Also `props/faces/grain.png` (10×10, partly transparent): the grainy webcam overlay shown before Zoom is bought.

## Manifest: `frontend/src/assets/props/props.json`

```json
{
  "mech-keyboard":   { "file": "mech-keyboard.png", "w": 20, "h": 6, "frames": 4, "ms": 200, "anchor": "desk", "x": 38, "y": 40, "layer": "under" },
  "second-monitor":  { "file": "second-monitor.png", "w": 24, "h": 26, "frames": 3, "ms": 300, "anchor": "desk", "x": 60, "y": 16, "layer": "over" },
  "standing-desk":   { "...": "anchor desk" },
  "payroll-software":{ "...": "anchor desk" },
  "slack-huddles":   { "...": "anchor tv" },
  "zoom-license":    { "...": "anchor tv" },
  "stack-overflow":  { "...": "anchor station:junior-dev" },
  "invoice-template":{ "file": "invoice.png",  "w": 20, "h": 24, "frames": 1, "anchor": "room", "room": "invoice" },
  "ci-pipeline":     { "file": "ci-lamp.png",  "w": 12, "h": 24, "frames": 6, "ms": 700, "anchor": "room", "room": "ci-lamp" },
  "hourly-rates":    { "file": "neon.png",     "w": 56, "h": 16, "frames": 4, "ms": 250, "anchor": "room", "room": "neon" },
  "kubernetes":      { "file": "rack.png",     "w": 28, "h": 56, "frames": 4, "ms": 300, "anchor": "room", "room": "rack" },
  "four-day-week":   { "file": "calendar.png", "w": 20, "h": 24, "frames": 1, "anchor": "room", "room": "calendar" },
  "tv":              { "file": "tv.png", "w": 56, "h": 36, "frames": 1, "anchor": "room", "room": "tv",
                       "screen": { "x": 4, "y": 4, "w": 45, "h": 23 }, "idle": { "file": "tv-idle.png", "frames": 4, "ms": 400 } },
  "sparkle":         { "file": "sparkle.png", "w": 16, "h": 16, "frames": 6, "ms": 70 }
}
```

`w` and `h` are one frame. `ms` is the time per frame; the strip loops. The values above are examples except for room-prop sizes, which are fixed. Tiles are 10×10 with a 1 px gap, so lay the screen out as whole tiles: 4 columns × 2 rows needs 43×21 inside the bezel.
