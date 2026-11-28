"""Borja's coach portrait (frontend/src/assets/fx/borja.png): 4 frames of 48x48.

    python3 art/sprites/borja/snap.py          # sheet A (the plain look), the one in the game
    python3 art/sprites/borja/snap.py b        # sheet B (glasses, lanyard), preview only

The source sheets were drawn by an image model (prompts.md, attempt 2) on flat magenta and
are kept here because image generation can't be repeated exactly. Everything after them is
scripted, as in art/stages/: key out the magenta, cut the four frames on their gaps, then
a palette-first majority downscale to the model's own pixel grid (about 12 source px per
block), so each block becomes one Night Shift palette colour and the sprite stays crisp.
A flicker lock keeps the body still between frames: only the face and the hand change.

Frames: 0 idle (smug, mouth shut), 1 talking, 2 lecturing (finger up), 3 pointing with a
red marker. The coach box alternates 0/1 while a line types out, then rests on 2 after
the first line of a new topic, 0 after his other lines and 3 on the step he wants done
(frontend/src/components/Coach.tsx).
"""

import os
import sys
from collections import Counter

sys.dont_write_bytecode = True  # keep art/ free of __pycache__

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(os.path.dirname(HERE))
ROOT = os.path.dirname(ART)
sys.path.insert(0, ART)

from palette import PALETTE, rgb  # noqa: E402

SIZE = 48
OUT = os.path.join(ROOT, "frontend/src/assets/fx/borja.png")
PREVIEWS = os.path.join(HERE, "previews")

# The colours a portrait may use: the character ramps, not the stage-only additions.
NAMES = [
    "night-0", "night-1", "night-2", "night-3", "night-4", "night-5",
    "dusk-0", "dusk-1", "dusk-2", "dusk-3",
    "amber-0", "amber-1", "amber-2", "amber-3", "amber-4",
    "beige-0", "beige-1", "beige-2", "beige-3",
    "wine-0", "wine-1", "wine-2", "wine-3",
    "skin-0", "skin-1", "skin-2",
    "cat-0", "cat-1", "cat-2", "ivory", "red",
]
DARK = {"cat-0", "cat-1", "night-0"}
# A dark line colour wins its block from this share up, so outlines and brows survive.
DARK_SHARE = 0.18
# Changes from frame 0 smaller than this many pixels are rounding noise, not motion.
FLICKER = 12
# The face (brows, eyes, mouth), which changes in every frame: (x0, y0, x1, y1), inclusive.
FACE = (8, 9, 24, 28)


