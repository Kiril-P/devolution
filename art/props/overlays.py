"""TV overlays (relative to tv.png's top-left), the junior-dev station overlay
(relative to tiers/junior-dev/station.png) and the purchase sparkle."""
import math

from common import Canvas, hstrip

OFFSETS = {
    "slack-huddles": (48, -5),     # headset hung over the TV's top-right corner
    "zoom-license": (-6, -16),     # ring light clamped to the TV's top-left corner
    "stack-overflow": (29, 4),     # covers the junior dev's monitor glass (x 29-37, y 4-12)
}


class Local:
    """Draw in host (TV) coordinates onto a canvas placed at an offset."""

    def __init__(self, c, off):
        self.c, (self.ox, self.oy) = c, off

    def set(self, x, y, col):
        self.c.set(x - self.ox, y - self.oy, col)

    def rect(self, x0, y0, x1, y1, col):
        self.c.rect(x0 - self.ox, y0 - self.oy, x1 - self.ox, y1 - self.oy, col)

    def stamp(self, x, y, rows, key):
        self.c.stamp(x - self.ox, y - self.oy, rows, key)


# ---------------------------------------------------------------------------
# Slack Huddles: a headset slung over the TV corner, mic down the bezel.
# 2 frames: the "speaking" LED on the cup blinks.
# ---------------------------------------------------------------------------
HEADSET = [
    "....BBBB....",
    "...BbbbbB...",
    "..Bbd..dbB..",
    "..Bd....dB..",
    "..Bd....dB..",
    "..cdc...kKk.",
    ".cCCcc..kKk.",
    ".cCLck..kKk.",
    ".cCcck..kkk.",
    ".ccckk...k..",
    "..kkk.......",
    "...m........",
    "...m........",
    "...m........",
    "..MMM.......",
    "..MMM.......",
]


def draw_slack_huddles():
    """Headset slung over the TV's top-right corner: front cup on the right
    bezel (x 50-54), band over the corner, back cup peeking out behind the
    right edge, mic boom down the bezel. 2 frames: the speaking LED blinks."""
    frames = []
    for f in range(2):
        c = Canvas(14, 22)
        t = Local(c, OFFSETS["slack-huddles"])
        t.stamp(49, -4, HEADSET, {
            "B": "beige-1", "b": "beige-2", "d": "dusk-1", "c": "beige-1", "C": "beige-2",
            "k": "beige-0", "K": "dusk-2", "m": "night-5", "M": "cat-2",
            "L": "teal" if f == 0 else "cyan-1"})
        c.outline()
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# Zoom Pro: LED ring light on a gooseneck, clamped on the TV's top-left.
# ---------------------------------------------------------------------------
def draw_zoom_license():
    c = Canvas(18, 21)
    t = Local(c, OFFSETS["zoom-license"])
    cx, cy = 2, -9
    for y in range(-16, 0):
        for x in range(-6, 12):
            d = math.hypot(x - cx, y - cy)
            if 3.6 < d <= 6.2:
                lit = (x - cx) + (y - cy) < 0
                if d > 5.4:
                    col = "amber-3" if not lit else "amber-4"
                else:
                    col = "ivory" if lit else "amber-4"
                t.set(x, y, col)
    # LED dots around the ring
    for k in range(12):
        a = k * math.pi / 6
        x = round(cx + 4.7 * math.cos(a))
        y = round(cy + 4.7 * math.sin(a))
        t.set(x, y, "ivory")
    # gooseneck + clamp gripping the top bezel
    for x, y in ((3, -3), (3, -2), (4, -1), (5, -1)):
        t.set(x, y, "night-4")
    t.rect(5, -1, 9, 0, "night-3")
    t.set(5, -1, "night-4")
    t.rect(8, 1, 9, 3, "night-3")
    t.set(9, 3, "beige-0")                                # thumb screw
    c.outline()
    return c


# ---------------------------------------------------------------------------
# Stack Overflow tab: an orange tab on the junior dev's monitor.
# ---------------------------------------------------------------------------
def draw_stack_overflow():
    """9x9 over the monitor glass: orange tab, orange page header, a question
    line and the accepted answer (teal tick) being copied."""
    rows = [
        "aAAAAnnnn",
        "OOOOOOOOO",
        "ccccccccc",
        "cbbbbbbcc",
        "ccctccccc",
        "tctc22222",
        "ctccccccc",
        "cccc2222c",
        "ccccccccc",
    ]
    c = Canvas(9, 9)
    c.stamp(0, 0, rows, {"a": "amber-4", "A": "amber-3", "n": "night-4",
                         "O": "amber-2", "c": "cyan-0", "b": "beige-2",
                         "t": "teal", "2": "cyan-2"})
    return c


# ---------------------------------------------------------------------------
# Sparkle: 16x16, 6 frames, no outline (FX, like steam)
# ---------------------------------------------------------------------------
def draw_sparkle():
    C = 7
    frames = []

    def plus(c, n, col, tip=None):
        for i in range(-n, n + 1):
            c.set(C + i, C, col)
            c.set(C, C + i, col)
        if tip:
            for x, y in ((C - n, C), (C + n, C), (C, C - n), (C, C + n)):
                c.set(x, y, tip)

    # 0: a spark
    c = Canvas(16, 16)
    plus(c, 1, "amber-4")
    c.set(C, C, "ivory")
    frames.append(c)
    # 1: star opens
    c = Canvas(16, 16)
    plus(c, 3, "amber-4", "amber-3")
    for d in (-1, 1):
        c.set(C + d, C + d, "amber-4")
        c.set(C + d, C - d, "amber-4")
    c.set(C, C, "ivory")
    frames.append(c)
    # 2: full burst
    c = Canvas(16, 16)
    plus(c, 6, "amber-3", "amber-2")
    plus(c, 3, "amber-4")
    for d in (-1, 1):
        for e in (-1, 1):
            c.set(C + d, C + e, "amber-4")
            c.set(C + 3 * d, C + 3 * e, "cyan-3")
    c.rect(C - 1, C, C + 1, C, "ivory")
    c.rect(C, C - 1, C, C + 1, "ivory")
    frames.append(c)
    # 3: arms thin out, motes fly
    c = Canvas(16, 16)
    plus(c, 4, "amber-3", "amber-2")
    c.set(C, C, "amber-4")
    for d in (-1, 1):
        for e in (-1, 1):
            c.set(C + 5 * d, C + 5 * e, "amber-4")
            c.set(C + 2 * d, C + 2 * e, "cyan-3")
    frames.append(c)
    # 4: just a twinkle in the middle, motes at the edge
    c = Canvas(16, 16)
    plus(c, 1, "amber-3")
    c.set(C, C, "amber-4")
    for d in (-1, 1):
        for e in (-1, 1):
            c.set(C + 6 * d, C + 6 * e, "amber-3")
    c.set(C, C - 6, "cyan-3")
    c.set(C + 6, C, "cyan-3")
    frames.append(c)
    # 5: fading motes
    c = Canvas(16, 16)
    for d in (-1, 1):
        for e in (-1, 1):
            c.set(C + 7 * d, C + 7 * e, "amber-1")
    c.set(C, C - 7, "cyan-1")
    c.set(C + 7, C, "cyan-1")
    c.set(C, C, "amber-2")
    frames.append(c)
    return hstrip(frames)


def render():
    return {
        "slack-huddles.png": draw_slack_huddles(),
        "zoom-license.png": draw_zoom_license(),
        "stack-overflow.png": draw_stack_overflow(),
        "sparkle.png": draw_sparkle(),
    }
