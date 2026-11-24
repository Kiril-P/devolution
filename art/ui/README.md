# Pixel UI kit

Retro "operating system" windows that look like the founder's CRT desktop has leaked onto the screen. Every colour comes from `art/palette.py`. Everything is drawn at 1×. Render it at the **same integer scale as the scene** (2× or 3×, call it `--s`) with `image-rendering: pixelated`, so one art pixel equals one scene pixel.

Regenerate with `python3 art/ui/build.py`. `python3 art/sprites/build.py` also runs it. The build checks that every 9-slice edge strip is uniform, so stretching never smears detail.

Files are in `frontend/src/assets/ui/`. Source is in `art/ui/kit.py` (frames) and `art/ui/icons.py`. The previews are `art/ui/previews/kit.png` (a 3× mock-up of the whole game screen: the basement scene with the HUD, windows, cards, tooltip, banner and taskbar on top, and all text set in the Devo bitmap fonts) and `frames.png` (6× close-ups of every frame). The newer pieces have their own previews: `frames-scene.png` (6× close-ups of the bubble, its tail, the milestone banner and the sound icons), `scene-mock-4x.png` (bubbles with text, the milestone banner next to the alarm banner, the sound icons) and `stage-1-cat-3x.png` / `.gif` (stage 1 with its light layers, the cat sitting on the CRT saying "YOU'RE ON MUTE" and a second cat walking on the rug).

## 9-slice frames

Insets are in art pixels, in CSS `border-image-slice` order: **top right bottom left**.

| File | Size | Slice (t r b l) | Notes |
|---|---|---|---|
| `window.png` | 32×32 | 14 7 7 5 | Unfocused window. Cyan-1 rule under the title bar. |
| `window-active.png` | 32×32 | 14 7 7 5 | Focused window. Brighter bar, amber-3 rule. |
| `panel.png` | 8×8 | 2 2 2 2 | Sunken card for the rows inside a window (roster, upgrades). |
| `button.png` | 16×16 | 4 3 5 3 | Amber "buy" button. |
| `button-hover.png` | 16×16 | 4 3 5 3 | Brighter face, ivory lip. |
| `button-pressed.png` | 16×16 | 4 3 5 3 | The cap sinks **2 px**: move the label down `2 × --s`. |
| `button-disabled.png` | 16×16 | 4 3 5 3 | Navy, no glow. |
| `button-code.png` | 32×32 | 7 5 10 6 | WRITE CODE keycap (cyan, mechanical key). |
| `button-code-hover.png` | 32×32 | 7 5 10 6 | Bright face, ivory rim. |
| `button-code-pressed.png` | 32×32 | 7 5 10 6 | The cap sinks **3 px**: move the label down `3 × --s`. |
| `badge-supervised.png` | 9×9 | 3 3 3 3 | Teal pill. |
| `badge-remote.png` | 9×9 | 3 3 3 3 | Amber pill. |
| `badge-quiet.png` | 9×9 | 3 3 3 3 | Wine pill. |
| `tab.png` | 16×14 | 5 3 2 3 | Inactive tab. 2 px shorter (transparent on top) and closed at the bottom. |
| `tab-active.png` | 16×14 | 5 3 2 3 | Amber top stripe. The bottom is open: it flows into the window body (night-1). |

Usage (scale `--s` = 2 or 3):

```css
.window {
  border-style: solid;
  border-width: calc(14px * var(--s)) calc(7px * var(--s)) calc(7px * var(--s)) calc(5px * var(--s));
  border-image: url(ui/window.png) 14 7 7 5 fill / auto stretch;
  image-rendering: pixelated;
}
```

`fill` paints the flat night-1 body. The middle of every frame is one flat colour, so `stretch` and `repeat` give the same result.

### Window anatomy (art px, from the top-left of the image)

- Row 0 is the outline (night-0) and row 1 is the light bevel.
- **Rows 2–11 are the title bar (10 px).** Put the title text there: left edge at x = 6, a 5–8 px pixel font, vertically centred around row 6. Use amber-4 text when focused and night-5 when unfocused.
- Row 12 is the accent rule and row 13 is the inner shadow. **The body starts at row 14.**
- Left side: outline, bevel, 2 px face, then the body from x = 4. Right and bottom sides: 1 px inner lit edge, 2 px face, dusk-0 bevel, outline, then a **2 px hard drop shadow** (night-0). The shadow is why the right and bottom slices are 2 px wider than the left one. The window's visible box ends 2 px before the image edge.
- Title-bar lights: `window-lights.png` (focused) and `window-lights-off.png` (unfocused), 13×5. They are decorative, not buttons. Place them absolutely with their top at row 4 and their right edge 10 px in from the image's right edge (2 px shadow + 1 px outline + 1 px bevel + 6 px of title bar).

### Text colours

| Surface | Text colour |
|---|---|
| Amber button | amber-0 (`#5a2e1e`) |
| Disabled button | night-4 |
| Keycap | night-0, with the sub-label ("Space") in cyan-0 |
| Supervised badge | cyan-3 |
| Remote badge | amber-4 |
| Quiet badge | wine-3 |
| Active tab | amber-4 |
| Inactive tab | night-5 |