def _lab(a):
    """sRGB (0-255, ...x3) to CIELAB, for nearest-colour snapping."""
    c = a / 255.0
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = c @ m.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack(
        [116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1
    )


PAL_LAB = _lab(np.array([rgb(n) for n in NAMES], float))


def key(im):
    """True where the source is the magenta backdrop (a strict key, see the brain note)."""
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    return (r > 200) & (b > 200) & (g < 70) & (np.abs(r - b) < 45)


def frames(mask):
    """Column ranges of the four frames, split on the empty columns between them."""
    empty = mask.all(axis=0)
    runs, start = [], None
    for x, e in enumerate(empty):
        if not e and start is None:
            start = x
        if e and start is not None:
            runs.append((start, x))
            start = None
    if start is not None:
        runs.append((start, len(empty)))
    runs = [r for r in runs if r[1] - r[0] > 50]
    assert len(runs) == 4, runs
    return runs


def _period(w, lo=9.0, hi=16.0):
    """The pixel grid of an edge profile: (period, phase) with the strongest alignment."""
    x = np.arange(len(w)) + 0.5
    best = (0.0, lo, 0.0)
    for p in np.arange(lo, hi, 0.01):
        z = (w * np.exp(2j * np.pi * x / p)).sum() / max(w.sum(), 1)
        if abs(z) > best[0]:
            best = (abs(z), p, (np.angle(z) / (2 * np.pi) * p) % p)
    return best[1], best[2]


def snap(src):
    """Each frame on the model's own grid: the period is found per axis (the sheets come
    back stretched sideways, so its pixels aren't square), then every cell takes the
    most common palette colour of its middle half."""
    im = np.array(Image.open(src).convert("RGB")).astype(float)
    mask = key(im)
    with np.errstate(all="ignore"):
        idx = np.argmin(((_lab(im)[..., None, :] - PAL_LAB) ** 2).sum(-1), -1)
    runs = frames(mask)
    rows = np.where(~mask.all(axis=1))[0]
    top = rows.min()
    grids = []
    for x0, x1 in runs:
        head = im[top : top + 330, x0:x1]
        dx = (np.abs(np.diff(head, axis=1)).sum(-1) > 60).sum(axis=0).astype(float)
        dy = (np.abs(np.diff(head, axis=0)).sum(-1) > 60).sum(axis=1).astype(float)
        grids.append((_period(dx), _period(dy)))
    # One cell size for the whole sheet (the frames are one drawing), a phase per frame.
    px = float(np.median([g[0][0] for g in grids]))
    py = float(np.median([g[1][0] for g in grids]))
    out = []
    for (x0, x1), ((_, phx), (_, phy)) in zip(runs, grids):
        ox, oy = x0 + phx % px, top + phy % py
        # Back up to the first cell that still has some of him in it.
        while ox - px > x0 - px:
            ox -= px
        cols = int((x1 - ox) // px) + 1
        nrows = int((im.shape[0] - oy) // py) + 1
        oy -= py
        nrows += 1
        f = []
        for r in range(nrows):
            row = []
            for c in range(cols):
                ys = slice(int(oy + r * py + py / 4), int(oy + r * py + 3 * py / 4))
                xs = slice(int(ox + c * px + px / 4), int(ox + c * px + 3 * px / 4))
                m, ix = mask[ys, xs], idx[ys, xs]
                if m.size == 0 or m.mean() > 0.5:
                    row.append(None)
                    continue
                row.append(Counter(NAMES[i] for i in ix[~m].ravel()).most_common(1)[0][0])
            f.append(row)
        out.append(_fit(f))
    return out


def _fit(f):
    """Into a SIZE x SIZE frame: feet (the cut chest) on the bottom row, head left-aligned
    one pixel in, so every frame lines up on the head."""
    # The model outlined the cut at the bottom; a frame edge needs no outline.
    while f and all(c is None or c in DARK for c in f[-1]):
        f = f[:-1]
    h, w = len(f), len(f[0])
    rows = [y for y in range(h) if any(f[y])]
    cols = [x for x in range(w) if any(f[y][x] for y in range(h))]
    # Anchor on the head: the leftmost column in the top third of the drawing.
    top = rows[0]
    head = [x for x in cols if any(f[y][x] for y in range(top, top + (rows[-1] - top) // 3))]
    left = head[0] - 1
    out = [[None] * SIZE for _ in range(SIZE)]
    dy = SIZE - 1 - rows[-1]
    for y in range(h):
        for x in range(w):
            ty, tx = y + dy, x - left
            if f[y][x] and 0 <= ty < SIZE and 0 <= tx < SIZE:
                out[ty][tx] = f[y][x]
    return out


def flicker_lock(fs):
    """Every frame is frame 0 plus its own face and any big change (the hand): small
    islands of change elsewhere are the model redrawing, and would shimmer in a loop."""
    base = fs[0]
    x0, y0, x1, y1 = FACE
    for f in fs[1:]:
        diff = [
            [f[y][x] != base[y][x] and not (x0 <= x <= x1 and y0 <= y <= y1) for x in range(SIZE)]
            for y in range(SIZE)
        ]
        seen = [[False] * SIZE for _ in range(SIZE)]
        for y in range(SIZE):
            for x in range(SIZE):
                if not diff[y][x] or seen[y][x]:
                    continue
                stack, comp = [(x, y)], []
                seen[y][x] = True
                while stack:
                    cx, cy = stack.pop()
                    comp.append((cx, cy))
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < SIZE and 0 <= ny < SIZE and diff[ny][nx] and not seen[ny][nx]:
                            seen[ny][nx] = True
                            stack.append((nx, ny))
                if len(comp) < FLICKER:
                    for cx, cy in comp:
                        f[cy][cx] = base[cy][cx]
    return fs


def despeckle(f):
    """A lone pixel whose four neighbours all share one colour takes that colour."""
    out = [row[:] for row in f]
    for y in range(1, SIZE - 1):
        for x in range(1, SIZE - 1):
            n = {f[y - 1][x], f[y + 1][x], f[y][x - 1], f[y][x + 1]}
            if len(n) == 1 and f[y][x] not in n and f[y][x] not in DARK | {"ivory", "red"}:
                out[y][x] = n.pop()
    return out


def image(fs):
    sheet = Image.new("RGBA", (SIZE * len(fs), SIZE), (0, 0, 0, 0))
    px = sheet.load()
    for i, f in enumerate(fs):
        for y in range(SIZE):
            for x in range(SIZE):
                if f[y][x]:
                    px[i * SIZE + x, y] = rgb(f[y][x]) + (255,)
    return sheet


def main():
    which = (sys.argv[1:] or ["a"])[0]
    fs = flicker_lock([despeckle(f) for f in snap(os.path.join(HERE, f"source-{which}.png"))])
    sheet = image(fs)
    for f in fs:
        for row in f:
            assert all(c is None or c in PALETTE for c in row)
    os.makedirs(PREVIEWS, exist_ok=True)
    navy = Image.new("RGBA", sheet.size, rgb("night-1") + (255,))
    navy.alpha_composite(sheet)
    navy.resize((sheet.width * 8, sheet.height * 8), Image.NEAREST).save(
        os.path.join(PREVIEWS, f"borja-{which}-8x.png")
    )
    if which == "a":
        sheet.save(OUT)
        print(f"wrote {os.path.relpath(OUT, ROOT)}")
    print(f"preview art/sprites/borja/previews/borja-{which}-8x.png")


if __name__ == "__main__":
    main()
