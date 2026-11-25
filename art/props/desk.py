"""Desk props, placed relative to founder/desk.png (80x64).

Desk landmarks (art/sprites/founder.py): desk top y 40-42, front apron y 43-46,
legs x 6-9 and 58-61 (y 47-63), CRT front x 30-53 / y 17-36 (screen x 33-50,
y 19-32), keyboard x 31-50 / y 41-44, mug x 56-62 / y 36-41, founder frame at
(12, 16) (32x48, so x 12-43).
"""
import os

from PIL import Image

from common import Canvas, hstrip, text3, ROOT, PALETTE, rgb

DESK_PNG = os.path.join(ROOT, "frontend", "src", "assets", "founder", "desk.png")

# name -> (x, y) of the sprite's top-left in desk pixels
OFFSETS = {
    "mech-keyboard": (31, 38),
    "second-monitor": (53, 13),
    "standing-desk": (3, 43),
    "payroll-software": (-16, 40),
}


def load_canvas(path):
    """Read a palette PNG back into a Canvas of palette names."""
    inv = {rgb(k): k for k in PALETTE}
    im = Image.open(path).convert("RGBA")
    c = Canvas(*im.size)
    for y in range(im.height):
        for x in range(im.width):
            p = im.getpixel((x, y))
            if p[3]:
                c.px[y][x] = inv[p[:3]]
    return c


# ---------------------------------------------------------------------------
# Mechanical keyboard: chunky, dark case, RGB under-glow cycling. 4 frames.
# ---------------------------------------------------------------------------
GLOW = ["red", "red", "amber-3", "amber-3", "teal", "teal", "cyan-2", "cyan-2"]


def draw_mech_keyboard():
    """25x8: two rows of tall caps (lit top + front face), RGB strip below."""
    frames = []
    for f in range(4):
        c = Canvas(25, 8)
        c.rect(1, 1, 23, 6, "night-1")                   # case
        c.hline(1, 23, 1, "night-3")
        c.vline(1, 1, 6, "night-3")
        c.hline(1, 23, 6, "night-2")
        # row A: caps at pitch 3 (2 px wide), top + front
        for x in range(2, 22, 3):
            c.hline(x, x + 1, 2, "beige-3")
            c.hline(x, x + 1, 3, "beige-1")
        # row B: offset caps, long space bar in the middle
        for x in range(3, 22, 3):
            if 8 <= x <= 15:
                continue
            c.hline(x, x + 1, 4, "beige-2")
            c.hline(x, x + 1, 5, "beige-0")
        c.hline(8, 16, 4, "ivory")
        c.hline(8, 16, 5, "beige-1")
        # accents: amber escape, cyan enter
        c.hline(2, 3, 2, "amber-3"); c.hline(2, 3, 3, "amber-1")
        c.hline(21, 22, 4, "cyan-2"); c.hline(21, 22, 5, "cyan-1")
        c.outline()
        # RGB under-glow on the desk's front lip, cycling 2 px a frame
        for x in range(1, 24):
            c.set(x, 7, GLOW[(x + 2 * f) % len(GLOW)])
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# Second monitor: one for code, one for doubt. 3 frames of scrolling code.
# The desk's mug is redrawn in front so it stays visible (steam unchanged).
# ---------------------------------------------------------------------------
CODE = [  # (indent, length, colour); 6 lines, 2 lines scroll past per frame
    (0, 6, "teal"), (2, 8, "cyan-2"), (2, 4, "cyan-2"),
    (4, 6, "red"), (2, 7, "cyan-2"), (0, 3, "amber-3"),
]


