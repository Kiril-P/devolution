"""Quantum Server Farm: a gold dilution-fridge "chandelier" in a frosted
glass cylinder on a plinth, piped into a rack plinth (48x40), and a sheet
(8 x 32x48) of the rack itself, in two states at once like the portrait: a
solid rack with a see-through cyan copy and amber copy offset either side.

Frames: idle x2 (the copies hover close, breathing), work x4 (the copies
swing out, cross over and swap sides while the LEDs scramble and 0/1 bits
pop), slack x2 (payroll bounced: observed, the state collapses to one dull
rack with a red LED; the second frame flickers a faint copy back).

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
import random

from pix import Canvas
from tiers_b_kit import run_standalone, same_rows, tier_api

SLUG = "quantum-farm"
SHEET_OFFSET = (0, -8)

RACK = [
    "oooooooooooo",
    "oNNNNNNNNNNo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oDvvvvvDDLDo",
    "oDDDDDDDDDDo",
    "oNNNNNNNNNNo",
    "oooooooooooo",
    ".o........o.",
]
RX, RY = 9, 16                 # rack top-left, sheet pixels (feet on y 41)
LED_ROWS = [RY + 3 + 2 * j for j in range(10)]


def draw_station():
    c = Canvas(48, 40)
    # rack plinth (the rack itself is the sheet)
    c.rect(5, 34, 24, 39, "night-3")
    c.hline(5, 24, 34, "night-4")
    c.vline(5, 34, 39, "night-4")
    c.hline(7, 22, 37, "night-2")
    c.set(8, 36, "teal"); c.set(11, 36, "cyan-2")
    # floor cables and a frosted feed pipe up top
    c.hline(25, 30, 38, "night-2")
    c.hline(25, 30, 36, "cyan-1")
    c.rect(22, 3, 33, 4, "night-5")
    c.hline(22, 33, 3, "beige-1")
    c.rect(22, 3, 23, 8, "night-5")
    c.vline(22, 3, 8, "beige-1")
    for x in (25, 28, 31):
        c.set(x, 2, "ivory")                         # frost on the pipe
    c.set(23, 9, "cyan-3")
    # plinth under the cryostat
    c.rect(30, 32, 47, 39, "night-3")
    c.hline(30, 47, 32, "night-4")
    c.vline(30, 32, 39, "night-4")
    c.rect(33, 35, 44, 37, "night-2")
    for x, col in ((34, "cyan-3"), (36, "teal"), (38, "amber-3"),
                   (40, "cyan-3")):
        c.set(x, 36, col)
    # top cap
    c.rect(32, 1, 45, 4, "night-4")
    c.hline(32, 45, 1, "night-5")
    c.hline(33, 44, 4, "night-2")
    # the chandelier: gold plates narrowing down, rods, coiled lines
    for y, x0, x1 in ((7, 34, 43), (13, 35, 42), (19, 36, 41), (24, 37, 40)):
        c.hline(x0, x1, y, "amber-3")
        c.hline(x0, x1, y + 1, "amber-1")
        c.set(x0, y, "amber-4")
    for x in (35, 38, 41):                           # rods between plates
        c.vline(x, 5, 6, "amber-2")
    for x in (36, 41):
        c.vline(x, 9, 12, "amber-2")
    for x in (37, 40):
        c.vline(x, 15, 18, "amber-2")
    c.vline(38, 21, 23, "amber-2")
    c.vline(39, 21, 23, "amber-2")
    for y in range(9, 19, 2):                         # coiled coax
        c.set(38 + (y // 2) % 2, y, "amber-4")
    c.rect(38, 26, 39, 28, "cyan-2")                  # the chip
    c.set(38, 26, "cyan-3")
    c.set(39, 29, "cyan-1")
    # glass cylinder: two edges, a highlight, frost
    c.vline(32, 5, 31, "cyan-1")
    c.vline(45, 5, 31, "cyan-1")
    c.vline(33, 6, 29, "cyan-3")                     # highlight
    c.vline(44, 8, 28, "cyan-0")
    c.hline(32, 45, 31, "cyan-1")
    for x, y in ((34, 11), (43, 16), (34, 22), (43, 9), (42, 27), (35, 30),
                 (44, 30), (33, 30), (36, 31)):
        c.set(x, y, "ivory")
    c.outline()
    return c


def rack(c, dx, dy, keys, dither=False):
    for j, row in enumerate(RACK):
        for i, ch in enumerate(row):
            if ch == ".":
                continue
            col = keys.get(ch)
            x, y = RX + dx + i, RY + dy + j
            if col is None or (dither and ch == "D" and (x + y) % 2):
                continue
            c.set(x, y, col)


SOLID = {"o": "night-5", "N": "night-4", "D": "cat-2", "v": "night-4",
         "L": "teal"}
GHOST_0 = {"o": "cyan-1", "N": "cyan-1", "D": "cyan-0", "v": "cyan-1",
           "L": "cyan-3"}
GHOST_1 = {"o": "amber-1", "N": "amber-1", "D": "wine-0", "v": "amber-1",
           "L": "amber-3"}
BIT_0 = [".x.", "x.x", "x.x", ".x."]
BIT_1 = [".x", "xx", ".x", ".x"]

FRAMES = ("idle", "idle-2", "flux-1", "flux-2", "flux-3", "flux-4",
          "collapsed", "collapsed-flicker")
# (cyan dx, dy), (amber dx, dy) per frame
OFFS = {"idle": ((-3, 0), (3, 0)), "idle-2": ((-4, -1), (4, 1)),
        "flux-1": ((-7, -1), (7, 1)), "flux-2": ((-5, 1), (5, -1)),
        "flux-3": ((7, -1), (-7, 1)), "flux-4": ((5, 1), (-5, -1))}
BITS = {"flux-1": ((3, 6, 0), (22, 9, 1)), "flux-2": ((24, 4, 0), (5, 10, 1)),
        "flux-3": ((4, 3, 1), (23, 7, 0)), "flux-4": ((20, 10, 1), (7, 5, 0))}


def draw_rack(i):
    name = FRAMES[i]
    c = Canvas(32, 48)
    ghosts = Canvas(32, 48)
    if name in OFFS:
        (ax, ay), (bx, by) = OFFS[name]
        rack(ghosts, ax, ay, GHOST_0, dither=True)
        rack(ghosts, bx, by, GHOST_1, dither=True)
    elif name == "collapsed-flicker":
        rack(ghosts, 1, 0, {"o": "cyan-0", "N": "cyan-0"})
    # solid rack, outlined
    solid = Canvas(32, 48)
    rack(solid, 0, 0, SOLID)
    rnd = random.Random(i * 7 + 3)
    for j, y in enumerate(LED_ROWS):
        x = RX + 9
        if name.startswith("collapsed"):
            col = "red" if j == 4 else "night-3"
        elif name.startswith("idle"):
            col = ("cyan-3", "amber-3")[(j + i) % 2]
        else:
            col = rnd.choice(("cyan-3", "amber-3", "teal", "ivory", "cyan-3"))
        solid.set(x, y, col)
        if not name.startswith("collapsed") and (j + i) % 3 == 0:
            solid.set(RX + 2 + (j + i) % 4, y, "cyan-1")   # drive activity
    solid.outline()
    # ghosts sit behind the solid rack but over empty space
    c.paste(ghosts, 0, 0)
    c.paste(solid, 0, 0)
    for x, y, b in BITS.get(name, ()):
        glyph = Canvas(32, 48)
        glyph.stamp(x, y, BIT_0 if b == 0 else BIT_1,
                    {"x": "cyan-3" if b == 0 else "amber-4"})
        glyph.outline()
        c.paste(glyph, 0, 0)
    return c


render, composites, gifs, frames = tier_api(SLUG, draw_station, draw_rack)
same_rows(frames(), 40, 40, 9, 20)     # the solid rack's base never moves

if __name__ == "__main__":
    run_standalone(render, composites, gifs)