The active tab's text sits from row 5 down. On an inactive tab it sits 1 px lower, because the tab is shorter.

## HUD, cards, tooltip, taskbar, banner (kit v2)

Same rules as above: insets in art pixels, top right bottom left, `fill`, scale with `--px`. Every edge strip is uniform, so `stretch` never smears. Set all text in the Devo fonts (`art/fonts/README.md`): Label for capitals, Body for sentences, Digits for counters.

| File | Size | Slice (t r b l) | Notes |
|---|---|---|---|
| `hud.png` | 32×16 | 3 5 6 3 | Top status strip. Outline, lit night-4 bevel and night-3 lip, night-2 body with a night-1 foot shade, an amber-2 light strip (amber-1 ends, amber-0 glow under it) just above the bottom outline, and the windows' 2 px hard drop shadow. The visible bar ends 2 px before the image's right and bottom edges. Content goes in the middle (rows 3 to H−7). |
| `hud-well.png` | 6×6 | 1 1 1 1 | Sunken LCD well for the LoC and cash numbers: flat night-0 glass, lit night-4 lip along the bottom, night-3 on the right. Digits font (9 px numerals): 14 px is a good well height (well top + 3 = em-box top). Also used for the taskbar clock. |
| `card.png` | 12×12 | 2 2 3 2 | Raised roster or upgrade card: night-3 face, night-5 top edge, night-4 left edge, night-2 lower edges, 1 px hard shadow below (so the visible card ends 1 px above the image bottom). |
| `card-hover.png` | 12×12 | 2 2 3 2 | Amber-3 top edge, amber-1 left edge, night-4 face. Same layout, so nothing moves. |
| `card-locked.png` | 14×14 | 4 4 5 4 | Locked plate: cat-2 face, dusk rim, a 2×2 rivet in each corner. Darker and desaturated. Pad content at least 4 px from the left and top so it clears the rivets. |
| `tooltip.png` | 6×6 | 2 2 2 2 | Night-0 bubble with an amber rim (amber-3 top, amber-2 sides and bottom) and a night-0 outline that shows only on light ground. With Body text, pad 3 px on the sides and 2 px top and bottom (bubble height 15 = 2 + 2 + line-height 12 − 1 … use 15 or 16). |
| `tooltip-tail.png` | 5×4 | — | Pointer for the bottom edge. Place its top row on the bubble's **rim row** (top = bubble bottom − 2 px) at any x from 2 px in, so the bubble flows into it. It sticks out 2 px below the bubble. |
| `taskbar.png` | 8×8 | 3 2 1 2 | Bottom taskbar: outline, lit night-4 top edge, night-3 lip, night-2 body. Sits flush on the bottom of the screen. 17 px tall fits 13 px buttons. |
| `taskbar-button.png` | 10×10 | 2 2 3 2 | Raised night-3 button. |
| `taskbar-button-hover.png` | 10×10 | 2 2 3 2 | Night-4 face, night-5 bevel. |
| `taskbar-button-active.png` | 10×10 | 2 2 3 2 | Sunken (night-0 inner shadow, night-1 face) with an amber-2 indicator line along the bottom. **Move the label 1 px down.** |
| `button-small.png` | 12×12 | 3 2 4 2 | Small navy button for minor actions ("Lay off"). 2 px front edge. 12 px tall fits one line of Label text (capitals start 3 px below the top). |
| `button-small-hover.png` | 12×12 | 3 2 4 2 | Night-5 face, dusk-3 lip. |
| `button-small-pressed.png` | 12×12 | 3 2 4 2 | The cap sinks **1 px**: move the label 1 px down. |
| `banner-quiet.png` | 26×22 | 7 9 9 7 | "Payroll bounced" alarm: wine-1 plate, red lit lip, wine-3/wine-2 rims, hazard-tape wedges (amber-3 and night-0) in all four inside corners, 2 px hard drop shadow. The wedges sit in the corner slices, so any size works (minimum 16×16 visible). Two lines (Label title + Body sentence) fit in 30 px. |
| `banner-hazard.png` | 8×6 | tile | Hazard tape with 2 px stripes, for `background: url(ui/banner-hazard.png) repeat-x left top / calc(8 * var(--px)) calc(6 * var(--px))`. Start it at a whole pixel and let the right end clip. |
| `stage-pip.png` | 16×16 | — | Stage still to come: night-3 ring, night-1 inside. The 12×12 `icons/stage-N.png` goes at **(2, 2)**. |
| `stage-pip-active.png` | 16×16 | — | Current stage: amber-3 ring (amber-4 lit, amber-1 shade), night-3 inside. |
| `stage-pip-done.png` | 16×16 | — | Stage reached: cyan-2 ring (cyan-3 lit, cyan-0 shade), night-2 inside. |

