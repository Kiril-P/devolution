"""The founder's black cat, asleep on the CRT: 6 frames of 24x16.
Also cat-walk.png (6 x 24x16, walking right) and cat-sit.png (4 x 24x16).

Frames: 0-1 sleeping breath, 2-3 tail flick, 4 ear twitch, 5 wake & stretch.
Placement: frame top-left at desk (33, 0); the belly row (15) sits on the
CRT's top face. See art/sprites/README.md.

Readability against the navy night: the body is cat-2, not black; the back
and head catch a dusk rim from the lamp, the closed eye is a dusk-3 line.
"""
from pix import Canvas, hstrip

CAT_OFFSET = (33, 0)   # in desk.png pixels

KEY = {
    "K": "cat-1",      # shadow side / belly
    "H": "cat-2",      # body
    "r": "dusk-2",     # rim light (lamp + room)
    "R": "dusk-3",     # rim peak
    "i": "wine-1",     # inner ear
    "e": "dusk-3",     # closed-eye line
    "n": "wine-2",     # nose
    "w": "beige-0",    # whiskers
    "a": "amber-1",    # warm lamp kiss on the ear
    "E": "amber-3",    # open eye
}

# Sleeping loaf, head on the left (toward the lamp), tail wrapped along the
# front. Rows 0-4 stay empty for the breath, ear and stretch frames.
SLEEP = [
    "........................",
    "........................",
    "........................",
    "........................",
    "........................",
    "..R.....R...............",
    "..aR...rH......rRRRr....",
    "..aiH.riH....rrHHHHHrr..",
    ".rrRRRrrrrKrrHHHHHHHHHr.",
    ".rHHHHHHHHKHHHHHHHHHHHK.",
    ".HHeeHHeeHKHHHHHKHHHHKK.",
    ".HHHHnHHHHKHHHHHHKHHHKK.",
    "..KHHHHHHKKHHHHHHKHHKKK.",
    "..rrrrrKKHHHHHHHHHHKKK..",
    ".RrHHHHHHHHHHHHHHHHHK...",
    "..KKKKKKKKKKKKKKKKKK....",
]


def _sleep():
    c = Canvas(24, 16)
    c.stamp(0, 0, SLEEP, KEY)
    return c


def _breathe(c):
    """In-breath: the back rises one pixel."""
    for x in range(11, 23):
        top = next(y for y in range(16) if c.get(x, y) is not None)
        c.set(x, top - 1, c.get(x, top))
        c.set(x, top, "cat-2")
    return c


def _tail(c, step):
    """The tail tip, curled in front of the paws, flicks up."""
    c.set(1, 14, None)
    if step == 1:
        c.set(1, 13, "dusk-3")
        c.set(2, 14, "dusk-2")
    else:
        c.set(2, 14, None)
        c.set(1, 13, "dusk-2")
        c.set(1, 12, "dusk-3")
        c.set(3, 14, "dusk-2")
    return c


def _ear_twitch(c):
    """Far ear swivels back for a beat."""
    for x, y in ((8, 5), (8, 6), (7, 6), (8, 7)):
        c.set(x, y, None)
    c.set(7, 6, "dusk-3")
    c.set(8, 7, "dusk-2")
    c.set(9, 7, "dusk-2")
    return c


WAKE = [
    "........................",
    "...a...r................",
    "..aiR.riR...............",
    "..riirriiH..............",
    ".rHHHHHHHH..............",
    ".rHEHHHEHHr.............",
    ".wHHHnHHHHHr............",
    "..HHHHHHHHHHrr......rr..",
    "...KHHHHHHHHHHrrrrrRHHr.",
    "....KHHHHHHHHHHHHHHHHHHr",
    ".....KHHHHHHHHHHHHHHHHHH",
    ".....KKHHHHHHHHHHHHHHHHK",
    "....rHKKHHHHHHHHHHHHHHKK",
    ".rrHHHK.KKKHHHHHHHHHKKK.",
    ".KKKKK...KKKKKKKKKKKKK..",
    "........................",
]


