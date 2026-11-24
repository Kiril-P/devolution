"""Small effect sprites, all horizontal strips:

  fx/steam.png          6 x  8x12  mug steam, loops (puffs rise 2px a frame)
  fx/code-particle.png  8 x  8x8   click-burst glyphs ; { } 0 1 < > # (not an
                                   animation: pick one frame per particle)
  fx/coin.png           6 x  8x8   coin spin, loops
  fx/zzz.png            4 x  8x8   a z rising and growing, loops
"""
import math

from pix import Canvas, hstrip

INK = "night-0"


# ---------------------------------------------------------------------------
# Steam: puffs travel up one shared S-curve, thinning and cooling as they rise.
# 6 frames x 2px = 12 rows, so the loop is seamless.
# ---------------------------------------------------------------------------
def _strand_x(y, phase):
    lean = (11 - y) // 4                         # drifts right as it rises
    return 2 + lean + round(1.0 * math.sin((y + phase) * 2 * math.pi / 12))


def steam(frame):
    """One wavy strand, broken into puffs that rise 2px a frame and lean away
    from the CRT. The wave has a 12-row period and moves with the puffs, so
    x changes by at most 1px per row (clean diagonals, no jaggies)."""
    c = Canvas(8, 12)
    phase = frame * 2
    for y in range(12):
        t = (y + phase) % 12                      # position along the strand
        if t in (3, 4, 9):                        # gaps between puffs
            continue
        x = _strand_x(y, phase)
        if y >= 9:
            col = "beige-2"
        elif y >= 6:
            col = "beige-1"
        elif y >= 3:
            col = "dusk-3"
        else:
            col = "dusk-2"
        c.set(x, y, col)
        if y >= 9:                                # thicker near the mug
            c.set(x + 1, y, "beige-1")
    return c


# ---------------------------------------------------------------------------
# Code glyphs (cyan with a dark outline so they read over anything)
# ---------------------------------------------------------------------------
GLYPHS = {
    "semicolon": [".C",
                  "..",
                  "..",
                  ".C",
                  ".c",
                  "c."],
    "brace-open": ["..CC",
                   ".C..",
                   "CC..",
                   ".c..",
                   ".c..",
                   "..cc"],
    "brace-close": ["CC..",
                    "..C.",
                    "..CC",
                    "..c.",
                    "..c.",
                    "cc.."],
    "zero": [".CC.",
             "C..C",
             "C.cC",
             "Cc.c",
             "c..c",
             ".cc."],
    "one": [".C.",
            "CC.",
            ".C.",
            ".c.",
            ".c.",
            "ccc"],
    "lt": ["...C",
           ".CC.",
           "C...",
           ".cc.",
           "...c"],
    "gt": ["C...",
           ".CC.",
           "...C",
           ".cc.",
           "c..."],
    "hash": [".C.C.",
             "CCCCC",
             ".C.c.",
             "ccccc",
             ".c.c."],
}
GLYPH_ORDER = ("semicolon", "brace-open", "brace-close", "zero", "one", "lt",
               "gt", "hash")


def glyph(name):
    rows = GLYPHS[name]
    c = Canvas(8, 8)
    w, h = len(rows[0]), len(rows)
    ox, oy = (8 - w) // 2, (8 - h) // 2
    c.stamp(ox, oy, rows, {"C": "cyan-3", "c": "cyan-2", "s": "amber-3",
                           "a": "amber-3"})
    c.outline(INK)
    return c


# ---------------------------------------------------------------------------
# Coin spin: face width 6 -> 4 -> 2 -> 1 -> 2 -> 4
# ---------------------------------------------------------------------------
def coin(frame):
    widths = (6, 4, 2, 1, 2, 4)
    w = widths[frame]
    c = Canvas(8, 8)
    rows = {1: 4, 2: 6, 3: 6, 4: 6, 5: 6, 6: 4}       # full face row widths
    for y, rw in rows.items():
        ww = max(1, round(rw * w / 6))
        if w == 1:
            ww = 1
        x0 = 4 - (ww + 1) // 2 if ww % 2 else 4 - ww // 2
        for x in range(x0, x0 + ww):
            c.set(x, y, "amber-3")
        if ww >= 3:
            c.set(x0, y, "amber-4")
            c.set(x0 + ww - 1, y, "amber-1")
        elif ww == 2:
            c.set(x0, y, "amber-4" if frame < 3 else "amber-2")
            c.set(x0 + 1, y, "amber-1" if frame < 3 else "amber-2")
        else:
            c.set(x0, y, "amber-2")
    if w == 6:                                          # stamped mark
        c.vline(4, 2, 5, "amber-1")
        c.set(3, 2, "amber-1")
        c.set(2, 2, "ivory")                             # glint
    elif w == 4:
        c.vline(4, 3, 4, "amber-1")
        c.set(3, 2, "ivory")
    elif w <= 2:
        c.set(3, 1 if w == 1 else 2, "ivory")
    c.outline(INK)
    return c


# ---------------------------------------------------------------------------
# zzz: small z low-left, rising and growing, fading at the top-right
# ---------------------------------------------------------------------------
Z4 = ["zzzz", "..z.", ".z..", "zzzz"]
Z5 = ["zzzzz", "...z.", "..z..", ".z...", "zzzzz"]


def zzz(frame):
    c = Canvas(8, 8)
    if frame == 0:
        c.stamp(1, 3, Z4, {"z": "dusk-3"})
    elif frame == 1:
        c.stamp(2, 2, Z4, {"z": "beige-2"})
    elif frame == 2:
        c.stamp(2, 1, Z5, {"z": "beige-3"})
    else:
        c.stamp(2, 1, Z5, {"z": "dusk-3"})
        for x, y in ((3, 1), (5, 1), (4, 3), (3, 5), (5, 5)):  # dissolving
            c.set(x, y, None)
    return c          # no outline: the 1px diagonal would drown in it


def render():
    return {
        "frontend/src/assets/fx/steam.png": hstrip([steam(f) for f in range(6)]),
        "frontend/src/assets/fx/code-particle.png":
            hstrip([glyph(n) for n in GLYPH_ORDER]),
        "frontend/src/assets/fx/coin.png": hstrip([coin(f) for f in range(6)]),
        "frontend/src/assets/fx/zzz.png": hstrip([zzz(f) for f in range(4)]),
    }


def gifs():
    def pad(c):
        out = Canvas(c.w + 4, c.h + 4)
        out.paste(c, 2, 2)
        return out
    return {
        "fx-steam": [(pad(steam(f)), 120) for f in range(6)],
        "fx-coin": [(pad(coin(f)), 90) for f in range(6)],
        "fx-zzz": [(pad(zzz(f)), 350) for f in range(4)],
    }