| `banner-milestone.png` | 26×22 | 7 9 9 7 | Milestone banner, the celebratory twin of `banner-quiet`: a gold frame (amber-4 lit lip, amber-3 left rim, amber-2 inner band, amber-1 right and bottom rims, amber-0 inner shade) around an amber-1 plate, a lit four-point star (ivory core, amber-4 arms, amber-2 glint) in each inside corner, and the 2 px hard drop shadow. The stars sit in the corner slices, so any size works (minimum 16×16 visible). Lay out text exactly like `banner-quiet`: a Label title (1 px tracking) with its capitals 7 px below the top and a Body sentence with its capitals 14 px below the top, both centred on the visible plate (width − 2). 30 px tall fits both. |

Stage path: put the pips 11 px apart and join them with a 2 px line at pip rows 8–9 (top row cyan-2 between reached stages, night-4 otherwise; bottom row night-0).

### Scene speech bubble

`bubble.png` (7×7, slice **3 3 3 3**) and `bubble-tail.png` (5×4) are drawn at **scene** scale. They live in the 480×270 scene, not the UI layer, so one art pixel is one scene pixel. The bubble has ivory paper, a 1 px beige-2 shadow edge inside the bottom and right (lit from the top-left), a 1 px night-0 outline and 1 px rounded corners.

Text: Devo Label (5 px capitals) in **night-1**, `font-size` = 8 × scale and **line-height = 8 × scale** (not 10). With `border-width: 3` and `padding: 0 1px` (both × scale), you get 3 px of paper above the capitals, 3 px of paper plus the shadow edge below, 3 px on the left and 3 px plus the shadow edge on the right. One line is 14 px tall. The width is the text's advance (including the font's trailing 1 px gap) + 8.

```css
.bubble {
  border-style: solid;
  border-width: calc(3px * var(--s));
  border-image: url(ui/bubble.png) 3 fill / auto stretch;
  padding: 0 calc(1px * var(--s));
  font: calc(8px * var(--s)) / calc(8px * var(--s)) "Devo Label";
  color: var(--night-1);
  image-rendering: pixelated;
}
```

The tail points **down-left**. Place its top row on the bubble's **bottom outline row** (tail top = bubble top + height − 1), at any x from 1 to width − 6. It opens the outline, and the shadow edge runs on into it. Its tip is the tail's bottom-left pixel, 3 px below the bubble, so put the tail's left edge right above the speaker's head (in the stage-1 preview, the tip is 1 px above the sitting cat's ear). Mirror both for a down-right tail. On a two-line bubble use line-height 10 (the second line's capitals start 10 px below the first's).

### Contact shadows

`shadow-desk.png` (56×6) and `shadow-person.png` (24×4) are night-0 ovals in three hard alpha steps (core 170, middle 120, rim 70), with a checker-dithered outer rim. They are the only UI art with partial alpha. Draw them **before** (under) the sprite at the same scale, with the shadow's vertical centre on the sprite's bottom row (founder desk at x, y: shadow at x + 6, y + 60; pouf or person: centred under the feet, top = feet row − 1). They darken whatever floor is under them, so they work on every stage.

### Text colours (v2)

| Surface | Text colour |
|---|---|
| HUD title ("DEVOLUTION", Label with 1 px tracking) | amber-3 |
| HUD well: LoC | cyan-3 |
| HUD well: cash | amber-4 |
| HUD rates (Body) | cyan-3 for LoC/s, teal for $/s, red for a negative rate |
| Card name / count / rate | ivory / amber-3 / cyan-3 (same on hover) |
| Locked card | beige-1 for the name, dusk-3 for the hint |
| Tooltip | ivory, amber-4 for numbers |
| Taskbar button | beige-2 (normal), ivory (hover), amber-4 (active) |
| Small button | ivory |
| Alarm banner | amber-4 title, ivory sentence |
| Milestone banner | amber-4 title, ivory sentence |
| Scene speech bubble | night-1 (Label) |
| Taskbar clock well | beige-2 |

## Icons, 12×12 (`ui/icons/`)

Every icon has a 1 px cat-0 outline and is lit from the top-left.

`loc` (braces and cursor), `cash` (coin with $), `sound` (speaker with two cyan waves), `sound-off` (the same speaker with a red X), `rate` (up arrow), `lock`, `desk`, `wage` (coin with a red minus tag), `stage-1` (basement bulb), `stage-2` (garage), `stage-3` (coworking glass front), `stage-4` (campus tower and flag), `stage-5` (orbital ringed planet), `cat`, `coffee`, `warning`, `settings` (gear), `stats` (bars), `roster` (person), `upgrades` (wrench), `hardware` (chip), `management` (necktie), `tech` (flask).

Show them at the scene scale (24 px at 2×, 36 px at 3×). Never show them at 1.5× or any other fractional scale.

## Cursors (16×16)

- `cursor.png`: arrow, hotspot **(0, 0)**.
- `cursor-hand.png`: pointing hand, hotspot **(6, 1)**.

Browsers don't scale cursors, so pre-scale them (the build can add a 2×/3× export if wanted), or use them at 1× as a small retro cursor. CSS: `cursor: url(ui/cursor.png) 0 0, auto`.
