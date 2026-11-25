"""Read the DEVOLUTION bitmap fonts (art/fonts/*.txt) and draw text with them.

Plain Python + Pillow only, so art/ui/build.py can mock up UI text with the
real glyphs without needing fontTools. build_fonts.py compiles the same data
into TTF/WOFF2.

Text file format (see the header of each .txt):
    @key value          font metadata (family, em, ascent, descent, ...)
    == X [adv=N]        start a glyph: X is the character or U+XXXX
    #..#                one row per font pixel; exactly `em` rows per glyph
"""
import os

HERE = os.path.dirname(os.path.abspath(__file__))


class Glyph:
    def __init__(self, cp, rows, adv=None):
        self.cp = cp
        self.rows = rows
        self.width = len(rows[0]) if rows else 0
        self.adv = adv if adv is not None else self.width + 1

    def pixels(self):
        for y, row in enumerate(self.rows):
            for x, ch in enumerate(row):
                if ch == "#":
                    yield x, y


class BitmapFont:
    def __init__(self, path):
        self.path = path
        self.meta = {}
        self.glyphs = {}
        self._parse()
        self.em = int(self.meta["em"])
        self.ascent = int(self.meta["ascent"])
        self.descent = int(self.meta["descent"])
        self.linegap = int(self.meta.get("linegap", 0))
        self.caps_only = "caps-only" in self.meta
        self._validate()

    # -- parsing ------------------------------------------------------------
    def _parse(self):
        cur = None
        with open(self.path, encoding="utf-8") as f:
            lines = f.read().splitlines()
        for n, line in enumerate(lines, 1):
            if line.startswith("@"):
                k, _, v = line[1:].partition(" ")
                self.meta[k] = v.strip()
            elif line.startswith("== "):
                head = line[3:].split(" ")
                tok = head[0] if head[0] else " "
                cp = int(tok[2:], 16) if tok.startswith("U+") else ord(tok)
                adv = None
                for opt in head[1:]:
                    if opt.startswith("adv="):
                        adv = int(opt[4:])
                assert cp not in self.glyphs, f"{self.path}:{n}: duplicate U+{cp:04X}"
                cur = (cp, [], adv)
                self.glyphs[cp] = cur
            elif line.strip() == "":
                cur = None  # a blank line ends the glyph
            elif cur is None and line.startswith("#"):
                continue  # header comment
            elif cur is not None and set(line) <= {"#", "."}:
                cur[1].append(line)
            else:
                raise ValueError(f"{self.path}:{n}: cannot read {line!r}")
        self.glyphs = {cp: Glyph(cp, rows, adv) for cp, (cp, rows, adv) in self.glyphs.items()}

    def _validate(self):
        assert self.ascent + self.descent == self.em, "ascent + descent must equal em"
        for cp, g in self.glyphs.items():
            assert len(g.rows) == self.em, f"U+{cp:04X}: {len(g.rows)} rows, want {self.em}"
            assert all(len(r) == g.width for r in g.rows), f"U+{cp:04X}: ragged rows"

    # -- lookup and drawing ---------------------------------------------------
    def glyph(self, ch):
        cp = ord(ch)
        if self.caps_only and "a" <= ch <= "z":
            cp = ord(ch.upper())
        return self.glyphs.get(cp) or self.glyphs.get(ord("?"))

    def width(self, text, tracking=0):
        """Advance width in font pixels (includes the trailing 1 px gap)."""
        return sum(self.glyph(c).adv + tracking for c in text)

    def draw(self, im, x, y, text, color, tracking=0):
        """Draw text with the top of the em box at (x, y), 1 font px = 1 image px.
        The baseline is at y + ascent. Returns the x after the last glyph."""
        px = im.load()
        W, H = im.size
        col = color if len(color) == 4 else tuple(color) + (255,)
        for ch in text:
            g = self.glyph(ch)
            for gx, gy in g.pixels():
                if 0 <= x + gx < W and 0 <= y + gy < H:
                    px[x + gx, y + gy] = col
            x += g.adv + tracking
        return x


def load(name):
    """load('body') -> BitmapFont for art/fonts/devo-body.txt"""
    return BitmapFont(os.path.join(HERE, f"devo-{name}.txt"))
