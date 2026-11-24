"""Senior 10x Engineer: dark desk with a vertical monitor, an RGB mechanical
keyboard, a pyramid of energy-drink cans and a glowing tower PC (48x40), and
a seated sheet (8 x 32x48) in a gaming chair: idle x2, furious typing x4
(big hand travel, head jabs forward, sparks off the keys), slack x2 = arms
crossed, chin up, smug, with an anime glint on the glasses.

Ginger man bun, beard, cyan-tinted glasses and a wine flannel, as in
portraits/senior-10x.png, plus huge headphones.

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from pix import Canvas, hstrip  # noqa: E402
from people import SKIN, arm, body  # noqa: E402

TIER = "senior-10x"
SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("wine-2", "wine-3", "wine-1"),           # flannel, plaid added
    "pants": ("night-4", "night-5", "night-3"),        # jeans
    "shoes": ("beige-0", "beige-1"),
    "hair": {"a": "amber-2", "A": "amber-3", "h": "amber-1",
             "u": "amber-1", "U": "amber-2",           # bun
             "b": "amber-1", "B": "amber-2",           # beard
             "g": "cat-0", "G": "cyan-2", "L": "cyan-3"},
}

HEAD = [
    "..uu...........",
    ".uUUu..........",
    "..uuaaaaa......",
    ".haAAAAaaaa....",
    ".hAAaaaaaaaa...",
    "hhaaaaasssss...",
    "hhaaSgggGGLsc..",
    "hhakSsssGGGss..",
    "hhaBbsssssssss.",
    ".hbbbbbbbbbs...",
    "..bbbbbbbbb....",
    "...bbbBbbb.....",
    "....bbbb.......",
]
HEAD_GLINT = [r for r in HEAD]
HEAD_GLINT[6] = "hhaaSgggLLLsc.."
HEAD_GLINT[7] = "hhakSsssLGGss.."
SPARK = {"o": "amber-4", "i": "ivory"}


def plaid(c, bob):
    """Flannel: one darker vertical and two horizontal bands on the torso,
    crossing in a darker check. Drawn before the arms so sleeves stay plain."""
    for y in range(21 + bob, 33):
        for x in range(6, 17):
            v, h = x == 11, y in (26, 30)
            if c.get(x, y) in ("wine-2", "wine-3") and (v or h):
                c.set(x, y, "wine-0" if v and h else "wine-1")


def draw_chair(c):
    """Gaming chair with a tall back and headrest (same in every frame)."""
    c.rect(1, 14, 5, 33, "cat-2")
    c.rect(2, 12, 5, 13, "cat-2")                     # headrest
    c.vline(1, 14, 33, "dusk-1")
    c.hline(2, 4, 12, "dusk-1")
    c.vline(3, 16, 32, "cyan-1")                      # racing stripe
    c.set(3, 15, "cyan-2")
    c.rect(4, 34, 6, 35, "night-2")
    c.rect(5, 35, 17, 36, "cat-2")                    # seat
    c.hline(5, 17, 35, "dusk-1")
    c.rect(10, 37, 11, 43, "night-2")
    c.hline(5, 16, 44, "night-3")
    for wx in (5, 10, 16):
        c.set(wx, 45, "night-4")


def draw_station():
    c = Canvas(48, 40)
    # dark desk on T legs
    c.rect(19, 18, 47, 19, "night-3")
    c.hline(19, 47, 18, "night-4")
    c.hline(19, 47, 20, "night-2")
    for lx in (21, 45):
        c.rect(lx, 21, lx + 1, 38, "night-2")
        c.vline(lx, 21, 38, "night-3")
        c.hline(lx - 2, lx + 3, 39, "night-2")
    # tower PC under the desk, RGB strip
    c.rect(33, 25, 41, 39, "night-2")
    c.vline(33, 25, 39, "night-3")
    c.hline(33, 41, 25, "night-3")
    c.vline(40, 27, 37, "cyan-2")
    c.set(40, 27, "cyan-3")
    c.set(35, 27, "amber-3")                          # power LED
    for y in (30, 32, 34):
        c.hline(35, 37, y, "cat-2")                   # vents
    # RGB mechanical keyboard
    c.hline(19, 29, 17, "night-2")
    for i, col in enumerate(("cyan-2", "teal", "cyan-3", "amber-3", "wine-3",
                             "cyan-2", "teal", "amber-3", "cyan-3", "wine-3")):
        c.set(20 + i, 16, col)
    # vertical monitor
    c.rect(29, 0, 36, 14, "night-2")
    c.vline(29, 0, 14, "night-3")
    c.rect(30, 1, 35, 13, "cyan-0")
    for y, x0, n, col in ((2, 30, 3, "wine-3"), (3, 31, 4, "cyan-2"),
                          (4, 31, 2, "teal"), (5, 32, 3, "cyan-2"),
                          (6, 32, 2, "amber-3"), (7, 31, 4, "cyan-2"),
                          (8, 30, 2, "teal"), (9, 31, 3, "cyan-2"),
                          (10, 32, 3, "cyan-3"), (11, 31, 2, "amber-3"),
                          (12, 30, 4, "cyan-2")):
        c.hline(x0, x0 + n - 1, y, col)
    c.rect(32, 15, 33, 16, "night-3")                 # stand
    c.hline(31, 34, 17, "night-3")
    # energy-drink pyramid
    def can(x, y, body_col, hi, lo, logo):
        c.rect(x, y + 1, x + 2, y + 4, body_col)
        c.vline(x, y + 1, y + 4, hi)
        c.vline(x + 2, y + 1, y + 4, lo)
        c.hline(x, x + 2, y, "beige-1")
        c.set(x + 1, y + 2, logo)
    red = ("red", "wine-3", "wine-2", "amber-4")
    for x in (37, 40, 43):
        can(x, 13, *red)
    can(38, 8, *red)
    can(41, 8, "cyan-1", "cyan-2", "cyan-0", "cyan-3")
    can(40, 3, *red)
    c.outline()
    return c


S, FS = (12, 23), (15, 22)
FRAMES = ("idle", "idle-breath", "type-1", "type-2", "type-3", "type-4",
          "smug", "smug-glint")


def draw_senior(i):
    name = FRAMES[i]
    head, hxy, bob, far, sparks = HEAD, (6, 9), 0, (), None
    if name.startswith("idle"):
        bob = -1 if name == "idle-breath" else 0
        arms = [(S, (13, 29), (20, 26))]
        hxy = (6, 9 + bob)
    elif name.startswith("type"):
        k = int(name[-1])
        near_x, far_x = (20, 24) if k <= 2 else (23, 27)
        near_up = k in (1, 3)
        arms = [(S, (14, 28), (near_x, 19 if near_up else 22))]
        far = [(FS, (17, 28), (far_x, 22 if near_up else 19))]
        hxy = (6, 9) if near_up else (7, 10)          # jabs at the screen
        hx = far_x if near_up else near_x             # the striking hand
        sparks = [(hx + 2, 21, "o"), (hx + 3, 19, "i"), (hx - 1, 20, "o")]
    else:  # arms crossed, chin up
        head = HEAD if name == "smug" else HEAD_GLINT
        hxy = (5, 8)
        far = [(FS, (17, 29), (16, 26))]
        arms = [(S, (13, 30), (10, 27))]

    c = Canvas(32, 48)
    draw_chair(c)
    for (sx_, sy), e, h in far:
        arm(c, STYLE, (sx_, sy + bob), e, h, far=True)
    body(c, STYLE, bob)
    plaid(c, bob)
    for (sx_, sy), e, h in arms:
        arm(c, STYLE, (sx_, sy + bob), e, h)
    if name.startswith("smug"):                       # folded forearm on top
        c.hline(10, 16, 27, "wine-2")
        c.hline(10, 16, 28, "wine-1")
        c.hline(11, 15, 26, "wine-3")
        c.rect(16, 26, 17, 27, "skin-2")              # far hand tucked
        c.set(17, 27, "skin-1")
    x, y = hxy
    c.stamp(x, y, head, {**SKIN, **STYLE["hair"]})
    # huge headphones
    c.vline(x + 5, y, y + 3, "night-4")              # band over the crown
    c.hline(x + 5, x + 7, y - 1, "night-4")
    c.set(x + 6, y - 1, "night-5")
    c.rect(x + 2, y + 4, x + 5, y + 9, "night-4")    # ear cup
    c.vline(x + 2, y + 5, y + 8, "night-5")
    c.vline(x + 5, y + 4, y + 9, "night-3")
    c.set(x + 2, y + 4, "night-3"); c.set(x + 2, y + 9, "night-3")
    c.set(x + 3, y + 6, "cyan-2"); c.set(x + 4, y + 7, "cyan-2")
    c.outline()
    if sparks:                                        # no outline on sparks
        for sx_, sy, k in sparks:
            c.set(sx_, sy, SPARK[k])
    if name == "smug-glint":
        cx, cy = x + 12, y + 3
        for dx, dy in ((0, 0), (1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(cx + dx, cy + dy, "ivory")
    return c


frame = draw_senior


def render():
    return {
        f"frontend/src/assets/tiers/{TIER}/station.png": draw_station(),
        f"frontend/src/assets/tiers/{TIER}/sheet.png":
            hstrip([frame(i) for i in range(8)]),
    }


def composites():
    from tiers_a import at_station
    st = draw_station()
    return {TIER: hstrip([at_station(st, frame(i)) for i in range(8)])}


def gifs():
    from tiers_a import standard_gif
    return {TIER: standard_gif(draw_station(), [frame(i) for i in range(8)])}


if __name__ == "__main__":
    import tiers_a
    tiers_a.write(sys.modules[__name__], TIER)
