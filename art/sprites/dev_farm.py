"""Outsourced Dev Farm: wooden desk with a wide monitor full of tiny video-call
faces and a desk globe (48x40), and a seated sheet (8 x 32x48) of the account
manager who runs the call: idle x2, talking + typing x4 (headset mic, mouth
flapping), slack x2 = asleep on the call, chin down, a z rising.

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from pix import Canvas, hstrip  # noqa: E402
from people import person  # noqa: E402

TIER = "dev-farm"
SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("cyan-1", "cyan-2", "cyan-0"),
    "forearm": "skin-2",                               # sleeves rolled up
    "pants": ("beige-1", "beige-2", "beige-0"),        # office khakis
    "shoes": ("amber-0", "amber-1"),
    "hair": {"h": "amber-0", "H": "amber-1"},
}

HEAD = [
    "....hhhhh......",
    "..hhHHHhhhh....",
    ".hhHHhhhhhhh...",
    ".hhhhhhhhhhhh..",
    ".hhhhhhhhssss..",
    "hhhhhsssssss...",
    "hhhhSsssesssc..",
    "hhhkSsssessss..",
    "hhhSSssssssss..",
    ".hhSssssssms...",
    "..hSSsssss.....",
    "...SSSSss......",
    ".....SSS.......",
]
HEAD_ASLEEP = [r for r in HEAD]
HEAD_ASLEEP[6] = "hhhhSsssssssc.."
HEAD_ASLEEP[7] = "hhhkSssseesss.."
Z4 = ["zzz", "..z", ".z.", "zzz"]


def draw_chair(c):
    """Mesh office chair, part of the sheet (identical in every frame)."""
    c.rect(1, 20, 5, 33, "dusk-1")                    # mesh back
    c.vline(1, 20, 33, "dusk-2")
    c.hline(2, 4, 20, "dusk-2")
    for y in (23, 26, 29):                            # mesh weave
        c.hline(2, 4, y, "dusk-0")
    c.rect(4, 34, 6, 35, "night-2")
    c.rect(5, 35, 17, 36, "dusk-1")                   # seat
    c.hline(5, 17, 35, "dusk-2")
    c.rect(10, 37, 11, 43, "night-2")
    c.hline(5, 16, 44, "night-3")
    for wx in (5, 10, 16):
        c.set(wx, 45, "night-4")


# 3 x 2 grid of video tiles: (background, hair, skin, shirt)
TILES = [
    ("cyan-1", "amber-0", "skin-2", "cyan-3"),
    ("wine-1", "cat-1", "skin-0", "amber-2"),
    ("night-3", None, None, None),                    # camera off
    ("dusk-1", "beige-2", "skin-1", "night-5"),
    ("amber-0", "cat-1", "skin-1", "wine-3"),
    ("cyan-0", "amber-1", "skin-2", "beige-2"),
]


def draw_station():
    c = Canvas(48, 40)
    # wooden desk with solid side panels
    c.rect(22, 18, 47, 19, "amber-1")
    c.hline(22, 47, 18, "amber-2")
    c.hline(22, 47, 20, "amber-0")
    for px in (24, 43):
        c.rect(px, 21, px + 3, 39, "amber-0")
        c.vline(px, 21, 39, "amber-1")
    c.hline(28, 42, 30, "amber-0")                    # back rail
    # keyboard
    c.hline(22, 29, 17, "night-5")
    c.hline(23, 28, 16, "night-4")
    # wide monitor: the call
    c.rect(25, 2, 40, 13, "night-3")
    c.vline(25, 2, 13, "night-4")
    c.hline(25, 40, 2, "night-4")
    c.rect(26, 3, 39, 12, "night-0")
    for i, (bg, hair, skin, shirt) in enumerate(TILES):
        x, y = 26 + (i % 3) * 5, 3 + (i // 3) * 5
        c.rect(x, y, x + 3, y + 3, bg)
        if hair is None:                              # camera off: a dim head
            c.rect(x + 1, y + 1, x + 2, y + 2, "dusk-3")
            c.hline(x, x + 3, y + 3, "dusk-3")
            continue
        c.hline(x + 1, x + 2, y, hair)
        c.rect(x + 1, y + 1, x + 2, y + 2, skin)
        c.set(x + 1, y + 1, hair)
        c.hline(x, x + 3, y + 3, shirt)
    c.set(39, 3, "red")                               # REC dot
    c.rect(32, 14, 33, 16, "night-2")                 # stand
    c.hline(30, 35, 17, "night-3")
    # desk globe: twelve time zones
    c.ellipse(41, 8, 46, 13, "cyan-1")
    c.set(42, 9, "cyan-2"); c.set(43, 9, "cyan-2")
    c.rect(42, 10, 43, 11, "teal")
    c.set(45, 11, "teal"); c.set(44, 12, "teal"); c.set(45, 10, "teal")
    c.set(46, 12, "cyan-0"); c.set(45, 13, "cyan-0")
    c.set(46, 8, "amber-3"); c.set(47, 9, "amber-3")  # meridian ring
    c.vline(47, 10, 12, "amber-3"); c.set(46, 14, "amber-3")
    c.vline(44, 14, 16, "amber-2")                    # post
    c.hline(42, 46, 17, "amber-2")                    # base
    c.outline()
    return c


S, FS = (12, 23), (15, 22)
LIFT, STRIKE = 20, 22
FRAMES = ("idle", "idle-breath", "talk-1", "talk-2", "talk-3", "talk-4",
          "asleep", "asleep-deep")


def draw_manager(i):
    name = FRAMES[i]
    head, hxy, bob, far, talking = HEAD, (6, 9), 0, (), False
    if name.startswith("idle"):
        bob = -1 if name == "idle-breath" else 0
        arms = [(S, (13, 29), (21, 26))]
        hxy = (6, 9 + bob)
    elif name.startswith("talk"):
        k = int(name[-1])
        near_x, far_x = (21, 25) if k <= 2 else (23, 26)
        near_up = k in (1, 3)
        arms = [(S, (14, 28), (near_x, LIFT if near_up else STRIKE))]
        far = [(FS, (17, 28), (far_x, STRIKE if near_up else LIFT))]
        hxy = (6, 9 if near_up else 10)
        talking = k in (1, 4)
    else:  # asleep on the call: chin on chest, hands slack on the desk
        head = HEAD_ASLEEP
        arms = [(S, (13, 29), (20, 27))]
        hxy = (7, 11) if name == "asleep" else (7, 12)
        talking = True                                # mouth hangs open

    def headset(c):
        x, y = hxy
        for yy in range(y - 1, y + 6):                # band over the crown
            c.set(x + 5, yy, "night-5")
        c.set(x + 6, y - 1, "night-5")
        c.set(x + 4, y - 1, "night-5")
        c.rect(x + 3, y + 5, x + 5, y + 8, "cat-2")   # ear cup
        c.set(x + 3, y + 5, "night-5")
        c.line(x + 6, y + 9, x + 9, y + 11, "night-5")  # mic boom
        c.set(x + 10, y + 11, "red" if talking else "wine-2")
        if talking:
            c.set(x + 10, y + 9, "cat-0")
            c.set(x + 10, y + 10, "skin-0")

    c = person(STYLE, head, hxy, arms, headset, draw_chair, bob=bob,
               far_arms=far)
    if name == "asleep":                              # z, drawn after outline
        c.stamp(22, 6, Z4, {"z": "dusk-3"})
    elif name == "asleep-deep":
        c.stamp(24, 2, Z4, {"z": "beige-2"})
        c.set(21, 8, "dusk-3")
    return c


frame = draw_manager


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
