# DEVOLUTION room ambience

Rebuild with Python 3 and Pillow from the repository root.

```sh
python3 art/stages/ambient/build.py
```

The builder reads the finished 480×270 stage plates in
`frontend/src/assets/stages/`. These are the pixel passes of the source art in
`../v2/`, `../v2-garage/`, `../v2-coworking/`, `../v2-campus/`, and
`../v2-orbital/`. It samples the baked sign, city lights, and sunrise directly
from the plates so the strips stay aligned. Painted pixels use
`art/palette.py`, with hard-edged alpha steps for light. The guide boxes in
`../guides/` define the clearance. Rebuild the relevant stage plate first if
the source changes, then review the placement in the preview.

## Playback

`frontend/src/assets/stages/ambient/ambient.json` maps each stage number to
an ordered list of effects. `file` is relative to that manifest. Each PNG
contains one row of `frames` cells, each `w` × `h` scene pixels. Draw one
cell at `(x, y)` with nearest-neighbor sampling. The cell begins at source x
`frame * w`.

- Use one elapsed-time clock for all entries in a room so the Tech Campus
  headlight sweep stays synchronized across the three panes. Render manifest
  order within each layer.
- Draw `back` immediately after the background, then the room light and
  gameplay sprites in their usual order. Draw `front` above the foreground
  and below the UI. `screen` blends against the existing scene, with PNG alpha
  controlling strength. `normal` uses source-over alpha.
- Continuous strips use `floor(elapsed / ms) % frames`. For entries with
  `period`, start each pass at phase zero and hide after `frames * ms`
  until the next cycle. The previews start the first pass at room entry.
- For `move`, use `duration` as the visible interval and keep cycling the
  frames within that interval. For each axis, add
  `round(delta * phase / duration)` to the origin, where
  `phase = elapsed % period`. Hide when `phase >= duration`.
- The Basement's existing `1-window-rain.png` stays in the scene's existing
  rain pass and is included in its preview.

The moving Garage sill spill sits just above the shutter slit. Its floor
ripples fit in the two-pixel gaps between intern station boxes. The Orbital
HQ strips move two small groups of city lights to suggest rotation. The
sunrise follows the existing warm edge, inside the viewport.

## Previews

The GIFs are 1440×810, with the background, screen-blended light, foreground
and ambient effects composited. Each shows the first 7.68 seconds of the
room clock before replaying, so the longer periods retain their full length
only in the manifest. The contact sheets show full scenes at 1× and selected
details at 2×.

| Room | Animation preview | Contact sheet |
| --- | --- | --- |
| Basement | [GIF](previews/stage-1.gif) | [Frames](previews/stage-1-frames.png) |
| Garage | [GIF](previews/stage-2.gif) | [Frames](previews/stage-2-frames.png) |
| Coworking | [GIF](previews/stage-3.gif) | [Frames](previews/stage-3-frames.png) |
| Tech Campus | [GIF](previews/stage-4.gif) | [Frames](previews/stage-4-frames.png) |
| Orbital HQ | [GIF](previews/stage-5.gif) | [Frames](previews/stage-5-frames.png) |
