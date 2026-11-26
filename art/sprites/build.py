"""Render every DEVOLUTION sprite and the pixel UI kit.

    python3 art/sprites/build.py              # everything, from the repo root
    python3 art/sprites/build.py founder cat  # just some sprite modules
    python3 art/sprites/build.py ui           # just the UI kit (art/ui/build.py)

Writes the game PNGs under frontend/src/assets/, 6x previews on a navy card
to art/sprites/previews/ and animated GIF previews (4x) next to them.
"""
import importlib
import os
import runpy
import sys

sys.dont_write_bytecode = True  # keep art/ free of __pycache__

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from PIL import Image  # noqa: E402

from pix import NAVY, preview  # noqa: E402

MODULES = [
    "founder", "cat", "intern", "junior_dev", "fx", "portraits",
    "dev_farm", "senior_10x", "scrum_team", "ai_copilot",
    "agent_swarm", "quantum_farm", "alien", "singularity", "mike",
    "moving", "professor",
]


def save_gif(path, frames, scale=4):
    """frames: [(Canvas, ms)]. Opaque navy background, exact palette."""
    ims = []
    for canvas, _ in frames:
        im = canvas.image()
        bg = Image.new("RGBA", im.size, NAVY)
        bg.alpha_composite(im)
        bg = bg.resize((im.width * scale, im.height * scale), Image.NEAREST)
        ims.append(bg.convert("RGB").quantize(colors=64, method=Image.Quantize.MEDIANCUT,
                                              dither=Image.Dither.NONE))
    ims[0].save(path, save_all=True, append_images=ims[1:], loop=0,
                duration=[ms for _, ms in frames], disposal=1, optimize=False)


def main(only=None):
    prev_dir = os.path.join(HERE, "previews")
    os.makedirs(prev_dir, exist_ok=True)
    for name in MODULES:
        if only and name not in only:
            continue
        mod = importlib.import_module(name)
        for rel, canvas in mod.render().items():
            im = canvas.image()
            path = os.path.join(ROOT, rel)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            im.save(path)
            tag = rel.replace("frontend/src/assets/", "").replace("/", "_")
            preview(im).save(os.path.join(prev_dir, tag))
            print(f"wrote {rel} ({im.width}x{im.height})")
        if hasattr(mod, "composites"):
            for tag, canvas in mod.composites().items():
                preview(canvas.image()).save(os.path.join(prev_dir, tag + ".png"))
                print(f"preview {tag}.png")
        if hasattr(mod, "gifs"):
            for tag, frames in mod.gifs().items():
                save_gif(os.path.join(prev_dir, tag + ".gif"), frames)
                print(f"preview {tag}.gif")
    if not only or "ui" in only:
        # art/ui/build.py has the same module name, so run it by path
        runpy.run_path(os.path.join(os.path.dirname(HERE), "ui", "build.py"),
                       run_name="__main__")


if __name__ == "__main__":
    main(sys.argv[1:] or None)
