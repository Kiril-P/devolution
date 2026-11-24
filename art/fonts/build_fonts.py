"""Compile the DEVOLUTION bitmap fonts to TTF + WOFF2, and draw glyph sheets.

    # needs fontTools + brotli (keep the venv outside the repo):
    python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools brotli pillow
    /tmp/fontvenv/bin/python art/fonts/build_fonts.py      # from the repo root

Glyph bitmaps live in art/fonts/devo-{body,label,digits}.txt. Each lit pixel
becomes part of a square-cornered contour on a 100-unit grid, so
unitsPerEm = em_px * 100 and `font-size: calc(var(--px) * em_px)` puts every
font pixel on exactly one UI pixel (see art/fonts/README.md).

Without fontTools the script still validates the bitmaps and writes the
preview sheets (art/fonts/previews/).
"""
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

from bitmapfont import load  # noqa: E402

OUT = os.path.join(ROOT, "frontend", "src", "assets", "fonts")
PREV = os.path.join(HERE, "previews")
U = 100  # font units per font pixel

EXTRA = "×·…—₂♪↑↓→←$€−"
ASCII = "".join(chr(c) for c in range(32, 127))
REQUIRED = {
    "body": ASCII + EXTRA,
    "label": ASCII + EXTRA,
    "digits": "0123456789,.KMBTQai$+−/s ",
}
VERSION = "1.000"
LICENSE = ("Original work drawn for DEVOLUTION by its authors. "
           "Free to use, modify and redistribute with the game's source.")


def check_coverage(name, font):
    missing = [c for c in REQUIRED[name]
               if font.glyph(c) is None or (font.glyph(c).cp != ord(c) and not
                                            (font.caps_only and c.islower()))]
    assert not missing, f"{name}: missing glyphs {missing!r}"


def rects(glyph):
    """Merge lit pixels into rectangles: horizontal runs per row, then stack
    identical runs from consecutive rows. Returns (x0, y0, x1, y1) in pixels,
    y counted from the top of the em, x1/y1 exclusive."""
    runs = []
    for y, row in enumerate(glyph.rows):
        x = 0
        while x < len(row):
            if row[x] == "#":
                s = x
                while x < len(row) and row[x] == "#":
                    x += 1
                runs.append((s, y, x))
            else:
                x += 1
    out = []
    open_ = {}  # (x0, x1) -> [x0, y0, x1, y1] still growing
    for x0, y, x1 in runs:
        r = open_.get((x0, x1))
        if r and r[3] == y:
            r[3] = y + 1
        else:
            if r:
                out.append(tuple(r))
            open_[(x0, x1)] = [x0, y, x1, y + 1]
    out.extend(tuple(r) for r in open_.values())
    return out


def glyph_name(cp):
    if cp == 32:
        return "space"
    return f"uni{cp:04X}"


