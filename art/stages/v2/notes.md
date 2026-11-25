# Basement v2 integration

Use a 480×270 native canvas with nearest-neighbor scaling. Stacking order runs from top to bottom in this table, starting with the back of the room.

| File or sprite | Size | Top-left | Compositing |
| --- | --- | --- | --- |
| `1.png` | 480×270 | (0, 0) | Ambient RGB background |
| `1-window-rain.png` | 316×33 strip, 4 frames of 79×33 | (73, 65) | Normal alpha, frames at strip x = 0, 79, 158, 237 |
| `1-light.png` | 480×270 | (0, 0) | Screen blend within the scene |
| Founder desk | 80×64 | (200, 172) | Normal alpha |
| Founder sheet, first frame | 32×48 | (212, 188) | Normal alpha |
| `1-fg.png` | 480×270 | (0, 0) | Normal alpha, stair rail and crate in front of sprites |

The composite preview uses the first rain frame and the first founder frame. The sprite's painted lamp and CRT highlights supply the light on the founder and furniture. Screen-blend the light onto the room before drawing them.

Run `python3 art/stages/snap.py --stage 1` from the repo root with Pillow to rebuild all four stage assets and the nearest-neighbor 3× previews. The input is `1-raw.png` in this directory. The script aligns the floor at y≈178, selects dominant palette colors in each native pixel, removes isolated flecks, and repaints prop accents and the whiteboard.
