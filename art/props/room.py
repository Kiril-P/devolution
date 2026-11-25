"""Room props with fixed sizes (frontend/src/scene/layout.ts ROOM_PROP_SIZE).

tv (56x36) + tv-idle (4 x 45x23), invoice (20x24), calendar (20x24),
neon (4 x 56x16), ci-lamp (6 x 12x24), rack (4 x 28x56).
"""
from common import Canvas, hstrip, text3

# TV screen (tiles are drawn here by the scene code): x, y, w, h in tv.png.
TV_SCREEN = (5, 5, 45, 23)


# ---------------------------------------------------------------------------
# TV
# ---------------------------------------------------------------------------
def draw_tv():
    c = Canvas(56, 36)
    X0, X1, Y0, Y1 = 1, 54, 2, 30                     # body
    c.rect(X0, Y0, X1, Y1, "night-2")
    c.hline(X0, X1, Y0, "night-4")                    # lit top edge
    c.vline(X0, Y0, Y1, "night-4")                    # lit left edge
    c.hline(X0 + 1, X1, Y0 + 1, "night-3")
    c.vline(X0 + 1, Y0 + 1, Y1 - 1, "night-3")
    c.hline(X0 + 1, X1, Y1, "night-1")                # shaded bottom
    c.vline(X1, Y0 + 1, Y1, "night-1")
    sx, sy, sw, sh = TV_SCREEN
    # recess around the glass: shadow top/left, lit lip bottom/right
    c.hline(sx - 1, sx + sw, sy - 1, "night-0")
    c.vline(sx - 1, sy - 1, sy + sh, "night-0")
    c.hline(sx, sx + sw, sy + sh, "night-4")
    c.vline(sx + sw, sy, sy + sh, "night-3")
    # the glass: black with a faint cyan glare in the top-left
    c.rect(sx, sy, sx + sw - 1, sy + sh - 1, "night-0")
    for i in range(5):
        c.set(sx + 2 + i, sy + 5 - i, "cyan-0")
    for i in range(3):
        c.set(sx + 2 + i, sy + 8 - i, "cyan-0")
    # right bezel: a column of tiny buttons
    for by in (9, 12, 15):
        c.set(52, by, "night-4")
        c.set(52, by + 1, "night-1")
    # chin: blank name plate + power LED
    c.hline(25, 30, 29, "night-3")
    c.hline(25, 30, 30, "night-1")
    c.set(51, 29, "teal")
    # webcam on top, red light on: they feel watched
    c.rect(24, 0, 31, 2, "night-3")
    c.hline(24, 31, 0, "night-4")
    c.rect(26, 1, 28, 2, "cat-0")
    c.set(27, 1, "cyan-2")
    c.set(30, 1, "red")
    c.outline()
    # cable dangling from the chin, looping off the bottom edge
    for x, y in ((45, 32), (45, 33), (46, 34), (47, 35)):
        c.set(x, y, "cat-1")
    c.set(44, 32, "cat-0")
    c.set(44, 33, "cat-0")
    c.set(45, 34, "cat-0")
    c.set(46, 35, "cat-0")
    return c