def draw_second_monitor():
    desk = load_canvas(DESK_PNG)
    ox, oy = OFFSETS["second-monitor"]
    frames = []
    for f in range(3):
        c = Canvas(26, 29)
        # panel, local coords: x 1-20, y 2-17; side depth x 21-22
        X0, X1, Y0, Y1 = 2, 20, 2, 17
        c.rect(X0, Y0, X1, Y1, "night-3")
        c.hline(X0, X1, Y0, "night-4")
        c.vline(X0, Y0, Y1, "night-4")
        c.hline(X0 + 1, X1, Y1, "night-2")
        for i in range(2):                               # side face, receding
            x = X1 + 1 + i
            c.vline(x, Y0 + 1 + i, Y1 - 1 - i, "night-1")
        # screen
        SX0, SY0, SX1, SY1 = 4, 4, 18, 15
        c.rect(SX0, SY0, SX1, SY1, "cyan-0")
        c.hline(SX0, SX1, SY0, "night-1")                # top inner shadow
        lines = CODE * 3
        start = 2 * f
        for i in range(6):
            ind, n, col = lines[start + i]
            y = SY0 + 1 + i * 2
            c.hline(SX0 + 1 + ind, min(SX1 - 1, SX0 + ind + n), y, col)
        c.set(SX0 + 1, SY1 - 1, "cyan-3")                # cursor
        c.set(SX1, SY0 + 1, "cyan-1")                    # glare
        # sticky note on the corner with a question mark
        c.rect(16, 1, 19, 4, "amber-4")
        c.hline(16, 19, 4, "amber-3")
        c.set(17, 2, "amber-1"); c.set(18, 2, "amber-1"); c.set(18, 3, "amber-1")
        # neck + foot (foot mostly hidden behind the mug)
        c.rect(6, 18, 7, 26, "night-2")
        c.vline(6, 18, 26, "night-3")
        c.rect(3, 26, 10, 27, "night-3")
        c.hline(3, 10, 26, "night-4")
        c.outline()
        # the mug, copied pixel for pixel from desk.png, drawn in front
        for y in range(35, 42):
            for x in range(55, 64):
                col = desk.get(x, y)
                if col and col not in ("amber-1", "amber-2", "amber-3", "amber-0"):
                    c.set(x - ox, y - oy, col)
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# Standing desk: telescopic steel legs, T feet, a height controller. 2 frames.
# You stand. Briefly: the display reads 72, then 73.
# ---------------------------------------------------------------------------
def draw_standing_desk():
    ox, oy = OFFSETS["standing-desk"]
    frames = []
    for f in range(2):
        c = Canvas(72, 21)

        def L(x, y):
            return x - ox, y - oy

        for lx in (6, 58):
            # upper tube (wider), x lx-1..lx+4, y 47-53
            x0, y0 = L(lx - 1, 47)
            x1, y1 = L(lx + 4, 53)
            c.rect(x0, y0, x1, y1, "night-4")
            c.vline(x0, y0, y1, "night-5")
            c.vline(x0 + 1, y0, y1, "beige-1")
            c.vline(x1, y0, y1, "night-3")
            c.hline(x0, x1, y1, "night-2")                 # collar shadow
            # lower tube, x lx..lx+3, y 54-60
            x0, y0 = L(lx, 54)
            x1, y1 = L(lx + 3, 60)
            c.rect(x0, y0, x1, y1, "night-3")
            c.vline(x0, y0, y1, "night-5")
            c.vline(x1, y0, y1, "night-2")
            # T foot
            x0, y0 = L(lx - 2, 61)
            x1, y1 = L(lx + 5, 62)
            c.rect(x0, y0, x1, y1, "night-3")
            c.hline(x0, x1, y0, "night-4")
            c.set(x0, y1 + 1, "cat-1")
            c.set(x1, y1 + 1, "cat-1")
        # height controller hanging off the right corner
        x0, y0 = L(63, 43)
        c.rect(x0, y0, x0 + 9, y0 + 6, "night-3")
        c.hline(x0, x0 + 9, y0, "night-4")
        c.vline(x0, y0, y0 + 6, "night-4")
        c.rect(x0 + 1, y0 + 1, x0 + 8, y0 + 5, "night-0")
        text3(c, x0 + 2, y0 + 1, "72" if f == 0 else "73", "teal")
        c.outline()
        # keep the outline off the desk's apron (rows above the legs)
        for y in range(0, 47 - oy):
            for x in range(c.w):
                if c.get(x, y) == "cat-0" and x < L(60, 0)[0]:
                    c.set(x, y, None)
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# Payroll software: dot-matrix printer on the floor, printing paycheques.
# 4 frames: the paper feeds up 2 px a frame, the head travels, the LED blinks.
# ---------------------------------------------------------------------------
def draw_payroll():
    frames = []
    for f in range(4):
        c = Canvas(20, 24)
        # printer body: top face y 12-13, front y 14-21
        c.rect(1, 12, 18, 21, "beige-2")
        c.rect(1, 12, 18, 13, "beige-3")
        c.hline(1, 18, 21, "beige-1")
        c.vline(18, 12, 21, "beige-1")
        c.vline(1, 12, 20, "ivory")
        # paper slot + travelling print head
        c.hline(4, 15, 13, "night-1")
        hx = (4, 8, 12, 8)[f]
        c.rect(hx, 12, hx + 2, 13, "night-3")
        c.set(hx, 12, "night-4")
        # front: vents and control panel
        for vx in range(4, 11, 2):
            c.set(vx, 17, "beige-1")
            c.set(vx, 18, "beige-1")
        c.rect(13, 16, 16, 18, "beige-1")
        c.set(14, 17, "amber-3" if f % 2 == 0 else "amber-0")
        c.set(15, 17, "teal")
        # platen knob on the left side
        c.rect(0, 14, 0, 16, "night-3")
        # feet
        c.set(2, 22, "night-2"); c.set(17, 22, "night-2")
        # paper rising out of the slot, folding back over
        PX0, PX1 = 6, 13
        c.rect(PX0, 2, PX1, 12, "ivory")
        c.rect(PX0 + 1, 0, PX1 + 1, 1, "ivory")           # curl over the top
        c.hline(PX0 + 1, PX1 + 1, 0, "beige-3")
        c.vline(PX1, 2, 12, "beige-2")
        for y in range(0, 13):
            phase = (y + 2 * f) % 8
            # tractor holes on both edges
            if phase % 2 == 0 and y >= 2:
                c.set(PX0, y, "beige-1")
                c.set(PX1, y, "beige-1")
            # green-bar bands
            if phase < 4 and y >= 2:
                for x in range(PX0 + 1, PX1):
                    if c.get(x, y) == "ivory":
                        c.set(x, y, "beige-3")
            # printed: a $ and an amount on each cheque
            if phase == 1 and y >= 2:
                c.set(PX0 + 2, y, "amber-2")
                c.hline(PX0 + 4, PX0 + 6, y, "night-4")
            if phase == 5 and y >= 2:
                c.hline(PX0 + 2, PX0 + 4, y, "beige-0")
        c.outline()
        # paycheque pile on the floor, zig-zag folded
        c.rect(0, 22, 7, 23, "ivory")
        c.hline(0, 7, 23, "beige-2")
        c.set(7, 22, "beige-2")
        c.set(3, 22, "beige-3")
        frames.append(c)
    return hstrip(frames)


def render():
    return {
        "mech-keyboard.png": draw_mech_keyboard(),
        "second-monitor.png": draw_second_monitor(),
        "standing-desk.png": draw_standing_desk(),
        "payroll-software.png": draw_payroll(),
    }
