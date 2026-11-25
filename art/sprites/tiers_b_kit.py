"""Shared helpers for the late-game tier sprites (agent-swarm, quantum-farm,
alien, singularity, mike). Same conventions as intern.py / junior_dev.py:
station 48x40, sheet 8 x 32x48, sheet frame drawn at station (0, -8).

Each tier module exposes render(), composites() and gifs() exactly like
intern.py, so build.py can pick them up, and runs standalone through
run_standalone(), which also writes the previews this pass asks for:
previews/<tier>.png (6x) and previews/<tier>.gif (4x).
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from PIL import Image  # noqa: E402

from pix import NAVY, Canvas, hstrip, preview  # noqa: E402

SHEET_OFFSET = (0, -8)
FRAMES = ("idle", "idle-2", "work-1", "work-2", "work-3", "work-4",
          "slack", "slack-2")
# idle x2 (500 ms), work loop x4 (110 ms), slack x2 (400 ms) like the intern
DEFAULT_SEQ = ([(0, 500), (1, 500)] * 2 + [(f, 110) for f in (2, 3, 4, 5)] * 4
               + [(6, 400), (7, 400)] * 3)


def at_station(station, frame):
    """48x48 card: station at (0, 8), sheet frame at (0, 0)."""
    c = Canvas(48, 48)
    c.paste(station, 0, 8)
    c.paste(frame, 0, 0)
    return c


def same_rows(frames, y0, y1, x0=0, x1=31):
    """Assert that a band of the sheet is identical in every frame (the
    planted base, so steps() never jitters)."""
    ref = [row[x0:x1 + 1] for row in frames[0].px[y0:y1 + 1]]
    for i, f in enumerate(frames[1:], 1):
        got = [row[x0:x1 + 1] for row in f.px[y0:y1 + 1]]
        assert got == ref, f"frame {i} differs in rows {y0}-{y1}"


def ring_points(cx, cy, rx, ry, tilt=0.0, n=160):
    """Points on a tilted ellipse with their angle (for front/back split and
    a travelling highlight). Yields unique (x, y, angle)."""
    seen = {}
    for i in range(n):
        a = 2 * math.pi * i / n
        x, y = rx * math.cos(a), ry * math.sin(a)
        xr = x * math.cos(tilt) - y * math.sin(tilt)
        yr = x * math.sin(tilt) + y * math.cos(tilt)
        p = (int(round(cx + xr)), int(round(cy + yr)))
        seen.setdefault(p, a)
    return [(x, y, a) for (x, y), a in seen.items()]


def limb(c, a, b, cols, thick=2):
    """2px limb from a to b: cols = (top, bottom)."""
    (ax, ay), (bx, by) = a, b
    c.line(ax, ay, bx, by, cols[0])
    if thick > 1:
        c.line(ax, ay + 1, bx, by + 1, cols[1])


def save_gif(path, frames, scale=4):
    """Same encoder as build.py: opaque navy, exact colours."""
    ims = []
    for canvas, _ in frames:
        im = canvas.image()
        bg = Image.new("RGBA", im.size, NAVY)
        bg.alpha_composite(im)
        bg = bg.resize((im.width * scale, im.height * scale), Image.NEAREST)
        ims.append(bg.convert("RGB").quantize(
            colors=64, method=Image.Quantize.MEDIANCUT,
            dither=Image.Dither.NONE))
    ims[0].save(path, save_all=True, append_images=ims[1:], loop=0,
                duration=[ms for _, ms in frames], disposal=1, optimize=False)


def tier_api(slug, draw_station, draw_frame, seq=DEFAULT_SEQ):
    """Build the render/composites/gifs trio for one tier module."""
    def frames():
        return [draw_frame(i) for i in range(8)]

    def render():
        return {
            f"frontend/src/assets/tiers/{slug}/station.png": draw_station(),
            f"frontend/src/assets/tiers/{slug}/sheet.png": hstrip(frames()),
        }

    def composites():
        st = draw_station()
        return {slug: hstrip([at_station(st, f) for f in frames()])}

    def gifs():
        st = draw_station()
        cards = [at_station(st, f) for f in frames()]
        return {slug: [(cards[f], ms) for f, ms in seq]}

    return render, composites, gifs, frames


def run_standalone(render, composites, gifs):
    prev = os.path.join(HERE, "previews")
    os.makedirs(prev, exist_ok=True)
    for rel, canvas in render().items():
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        canvas.image().save(path)
        print(f"wrote {rel} ({canvas.w}x{canvas.h})")
    for tag, canvas in composites().items():
        preview(canvas.image(), scale=6).save(os.path.join(prev, tag + ".png"))
        print(f"preview {tag}.png")
    for tag, fr in gifs().items():
        save_gif(os.path.join(prev, tag + ".gif"), fr)
        print(f"preview {tag}.gif")


# -- stage 5 composite (preview only) ----------------------------------------
# station top-left in the 480x270 scene, from frontend/src/scene/layout.json
sys.path.insert(0, os.path.dirname(HERE))
from layout import slot  # noqa: E402

STAGE5 = [(mod, slug, *slot(5, slug, i)) for mod, slug, i in (
    ("singularity", "singularity", 0),
    ("mike", "mike", 0),
    ("agent_swarm", "agent-swarm", 0),
    ("agent_swarm", "agent-swarm", 1),
    ("quantum_farm", "quantum-farm", 0),
    ("alien", "alien", 0),
)]
CROP = (84, 96, 306, 196)     # x0, y0, x1, y1 in scene pixels


def stage5_composite(frame_idx):
    import importlib
    x0, y0, x1, y1 = CROP
    c = Canvas(x1 - x0, y1 - y0)
    for k, (mod, _slug, x, y) in enumerate(STAGE5):   # back row first
        m = importlib.import_module(mod)
        fi = frame_idx[k % len(frame_idx)] if isinstance(frame_idx, list) else frame_idx
        c.paste(m.draw_station(), x - x0, y - y0)
        c.paste(m.frames()[fi], x - x0, y - 8 - y0)
    return c


def write_stage5():
    prev = os.path.join(HERE, "previews")
    rows = [stage5_composite(f) for f in (2, 3, 6)]   # two work frames, slack
    out = Canvas(rows[0].w, rows[0].h * 3 + 8)
    for j, r in enumerate(rows):
        out.paste(r, 0, j * (r.h + 4))
    preview(out.image(), scale=3, pad=4).save(
        os.path.join(prev, "tiers-b-stage5.png"))
    save_gif(os.path.join(prev, "tiers-b-stage5.gif"),
             [(stage5_composite([f, (f - 1) % 4 + 2, f, (f + 1) % 4 + 2, f, f]), 120)
              for f in (2, 3, 4, 5)] * 3, scale=3)
    print("preview tiers-b-stage5.png / .gif")


if __name__ == "__main__":
    write_stage5()
