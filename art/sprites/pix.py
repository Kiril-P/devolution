"""Tiny pixel canvas for the DEVOLUTION sprite scripts.

Every pixel holds a Night Shift palette name (see art/palette.py) or None for
transparent. Drawing helpers are deliberately dumb (rects, lines, ASCII
stamps) so each sprite stays hand-placed pixel by pixel.
"""
import os
import sys

from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from palette import PALETTE, rgb  # noqa: E402

OUTLINE = "cat-0"
NAVY = (0x0E, 0x13, 0x2B, 255)  # night-1, preview background


class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.px = [[None] * w for _ in range(h)]

    # -- basic access -------------------------------------------------------
    def set(self, x, y, c):
        if c is not None and c not in PALETTE:
            raise KeyError(f"not a palette colour: {c}")
        if 0 <= x < self.w and 0 <= y < self.h:
            self.px[y][x] = c

    def get(self, x, y):
        if 0 <= x < self.w and 0 <= y < self.h:
            return self.px[y][x]
        return None

    def copy(self):
        c = Canvas(self.w, self.h)
        c.px = [row[:] for row in self.px]
        return c

    # -- shapes -------------------------------------------------------------
    def rect(self, x0, y0, x1, y1, c):  # inclusive corners
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.set(x, y, c)

    def hline(self, x0, x1, y, c):
        self.rect(min(x0, x1), y, max(x0, x1), y, c)

    def vline(self, x, y0, y1, c):
        self.rect(x, min(y0, y1), x, max(y0, y1), c)

    def line(self, x0, y0, x1, y1, c):
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx, sy = (1 if x0 < x1 else -1), (1 if y0 < y1 else -1)
        err = dx + dy
        while True:
            self.set(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def ellipse(self, x0, y0, x1, y1, c):
        """Filled ellipse inside the inclusive box."""
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        rx, ry = (x1 - x0 + 1) / 2, (y1 - y0 + 1) / 2
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1.0:
                    self.set(x, y, c)

    def stamp(self, x0, y0, rows, key):
        """rows: list of strings; key maps char -> palette name. '.'/' ' skip."""
        for j, row in enumerate(rows):
            for i, ch in enumerate(row):
                if ch in ". ":
                    continue
                self.set(x0 + i, y0 + j, key[ch])

    def recolor(self, old, new, box=None, where=None):
        x0, y0, x1, y1 = box or (0, 0, self.w - 1, self.h - 1)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                if self.get(x, y) == old and (where is None or where(x, y)):
                    self.set(x, y, new)

    def paste(self, other, dx, dy):
        for y in range(other.h):
            for x in range(other.w):
                c = other.px[y][x]
                if c is not None:
                    self.set(dx + x, dy + y, c)

    def outline(self, c=OUTLINE, diag=False):
        """1px outline on transparent pixels touching filled ones."""
        nb = [(1, 0), (-1, 0), (0, 1), (0, -1)]
        if diag:
            nb += [(1, 1), (1, -1), (-1, 1), (-1, -1)]
        add = []
        for y in range(self.h):
            for x in range(self.w):
                if self.px[y][x] is not None:
                    continue
                if any(self.get(x + ax, y + ay) not in (None, c) for ax, ay in nb):
                    add.append((x, y))
        for x, y in add:
            self.px[y][x] = c

    # -- output -------------------------------------------------------------
    def image(self):
        im = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        for y in range(self.h):
            for x in range(self.w):
                c = self.px[y][x]
                if c is not None:
                    im.putpixel((x, y), rgb(c) + (255,))
        return im


def hstrip(frames):
    """Join equally sized canvases left to right into one sheet."""
    w, h = frames[0].w, frames[0].h
    out = Canvas(w * len(frames), h)
    for i, f in enumerate(frames):
        assert (f.w, f.h) == (w, h)
        out.paste(f, i * w, 0)
    return out


def preview(im, scale=6, bg=NAVY, pad=2):
    """Nearest-neighbour upscale on a navy card so sprites can be judged."""
    w, h = im.size
    card = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), bg)
    card.alpha_composite(im, (pad, pad))
    return card.resize((card.width * scale, card.height * scale), Image.NEAREST)
