"""Singularity Core: a stepped plinth with an emitter dish, and a dot-matrix
printer that will not stop printing its notes on your code, the fanfold
piling up on the floor in red ink (48x40). The sheet (8 x 32x48) is the core
itself: an amber orb floating over the dish inside a tilted cyan ring, the
same orb-and-ring as the portrait.

Frames: idle x2 (eye closed, glow pulses), work x4 (the eye opens and reads
left to right, the ring's bright spark travels round), slack x2 (payroll
bounced: the orb dims, the ring goes slate grey and barely moves, the eye
gives you a half-lidded look).

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
import math

from pix import Canvas
from tiers_b_kit import ring_points, run_standalone, tier_api

SLUG = "singularity"
SHEET_OFFSET = (0, -8)

CX, CY = 15.5, 20.5            # orb centre, sheet pixels
R = 7.5                        # orb radius
RING = dict(rx=14.0, ry=4.5, tilt=-0.26)


def draw_station():
    c = Canvas(48, 40)
    # stepped plinth under the orb
    c.rect(5, 35, 26, 39, "night-3")
    c.hline(5, 26, 35, "night-4")
    c.vline(5, 35, 39, "night-4")
    c.rect(8, 31, 23, 34, "night-4")
    c.hline(8, 23, 31, "night-5")
    c.vline(8, 31, 34, "night-5")
    c.rect(11, 28, 20, 30, "night-3")                 # emitter dish
    c.hline(10, 21, 28, "night-5")
    c.hline(12, 19, 27, "cyan-1")
    c.hline(14, 17, 27, "cyan-2")
    c.hline(13, 18, 29, "cyan-0")
    for x in (10, 14, 18, 22):                        # status lights
        c.set(x, 33, "amber-3" if x != 18 else "teal")
    c.hline(7, 24, 37, "night-2")                     # plinth seam
    # cable to the printer
    c.hline(27, 33, 38, "night-2")
    c.set(27, 37, "night-2")
    # printer on a little stand
    c.rect(32, 18, 46, 24, "beige-1")
    c.hline(32, 46, 18, "beige-2")
    c.vline(46, 19, 24, "beige-0")
    c.hline(33, 45, 24, "beige-0")
    c.hline(35, 43, 20, "night-2")                    # paper slot
    c.set(44, 22, "teal"); c.set(42, 22, "amber-3")   # lights
    c.vline(34, 25, 39, "night-4")                    # stand legs
    c.vline(44, 25, 39, "night-4")
    c.hline(34, 44, 30, "night-3")
    # the notes: paper rising out of the slot and folding down the front
    c.rect(36, 13, 42, 19, "ivory")
    c.hline(36, 42, 13, "beige-2")
    for y in (15, 17):
        c.hline(37, 41, y, "beige-1")
    c.set(38, 15, "red"); c.set(39, 15, "red"); c.set(40, 17, "red")
    c.set(41, 14, "red")
    # ...and down to the floor in a long strip
    c.vline(32, 21, 23, "ivory")
    c.rect(30, 23, 31, 33, "ivory")
    c.vline(30, 23, 33, "beige-2")
    for y in (25, 28, 31):
        c.set(31, y, "red")
    # pile on the floor, every page marked up
    c.rect(35, 33, 43, 39, "ivory")
    for y in (34, 36, 38):
        c.hline(35, 43, y, "beige-2")
    for x, y in ((37, 35), (38, 35), (41, 37), (36, 37), (40, 39), (42, 35)):
        c.set(x, y, "red")
    c.rect(29, 34, 33, 39, "ivory")                  # a second, smaller pile
    c.hline(29, 33, 36, "beige-2")
    c.hline(29, 33, 38, "beige-2")
    c.set(31, 35, "red"); c.set(30, 37, "red")
    c.outline()
    return c


FRAMES = ("idle", "idle-pulse", "read-1", "read-2", "read-3", "read-4",
          "slack", "slack-2")
LIVE = {"o0": "amber-2", "o1": "amber-3", "o2": "amber-4", "glow": "dusk-1",
        "ring": "cyan-3", "back": "cyan-1", "spark": "ivory"}
DIM = {"o0": "amber-0", "o1": "amber-1", "o2": "amber-2", "glow": None,
       "ring": "night-5", "back": "night-4", "spark": "beige-1"}


def orb_pixels():
    out = []
    for y in range(48):
        for x in range(32):
            d = math.hypot(x - CX, y - CY)
            if d <= R:
                out.append((x, y, d))
    return out


def draw_core(i):
    name = FRAMES[i]
    pal = DIM if name.startswith("slack") else LIVE
    c = Canvas(32, 48)
    pts = ring_points(CX, CY, **RING)
    # travelling spark angle (ring rotates); slack barely moves
    spark = {"idle": 0.3, "idle-pulse": 0.9, "read-1": 1.5, "read-2": 3.0,
             "read-3": 4.5, "read-4": 6.0, "slack": 2.2, "slack-2": 2.4}[name]

    # soft glow halo (no outline): dithered ring around the orb
    if pal["glow"]:
        rg = R + (3.2 if name == "idle-pulse" else 2.2)
        for y in range(48):
            for x in range(32):
                d = math.hypot(x - CX, y - CY)
                if R < d <= rg and (x + y) % 2 == 0:
                    c.set(x, y, pal["glow"])
    # back half of the ring, behind the orb
    for x, y, a in pts:
        if math.sin(a) < 0:
            c.set(x, y, pal["back"])
    # orb with cat-0 outline (drawn on its own layer, like the portrait)
    o = Canvas(32, 48)
    for x, y, d in orb_pixels():
        o.set(x, y, pal["o0"])
        if d <= R - 1 and (x - CX) + (y - CY) < 3:
            o.set(x, y, pal["o1"])
        if math.hypot(x - CX + 1.5, y - CY + 1.5) <= R - 2.5:
            o.set(x, y, pal["o2"])
    # the eye
    if name.startswith("read"):
        k = int(name[-1])
        px = {1: -2, 2: 0, 3: 2, 4: 2}[k]               # reads left to right
        o.ellipse(int(CX - 3.5), int(CY - 2.5), int(CX + 3.5), int(CY + 2.5),
                  "cyan-2")
        o.ellipse(int(CX - 2.5), int(CY - 1.5), int(CX + 2.5), int(CY + 1.5),
                  "cyan-1")
        ex, ey = int(CX) + px, int(CY)
        o.rect(ex - 1, ey - 1, ex, ey, "cat-0")       # pupil
        o.set(ex - 2, ey - 2, "ivory") if k != 4 else None
        if k == 4:                                      # squint at line end
            o.hline(int(CX - 3), int(CX + 3), int(CY - 2), pal["o1"])
            o.hline(int(CX - 2), int(CX + 2), int(CY - 1), pal["o0"])
    elif name.startswith("slack"):                      # half-lidded stare
        o.ellipse(int(CX - 3.5), int(CY - 1.5), int(CX + 3.5), int(CY + 2.5),
                  "cyan-1")
        ex, ey = int(CX), int(CY) + 1
        o.rect(ex - 1, ey - 1, ex, ey, "cat-0")
        o.hline(int(CX - 4), int(CX + 4), int(CY - 1), "amber-0")   # lid
        if name == "slack-2":
            o.hline(int(CX - 3), int(CX + 3), int(CY), "amber-0")
    else:                                               # closed: a calm seam
        o.hline(int(CX - 4), int(CX + 4), int(CY), "amber-1")   # lid slit
        o.hline(int(CX - 2), int(CX + 2), int(CY + 1), pal["o0"])
    o.set(int(CX - 3), int(CY - 4), "ivory")          # glint
    o.set(int(CX - 4), int(CY - 3), "ivory")
    o.outline()
    c.paste(o, 0, 0)
    # front half of the ring, over the orb, with the travelling spark
    for x, y, a in pts:
        if math.sin(a) >= 0:
            c.set(x, y, pal["ring"])
    for x, y, a in pts:
        da = (a - spark) % (2 * math.pi)
        if da < 0.35 or da > 2 * math.pi - 0.15:
            c.set(x, y, pal["spark"])
    # levitation motes rising off the dish (sheet y 34 = dish top)
    if not name.startswith("slack"):
        for x, y0 in ((12, 33), (16, 32), (19, 33)):
            y = y0 - (i % 2) * 2
            c.set(x, y, "cyan-2")
    else:
        c.set(16, 33, "cyan-0")
    return c


SEQ = ([(0, 700), (1, 700)] * 2 + [(f, 120) for f in (2, 3, 4, 5)] * 4
       + [(6, 600), (7, 600)] * 3)
render, composites, gifs, frames = tier_api(SLUG, draw_station, draw_core, SEQ)

if __name__ == "__main__":
    run_standalone(render, composites, gifs)