def _wake():
    """Head up, eyes open, front paws stretched out ahead, rump high."""
    c = Canvas(24, 16)
    c.stamp(0, 0, WAKE, KEY)
    c.set(4, 5, "cat-0")    # pupils
    c.set(8, 5, "cat-0")
    return c


def frames():
    f0 = _sleep()
    f1 = _breathe(_sleep())
    f2 = _tail(_sleep(), 1)
    f3 = _tail(_sleep(), 2)
    f4 = _ear_twitch(_sleep())
    f5 = _wake()
    out = []
    for f in (f0, f1, f2, f3, f4, f5):
        f.outline()
        out.append(f)
    return out


def render():
    return {"frontend/src/assets/founder/cat.png": hstrip(frames()),
            "frontend/src/assets/founder/cat-walk.png": hstrip(walk_frames()),
            "frontend/src/assets/founder/cat-sit.png": hstrip(sit_frames())}


def gifs():
    """Suggested idle script: breathe, flick, breathe, twitch, (rarely) wake."""
    fr = frames()
    seq = [(0, 700), (1, 700)] * 2 + [(2, 160), (3, 160), (2, 160), (0, 700),
           (1, 700), (4, 200), (0, 700), (1, 700), (5, 1200)]
    out = []
    for f, ms in seq:
        c = Canvas(28, 20)
        c.paste(fr[f], 2, 2)
        out.append((c, ms))
    return {"cat": out, **_walk_sit_gifs()}


def _walk_sit_gifs():
    """cat-walk: the cycle crossing a floor line; cat-sit: the sit script."""
    wf = walk_frames()
    walk = []
    for t in range(36):
        c = Canvas(64, 20)
        c.hline(0, 63, 18, "night-3")                 # floor line under row 15
        c.paste(wf[t % 6], -20 + t * 2, 2)
        walk.append((c, 110))
    sf = sit_frames()
    seq = [(0, 900), (1, 220), (0, 600), (3, 220), (0, 900), (2, 450), (0, 1200),
           (3, 220), (0, 400), (1, 220)]
    sit = []
    for f, ms in seq:
        c = Canvas(28, 20)
        c.hline(0, 27, 18, "night-3")
        c.paste(sf[f], 2, 2)
        sit.append((c, ms))
    return {"cat-walk": walk, "cat-sit": sit}


# ---------------------------------------------------------------------------
# Walking (cat-walk.png) and sitting (cat-sit.png): the same cat, awake.
# Both are 24x16 frames with the feet / seat on row 15, so the code can stand
# the cat on any floor line or prop top. Walking faces RIGHT; the code mirrors
# it for walking left.
# ---------------------------------------------------------------------------
WALK_BODY = [
    "........................",
    "........................",
    "................a...r...",
    "...............aiR.riR..",
    "...............riirriiH.",
    "..............rHHHHHHHH.",
    "......rrRRRRrrrHHEHHEHH.",
    "....rrHHHHHHHHHHHHHHHnHw",
    "...rHHHHHHHHHHHHHHKHHHH.",
    "...rHHHHHHHHHHHHHHHKKK..",
    "...KHHHHHHHHHHHHHHK.....",
    "....KKKHHHHHHHHHKK......",
]

# Tail, rising from the rump in a relaxed question mark. Frames sway the tip.
WALK_TAILS = [
    ["..R.", ".r..", ".r..", ".r..", "..r.", "...r"],
    ["...R", "..r.", ".r..", ".r..", "..r.", "...r"],
    [".R..", "r...", "r...", ".r..", "..r.", "...r"],
]
# (dx, lift) per frame for one leg's paw: four frames planted and sliding
# back under the body, two frames lifted and swinging forward.
LEG_CYCLE = [(2, 0), (1, 0), (0, 0), (-1, 0), (-2, 1), (0, 2)]
# (hip x, phase, near?) - near legs are drawn over the body in cat-2 with a
# dusk rim, far legs behind it in cat-1, half a cycle after their partner.
LEGS = [(5, 3, False), (15, 0, False), (6, 0, True), (16, 3, True)]
WALK_BOB = [0, 0, -1, 0, 0, -1]           # back lifts while the legs pass
WALK_TAIL = (0, 0, 1, 1, 0, 2)


