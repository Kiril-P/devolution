"""Shared output helpers for the tier modules dev_farm, senior_10x, scrum_team
and ai_copilot (see art/sprites/tiers-a.md).

    python3 art/sprites/tiers_a.py      # all four tiers + the row composite

Each tier module also runs on its own (python3 art/sprites/<tier>.py). The
helpers here mirror art/sprites/build.py (same PNG, preview and GIF format),
so build.py can pick the modules up later without changes.
"""
import importlib
import os
import sys

sys.dont_write_bytecode = True  # keep art/ free of __pycache__

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

from PIL import Image  # noqa: E402

from pix import NAVY, Canvas, hstrip, preview  # noqa: E402

PREV = os.path.join(HERE, "previews")
TIERS = ["dev_farm", "senior_10x", "scrum_team", "ai_copilot"]


def at_station(station, frame):
    """48x48: station at (0, 8), sheet frame at (0, 0) = station (0, -8)."""
    c = Canvas(48, 48)
    c.paste(station, 0, 8)
    c.paste(frame, 0, 0)
    return c


def standard_gif(station, frames):
    seq = ([(0, 500), (1, 500), (0, 500), (1, 500)]
           + [(f, 110) for f in (2, 3, 4, 5)] * 4
           + [(6, 400), (7, 400)] * 3)
    comp = {i: at_station(station, frames[i]) for i in range(8)}
    return [(comp[f], ms) for f, ms in seq]


def save_gif(path, frames, scale=4):
    """Same as build.save_gif: opaque navy background, exact palette."""
    ims = []
    for canvas, _ in frames:
        im = canvas.image()
        bg = Image.new("RGBA", im.size, NAVY)
        bg.alpha_composite(im)
        bg = bg.resize((im.width * scale, im.height * scale), Image.NEAREST)
        ims.append(bg.convert("RGB").quantize(
            colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE))
    ims[0].save(path, save_all=True, append_images=ims[1:], loop=0,
                duration=[ms for _, ms in frames], disposal=1, optimize=False)


def write(mod, tier):
    """Write the game PNGs plus <tier>.png (6x) and <tier>.gif (4x)."""
    os.makedirs(PREV, exist_ok=True)
    for rel, canvas in mod.render().items():
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        canvas.image().save(path)
        print(f"wrote {rel} ({canvas.w}x{canvas.h})")
    for tag, canvas in mod.composites().items():
        preview(canvas.image()).save(os.path.join(PREV, tag + ".png"))
        print(f"preview {tag}.png")
    for tag, frames in mod.gifs().items():
        save_gif(os.path.join(PREV, tag + ".gif"), frames)
        print(f"preview {tag}.gif")


def row(frame_index=0, scale=3):
    """The four new stations plus junior-dev, 50 px apart as in the stage
    guides, each with its sheet frame on top."""
    mods = [importlib.import_module(m) for m in ["junior_dev"] + TIERS]
    pitch = 50
    c = Canvas(pitch * (len(mods) - 1) + 48, 48)
    for i, m in enumerate(mods):
        st = m.draw_station()
        fr = m.frame(frame_index) if hasattr(m, "frame") else m.draw_junior(frame_index)
        c.paste(at_station(st, fr), i * pitch, 0)
    return c


def write_row():
    ims = [preview(row(i).image(), scale=3, pad=4) for i in (0, 3, 6)]
    out = Image.new("RGBA", (ims[0].width, sum(im.height for im in ims)), NAVY)
    y = 0
    for im in ims:
        out.alpha_composite(im, (0, y))
        y += im.height
    out.save(os.path.join(PREV, "tiers-a-row.png"))
    print("preview tiers-a-row.png (idle / typing / slack)")


if __name__ == "__main__":
    for name in TIERS:
        m = importlib.import_module(name)
        write(m, name)
    write_row()
