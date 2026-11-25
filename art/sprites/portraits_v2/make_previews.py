"""Render the v2 tier portraits and their review sheets.

    python3 art/sprites/portraits_v2/make_previews.py      # from repo root

Writes frontend/src/assets/portraits/*.png (32x32) and, next to this file:
  sheet_6x.png       all 11 at 6x on night-1, for pixel-level review
  sheet_2x.png       all 11 at 2x and 3x, roughly the roster's real size
  compare_3x.png     old (top, from old/) vs new (bottom) at 3x
"""
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
SPRITES = os.path.dirname(HERE)
ROOT = os.path.dirname(os.path.dirname(SPRITES))
sys.path.insert(0, SPRITES)

from PIL import Image  # noqa: E402

import portraits  # noqa: E402

NAVY = (0x0E, 0x13, 0x2B, 255)


def sheet(ims, scale, gap=4, pad=6, rows=1):
    w, h = ims[0].size
    per = -(-len(ims) // rows)
    W = pad * 2 + per * w * scale + (per - 1) * gap
    H = pad * 2 + rows * h * scale + (rows - 1) * gap
    out = Image.new("RGBA", (W, H), NAVY)
    for i, im in enumerate(ims):
        r, c = divmod(i, per)
        big = im.resize((w * scale, h * scale), Image.NEAREST)
        out.alpha_composite(big, (pad + c * (w * scale + gap),
                                  pad + r * (h * scale + gap)))
    return out


def main():
    names = list(portraits.TIERS)
    new = []
    for rel, canvas in portraits.render().items():
        im = canvas.image()
        im.save(os.path.join(ROOT, rel))
        new.append(im)
    sheet(new, 6, gap=12, rows=2).save(os.path.join(HERE, "sheet_6x.png"))
    s2 = sheet(new, 2, gap=8)
    s3 = sheet(new, 3, gap=8)
    both = Image.new("RGBA", (s3.width, s2.height + s3.height), NAVY)
    both.alpha_composite(s2, (0, 0))
    both.alpha_composite(s3, (0, s2.height))
    both.save(os.path.join(HERE, "sheet_2x.png"))
    old_dir = os.path.join(HERE, "old")
    if os.path.isdir(old_dir):
        old = [Image.open(os.path.join(old_dir, n + ".png")).convert("RGBA")
               for n in names]
        sheet(old + new, 3, gap=6, rows=2).save(
            os.path.join(HERE, "compare_3x.png"))
    print("wrote", len(new), "portraits + sheets in", HERE)


if __name__ == "__main__":
    main()