def draw_tv_idle():
    """Screensaver: an AFK badge bouncing corner to corner, new colour on every hit."""
    sx, sy, sw, sh = TV_SCREEN
    spots = [(1, 1), (15, 13), (29, 1), (15, 13)]
    cols = [("cyan-2", "cyan-3", "cyan-0"), ("amber-3", "amber-4", "amber-1"),
            ("wine-3", "red", "wine-1"), ("teal", "cyan-3", "cyan-1")]
    frames = []
    for i, ((bx, by), (face, lit, shade)) in enumerate(zip(spots, cols)):
        c = Canvas(sw, sh)
        c.rect(0, 0, sw - 1, sh - 1, "night-0")
        # scanlines, every 3rd row a touch lighter (cheap TV)
        for y in range(1, sh, 3):
            c.hline(0, sw - 1, y, "night-1")
        c.rect(bx + 1, by, bx + 13, by + 8, face)
        c.rect(bx, by + 1, bx + 14, by + 7, face)
        c.hline(bx + 1, bx + 13, by, lit)
        c.vline(bx, by + 1, by + 7, lit)
        c.hline(bx + 1, bx + 13, by + 8, shade)
        c.vline(bx + 14, by + 1, by + 7, shade)
        text3(c, bx + 2, by + 2, "AFK", "night-0")
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# Invoice: framed first invoice, logo far too big, stamped DUE
# ---------------------------------------------------------------------------
def draw_invoice():
    c = Canvas(20, 24)
    # nail + hanging wire
    c.line(9, 1, 3, 4, "beige-1")
    c.line(10, 1, 16, 4, "beige-1")
    c.rect(9, 0, 10, 1, "beige-2")
    c.set(10, 1, "beige-0")
    # frame
    c.rect(1, 4, 18, 22, "amber-1")
    c.hline(1, 18, 4, "amber-2")
    c.vline(1, 4, 22, "amber-2")
    c.hline(2, 17, 5, "amber-3")
    c.vline(2, 5, 21, "amber-3")
    c.hline(1, 18, 22, "amber-0")
    c.vline(18, 5, 22, "amber-0")
    c.vline(17, 6, 21, "amber-1")
    # paper
    c.rect(3, 6, 16, 20, "ivory")
    c.hline(3, 16, 6, "beige-2")                       # frame shadow on paper
    c.vline(3, 6, 20, "beige-2")
    # the logo: the cat, in corporate amber (a company of one, a logo of a corporation)
    logo = ["A...A", "AA.AA", "AkAkA", "AAAAa", ".aaa."]
    c.stamp(4, 7, logo, {"a": "amber-2", "A": "amber-3", "k": "night-0"})
    c.set(4, 7, "amber-4")
    # header + one line item
    c.hline(10, 15, 8, "night-4")
    c.hline(10, 13, 10, "beige-1")
    c.hline(4, 13, 13, "beige-1")
    c.set(15, 13, "night-5")
    # TOTAL ..... $1, double underlined in red
    c.hline(4, 7, 16, "beige-1")
    text3(c, 9, 14, "$1", "night-4")
    c.hline(9, 15, 19, "red")
    c.hline(9, 15, 20, "wine-3")
    # glass glare
    c.set(15, 7, "ivory")
    c.set(14, 8, "beige-3")
    c.set(16, 8, "beige-3")
    c.outline()
    return c


# ---------------------------------------------------------------------------
# Calendar: every Friday crossed out, last week not finished yet
# ---------------------------------------------------------------------------
def draw_calendar():
    c = Canvas(20, 24)
    c.rect(1, 3, 18, 22, "ivory")
    c.vline(18, 7, 22, "beige-2")                      # page edge shade
    c.hline(2, 18, 22, "beige-2")
    # header bar
    c.rect(1, 2, 18, 6, "wine-2")
    c.hline(1, 18, 2, "wine-3")
    c.vline(1, 2, 6, "wine-3")
    c.hline(1, 18, 6, "wine-1")
    # month letters as a pale smear + a tiny palm tree (it is a holiday calendar)
    c.hline(4, 10, 4, "beige-3")
    c.set(14, 3, "teal"); c.set(15, 3, "teal"); c.set(13, 4, "teal")
    c.set(16, 4, "teal")
    c.vline(15, 4, 5, "amber-2")
    # spiral binding: rings poke above the header
    for rx in (4, 8, 11, 15):
        c.set(rx, 0, "beige-2")
        c.set(rx, 1, "beige-1")
    c.set(9, 0, "beige-2")   # hanging hole hook
    # grid: Mon..Sun, 5 weeks. Fridays get a red X.
    cols = [4, 6, 8, 10, 12, 14, 16]
    for w, y in enumerate((9, 12, 15, 18, 21)):
        for d, x in enumerate(cols):
            if w == 4 and d > 2:
                continue                               # month ends Wednesday
            if d == 4:
                for k in (-1, 0, 1):
                    c.set(x + k, y + k, "red")
                    c.set(x + k, y - k, "red")
                c.set(x, y, "wine-2")
            elif d >= 5:
                c.set(x, y, "dusk-3")
            else:
                c.set(x, y, "night-5")
    # dog-eared corner
    c.set(18, 22, None)
    c.set(17, 22, "beige-1")
    c.set(18, 21, "beige-1")
    c.outline()
    return c