def compile_font(name, font):
    from fontTools.fontBuilder import FontBuilder
    from fontTools.pens.ttGlyphPen import TTGlyphPen
    from fontTools.misc.timeTools import timestampFromString
    from fontTools.ttLib import TTFont

    upm = font.em * U
    asc, desc, gap = font.ascent * U, font.descent * U, font.linegap * U
    family = font.meta["family"]
    ps = family.replace(" ", "") + "-Regular"

    def draw(rect_list):
        pen = TTGlyphPen(None)
        for x0, y0, x1, y1 in rect_list:
            # pixel rows count down from the top of the em; font y counts up
            # from the baseline. Clockwise outer contour (TrueType convention).
            bx0, bx1 = x0 * U, x1 * U
            top, bot = (font.ascent - y0) * U, (font.ascent - y1) * U
            pen.moveTo((bx0, bot))
            pen.lineTo((bx0, top))
            pen.lineTo((bx1, top))
            pen.lineTo((bx1, bot))
            pen.closePath()
        return pen.glyph()

    order = [".notdef"]
    glyphs, metrics, cmap = {}, {}, {}
    # .notdef: a hollow box, cap height tall
    cap = int(font.meta.get("capheight", font.ascent - 1))
    w = max(3, cap // 2 + 1)
    nd = [(0, font.ascent - cap, w, font.ascent - cap + 1),
          (0, font.ascent - 1, w, font.ascent),
          (0, font.ascent - cap, 1, font.ascent),
          (w - 1, font.ascent - cap, w, font.ascent)]
    glyphs[".notdef"] = draw(nd)
    metrics[".notdef"] = ((w + 1) * U, 0)
    for cp in sorted(font.glyphs):
        g = font.glyphs[cp]
        gn = glyph_name(cp)
        order.append(gn)
        glyphs[gn] = draw(rects(g))
        lsb = min((r[0] for r in rects(g)), default=0) * U
        metrics[gn] = (g.adv * U, lsb)
        cmap[cp] = gn
        if font.caps_only and ord("A") <= cp <= ord("Z"):
            cmap[cp + 32] = gn  # lowercase shows the capital

    fb = FontBuilder(upm, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=asc, descent=-desc, lineGap=gap)
    fb.setupNameTable({
        "copyright": "Copyright 2026 the DEVOLUTION authors",
        "familyName": family,
        "styleName": "Regular",
        "uniqueFontIdentifier": f"{ps};{VERSION}",
        "fullName": f"{family} Regular",
        "psName": ps,
        "version": f"Version {VERSION}",
        "licenseDescription": LICENSE,
    })
    fb.setupOS2(
        version=4,
        sTypoAscender=asc, sTypoDescender=-desc, sTypoLineGap=gap,
        usWinAscent=asc, usWinDescent=desc,
        sxHeight=int(font.meta.get("xheight", 0)) * U,
        sCapHeight=cap * U,
        fsType=0, achVendID="DEVO", usWeightClass=400,
        fsSelection=0x40 | 0x80,  # REGULAR | USE_TYPO_METRICS
    )
    fb.setupPost(isFixedPitch=0)
    stamp = timestampFromString("Mon Nov 23 00:00:00 2026")  # reproducible builds
    fb.setupHead(unitsPerEm=upm, fontRevision=float(VERSION),
                 created=stamp, modified=stamp)
    fb.font["OS/2"].recalcUnicodeRanges(fb.font)
    os.makedirs(OUT, exist_ok=True)
    ttf = os.path.join(OUT, f"devo-{name}.ttf")
    fb.save(ttf)
    f = TTFont(ttf)
    f.flavor = "woff2"
    woff2 = os.path.join(OUT, f"devo-{name}.woff2")
    f.save(woff2)
    return ttf, woff2


# ---------------------------------------------------------------------------
# Preview sheets (Pillow only)
# ---------------------------------------------------------------------------
def sheet(name, font, samples, scale=6):
    from PIL import Image, ImageDraw
    from palette import rgb

    bg = rgb("night-1") + (255,)
    ink = rgb("ivory") + (255,)
    base = rgb("night-3") + (255,)
    cps = sorted(font.glyphs)
    cols = 24
    cell_w = max(g.width for g in font.glyphs.values()) + 3
    cell_h = font.em + 3
    rows = (len(cps) + cols - 1) // cols
    W = max(cols * cell_w + 4, max(font.width(s) for s in samples) + 8)
    H = rows * cell_h + 4 + len(samples) * (font.em + font.linegap) + 6
    im = Image.new("RGBA", (W, H), bg)
    d = ImageDraw.Draw(im)
    for i, cp in enumerate(cps):
        x = 2 + (i % cols) * cell_w
        y = 2 + (i // cols) * cell_h
        d.line([(x - 1, y + font.ascent), (x + cell_w - 3, y + font.ascent)], fill=base)
        font.draw(im, x, y, chr(cp), ink)
    y = 2 + rows * cell_h + 4
    for s in samples:
        font.draw(im, 4, y, s, rgb("amber-4") + (255,))
        y += font.em + font.linegap
    return im.resize((W * scale, H * scale), Image.NEAREST)


SAMPLES = {
    "body": ["Unpaid Intern ×3 · writes code. Mostly comments.",
             "Knock through the wall. Smells like oil and ambition.",
             "Hire $23 → +1.5 LoC/s  −$0.75/s  CO₂ ♪ ↑↓←→ €9 …",
             "The quick brown fox jumps over the lazy dog? 0123456789",
             "THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG! {[(<@#%&*>)]}"],
    "label": ["ROSTER.EXE  REMOTE 50%  PERMIT.TXT",
              "the basement · garage → campus ×3 $500",
              "ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789"],
    "digits": ["$1,285.40  2.4K  +1.5/s",
               "9.99M 3B 1T 7Qa 2Qi −$0.75/s"],
}


def main():
    have_ft = True
    try:
        import fontTools  # noqa: F401
    except ImportError:
        have_ft = False
        print("fontTools not installed: validating bitmaps and drawing previews only")
    os.makedirs(PREV, exist_ok=True)
    for name in ("body", "label", "digits"):
        font = load(name)
        check_coverage(name, font)
        sheet(name, font, SAMPLES[name]).save(os.path.join(PREV, f"{name}.png"))
        if have_ft:
            ttf, woff2 = compile_font(name, font)
            print(f"wrote {os.path.relpath(woff2, ROOT)} ({os.path.getsize(woff2)} B), "
                  f"{os.path.relpath(ttf, ROOT)} ({os.path.getsize(ttf)} B)")
    print("previews: art/fonts/previews/{body,label,digits}.png")


if __name__ == "__main__":
    main()