def _leg(c, hip_x, top, dx, lift, near):
    """A 2px leg from under the belly (row `top`) to a paw on row 15 - lift."""
    col, lit = ("cat-2", "dusk-2") if near else ("cat-1", "cat-1")
    foot = 15 - lift
    for y in range(top, foot + 1):
        t = (y - top) / max(1, foot - top)
        x = hip_x + round(dx * t)
        c.set(x, y, lit)
        c.set(x + 1, y, col)
    if near:
        c.set(hip_x + dx, foot, "cat-2")          # paw
        c.set(hip_x + dx + 2, foot, "cat-1") if lift == 0 else None


def _walk(i):
    c = Canvas(24, 16)
    bob = WALK_BOB[i]
    for hip, phase, near in LEGS:
        if not near:
            dx, lift = LEG_CYCLE[(i + phase) % 6]
            _leg(c, hip, 10 + bob, dx, lift, False)
    c.stamp(0, bob, WALK_BODY, KEY)
    c.stamp(0, 1 + bob, WALK_TAILS[WALK_TAIL[i]], KEY)
    for hip, phase, near in LEGS:
        if near:
            dx, lift = LEG_CYCLE[(i + phase) % 6]
            _leg(c, hip, 10 + bob, dx, lift, True)
    c.set(18, 6 + bob, "cat-0")    # pupils look ahead
    c.set(21, 6 + bob, "cat-0")
    return c


SIT = [
    "........................",
    "......a...r.............",
    ".....aiR.riR............",
    ".....riirriiH...........",
    "....rHHHHHHHH...........",
    "....rHEHHHEHH...........",
    "...wHHHHnHHHHw..........",
    ".....KHHHHHHK...........",
    ".....rHHHHHHHr..........",
    ".....rHHHHHHHHrr........",
    ".....rHHHHHHHHHHr.......",
    "....rHHKHHKHHHHHHK......",
    "....rHHKHHKHHHHHHK......",
    "....rHHKHHKHHHHHKK......",
    "....rHHKHHKHHHHKKK......",
    "....RHHKRHHKKKKKK.......",
]
# Tail variants, stamped after the body: resting along the floor to the right
# with the tip up, swished high, and swept round the front of the paws.
SIT_TAILS = {
    "rest": (15, 11, [
        ".....R",
        ".....r",
        ".....H",
        "..rrHK",
        "HHHKK.",
    ]),
    "up": (15, 8, [
        "......R",
        ".....rH",
        ".....rK",
        "....rH.",
        "....rH.",
        "...rHK.",
        "rrHHK..",
        "HHKK...",
    ]),
    "front": (2, 12, [
        "R...............",
        "rH..............",
        "rHrrrrrrrrrrrrH.",
        ".KHHHHHHHHHHHHK.",
    ]),
}


def _sit(tail="rest", blink=False):
    c = Canvas(24, 16)
    c.stamp(0, 0, SIT, KEY)
    x, y, rows = SIT_TAILS[tail]
    c.stamp(x, y, rows, KEY)
    if blink:
        for ex in (6, 10):
            c.set(ex, 5, "cat-2")
            c.set(ex + 1, 5, "cat-2")
            c.set(ex, 6, "dusk-3")
            c.set(ex + 1, 6, "dusk-3")
    else:
        c.set(7, 5, "cat-0")
        c.set(11, 5, "cat-0")
    return c


def walk_frames():
    out = []
    for i in range(6):
        f = _walk(i)
        f.outline()
        out.append(f)
    return out


def sit_frames():
    out = [_sit("rest"), _sit("up"), _sit("rest", blink=True), _sit("front")]
    for f in out:
        f.outline()
    return out


if __name__ == "__main__":
    import os
    import runpy
    import sys
    sys.dont_write_bytecode = True
    sys.argv = [sys.argv[0], "cat"]
    runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build.py"),
                   run_name="__main__")