# ---------------------------------------------------------------------------
# Neon: BILLABLE, lit, lit, flicker (only BILL survives), lit
# ---------------------------------------------------------------------------
GLYPH5 = {
    "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
    "I": [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
    "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
}


def draw_neon():
    word = "BILLABLE"
    frames = []
    for f in range(4):
        c = Canvas(56, 16)
        # backing board, rounded
        c.rect(1, 2, 54, 13, "cat-1")
        c.rect(2, 1, 53, 14, "cat-1")
        c.hline(2, 53, 1, "cat-2")
        c.vline(1, 2, 13, "cat-2")
        for sx, sy in ((3, 3), (52, 3), (3, 12), (52, 12)):
            c.set(sx, sy, "beige-0")                    # screws
        tubes = {}                                      # (x, y) -> lit?
        for i, ch in enumerate(word):
            gx = 5 + i * 6
            lit = True
            if f == 2 and i >= 4:
                lit = False                             # flicker: ABLE dies
            for j, row in enumerate(GLYPH5[ch]):
                for k, p in enumerate(row):
                    if p != "#":
                        continue
                    on = lit
                    # the last E's bottom tube is long dead
                    if i == 7 and j == 6:
                        on = False
                    tubes[(gx + k, 4 + j)] = on
        # glow on the board around lit tubes
        for (x, y), on in tubes.items():
            if not on:
                continue
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    if (x + dx, y + dy) not in tubes and c.get(x + dx, y + dy) in ("cat-1", "cat-2"):
                        c.set(x + dx, y + dy, "wine-1")
        # tubes: lit red, dead ones dark
        for (x, y), on in tubes.items():
            if on:
                c.set(x, y, "red")
            else:
                c.set(x, y, "wine-0")
        # hot spots: top-left of each lit letter
        for i in range(8):
            gx = 5 + i * 6
            p = (gx, 4) if (gx, 4) in tubes else (gx + 1, 4)
            if tubes.get(p):
                c.set(*p, "amber-4" if f != 1 else "ivory")
        if f == 2:
            # spark where the tube cracked
            c.set(30, 3, "amber-4")
            c.set(29, 2, "ivory")
            c.set(31, 2, "amber-3")
        if f == 3:
            # just back on: second L still a bit dim
            for (x, y), on in tubes.items():
                if 23 <= x <= 27 and on:
                    c.set(x, y, "wine-3")
        c.outline()
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# CI lamp: stack light. Mostly red.
# ---------------------------------------------------------------------------
LENS = {  # (lit: hi, core, shade), (off: hi, core, shade)
    "red": (("amber-4", "red", "wine-3"), ("wine-2", "wine-1", "wine-0")),
    "amber": (("ivory", "amber-3", "amber-2"), ("amber-1", "amber-0", "wine-0")),
    "green": (("cyan-3", "teal", "cyan-1"), ("cyan-1", "cyan-0", "night-1")),
}
SEGMENTS = [("red", 3, 8), ("amber", 10, 12), ("green", 14, 18)]
CI_SCRIPT = ["red", "red", "amber", "green", "red", "red"]


def draw_ci_lamp():
    frames = []
    for state in CI_SCRIPT:
        c = Canvas(12, 24)
        # cap
        c.rect(4, 0, 7, 0, "night-4")
        c.rect(3, 1, 8, 2, "night-3")
        c.hline(3, 8, 1, "night-4")
        c.set(4, 0, "night-5")
        for name, y0, y1 in SEGMENTS:
            on = name == state
            hi, core, shade = LENS[name][0 if on else 1]
            c.rect(3, y0, 8, y1, core)
            c.vline(4, y0, y1, hi)
            c.vline(8, y0, y1, shade)
            if on:
                c.set(4, y0, "ivory")
                c.set(5, y0 + 1, hi)
        c.hline(3, 8, 9, "night-2")
        c.hline(3, 8, 13, "night-2")
        # base and wall bracket
        c.rect(3, 19, 8, 20, "night-3")
        c.hline(3, 8, 19, "night-4")
        c.rect(1, 21, 10, 22, "night-2")
        c.hline(1, 10, 21, "night-4")
        c.set(2, 22, "beige-0")
        c.set(9, 22, "beige-0")
        c.outline()
        # light rays from the lit lens
        for name, y0, y1 in SEGMENTS:
            if name != state:
                continue
            core = LENS[name][0][1]
            mid = (y0 + y1) // 2
            c.set(0, mid, core)
            c.set(11, mid, core)
            c.set(1, y0 - 2, core)
            c.set(10, y0 - 2, core)
            c.set(1, y1 + 2, LENS[name][0][2])
            c.set(10, y1 + 2, LENS[name][0][2])
        frames.append(c)
    return hstrip(frames)


# ---------------------------------------------------------------------------
# Rack: Kubernetes. Nobody knows how it works. It works.
# ---------------------------------------------------------------------------
WHEEL = [
    "....h....",
    ".h..o..h.",
    "..ooooo..",
    "..o.o.o..",
    "hoooXoooh",
    "..o.o.o..",
    "..ooooo..",
    ".h..o..h.",
    "....h....",
]

# (x, y, on colour, pattern over 4 frames) - deliberately out of sync
RACK_LEDS = [
    (5, 11, "teal", "1101"), (7, 11, "teal", "0110"), (9, 11, "teal", "1011"),
    (11, 11, "teal", "1100"), (13, 11, "amber-3", "0101"), (15, 11, "teal", "1110"),
    (17, 11, "teal", "0011"), (19, 11, "teal", "1001"),
    (21, 17, "teal", "1111"), (21, 18, "amber-3", "1010"),
    (21, 23, "teal", "1110"), (21, 24, "amber-3", "0100"),
    (21, 29, "red", "1111"), (21, 30, "amber-3", "0010"),
    (6, 17, "amber-3", "1000"), (6, 23, "amber-3", "0001"), (6, 29, "amber-3", "0110"),
]


def draw_rack():
    frames = []
    for f in range(4):
        c = Canvas(28, 56)
        X0, X1, Y0, Y1 = 1, 25, 1, 51
        c.rect(X0, Y0, X1, Y1, "cat-1")
        # frame: lit left post and top, dark right post
        c.rect(X0, Y0, X0 + 1, Y1, "night-3")
        c.vline(X0, Y0, Y1, "night-4")
        c.rect(X1 - 1, Y0, X1, Y1, "night-2")
        c.vline(X1, Y0, Y1, "night-1")
        c.rect(X0, Y0, X1, Y0 + 2, "night-3")
        c.hline(X0, X1, Y0, "night-4")
        for vx in range(5, 22, 3):
            c.hline(vx, vx + 1, Y0 + 1, "cat-1")           # top vents
        # rails with mounting holes
        for y in range(5, 50, 2):
            c.set(3, y, "night-2")
            c.set(23, y, "night-2")
        # 1U patch panel
        c.rect(4, 5, 22, 7, "night-2")
        c.hline(4, 22, 5, "night-3")
        port_cols = ["cyan-2", "amber-2", "wine-3", "teal", "cyan-2", "amber-2", "night-0",
                     "wine-3", "night-0"]
        for i, col in enumerate(port_cols):
            c.set(5 + 2 * i, 6, col)
        # 1U switch with a row of LEDs
        c.rect(4, 9, 22, 12, "night-3")
        c.hline(4, 22, 9, "night-4")
        c.hline(4, 22, 12, "night-2")
        # 3 x 2U servers with drive bays
        for sy in (15, 21, 27):
            c.rect(4, sy, 22, sy + 4, "night-3")
            c.hline(4, 22, sy, "night-4")
            c.hline(4, 22, sy + 4, "night-1")
            for bx in range(8, 20, 3):
                c.rect(bx, sy + 1, bx + 1, sy + 3, "night-1")
                c.set(bx, sy + 1, "night-5")
            c.set(5, sy + 2, "night-5")                      # pull handles
        # blank panel with the ship's-wheel sticker
        c.rect(4, 33, 22, 43, "night-2")
        c.hline(4, 22, 33, "night-3")
        c.rect(7, 34, 17, 42, "ivory")
        c.rect(8, 33, 16, 43, "ivory")
        c.hline(8, 16, 43, "beige-1")
        c.vline(17, 35, 42, "beige-1")
        c.stamp(8, 34, WHEEL, {"h": "amber-1", "o": "amber-2", "X": "amber-0"})
        # someone's sticky note
        c.rect(18, 36, 21, 39, "amber-4")
        c.hline(18, 21, 39, "amber-3")
        c.hline(19, 20, 37, "amber-1")
        # UPS at the bottom
        c.rect(4, 45, 22, 49, "night-3")
        c.hline(4, 22, 45, "night-4")
        c.rect(6, 46, 11, 48, "cyan-0")
        c.hline(7, 10, 47, "cyan-1" if f % 2 else "cyan-2")
        c.set(20, 47, "teal" if f != 3 else "amber-3")
        # feet / casters, bottom row is the floor line
        c.rect(2, 52, 4, 53, "night-2")
        c.rect(22, 52, 24, 53, "night-2")
        c.rect(2, 54, 4, 54, "cat-1")
        c.rect(22, 54, 24, 54, "cat-1")
        # LEDs
        for x, y, col, pat in RACK_LEDS:
            on = pat[f] == "1"
            c.set(x, y, col if on else ("night-1" if col != "red" else "wine-1"))
        c.outline()
        # cable spaghetti: out of the patch panel, round the right post, to the floor
        cab = [
            ("cyan-2", [(9, 7), (9, 8), (10, 8), (11, 8), (12, 8), (13, 8), (14, 8),
                        (15, 8), (16, 8), (17, 8), (18, 8), (19, 8), (20, 8), (21, 8),
                        (22, 8), (23, 8), (24, 9), (25, 10), (26, 11), (26, 12), (26, 13),
                        (25, 14), (26, 15), (27, 16), (27, 17), (27, 18), (26, 19),
                        (26, 20), (27, 21), (27, 22), (27, 23)]),
            ("amber-2", [(7, 7), (7, 8), (8, 8)]),
            ("wine-3", [(19, 7), (20, 7), (21, 7), (22, 7), (23, 7), (24, 7), (25, 8),
                        (26, 9), (27, 10), (27, 11), (27, 12), (27, 13), (26, 14),
                        (25, 15), (25, 16), (26, 17)]),
        ]
        for col, pts in cab:
            for x, y in pts:
                c.set(x, y, col)
        frames.append(c)
    return hstrip(frames)


def render():
    return {
        "tv.png": draw_tv(),
        "tv-idle.png": draw_tv_idle(),
        "invoice.png": draw_invoice(),
        "calendar.png": draw_calendar(),
        "neon.png": draw_neon(),
        "ci-lamp.png": draw_ci_lamp(),
        "rack.png": draw_rack(),
    }
