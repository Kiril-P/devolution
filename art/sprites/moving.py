"""Moving day: the founder walking right with the cat in a cardboard box
(fx/moving-founder.png, 8 frames of 32x48) and a stack of taped moving boxes
(fx/moving-boxes.png, 48x32).

The founder is the same person as founder/sheet.png (messy brown hair, wine
hoodie with a lighter hood), now seen from the side: dark jeans, dark shoes.
Feet stand on row 47. Walk cycle: 0 contact, 1 down, 2 pass, 3 up, then the
same with the other leg (4-7). The box rides on the body's bob; the cat's head
and ears peek out over the flaps and it blinks once per loop.
"""
import sys

sys.dont_write_bytecode = True  # keep art/ free of __pycache__

from pix import Canvas, hstrip  # noqa: E402

# ---------------------------------------------------------------------------
# Founder, side view, walking right
# ---------------------------------------------------------------------------
HEAD = [
    "...h.hh.h....",
    "..hhhhhhhh.h.",
    ".hHHHhhhhhhh.",
    "hHHHHhhhhhhhh",
    "hHHhhhhhhhhhh",
    "hhhhhhhhhhhss",
    "hhhhhhhhsssss",
    "dhhhhhhSssess",
    "dhhhhkSSsssss",
    "dhhhhSSSssssk",
    ".dhhhSSsssss.",
    "..ddSSSssmmS.",
    "....SSSSSSS..",
]
HEAD_KEY = {"h": "amber-0", "H": "amber-1", "d": "wine-0", "s": "skin-2",
            "S": "skin-1", "k": "skin-0", "e": "cat-0", "m": "skin-0"}

TORSO = [
    ".HHhh........",
    "HhvvhhwwwwW..",
    "HhvvhwwwwwwW.",
    ".hhwwwwwwwwwW",
    ".Wwwwwwwwwwww",
    ".Wwwwwwwwwwww",
    ".Wwwwwwwwwwww",
    ".Wwwwwwwwwwww",
    ".Wwwwwwwwwwwv",
    ".Wwwwwwwwwwwv",
    ".Wwwwwwwwwwwv",
    ".Wwwwwwwwwwvv",
    ".wwwwwwwwwwvv",
    ".vwwwwwwwwwvv",
    "..vvvvvvvvvv.",
]
TORSO_KEY = {"w": "wine-1", "W": "wine-2", "v": "wine-0", "H": "wine-3",
             "h": "wine-2"}

# (knee dx, ankle dx, ankle lift) from the hip, per frame of the cycle.
LEG_POSES = [
    (3, 6, 0),     # 0 contact: heel strikes ahead
    (2, 3, 0),     # 1 down: weight on it
    (1, 0, 0),     # 2 pass: under the body
    (0, -3, 0),    # 3 up: pushing back
    (-1, -6, 1),   # 4 toe-off behind
    (0, -4, 3),    # 5 lifting
    (2, -1, 3),    # 6 swinging through
    (4, 3, 2),     # 7 reaching forward
]
BOB = [0, 1, 0, -1, 0, 1, 0, -1]
HIP = (14, 31)


def _thick(c, x0, y0, x1, y1, cols):
    """A line drawn len(cols) px wide to the right, one colour per column."""
    for i, col in enumerate(cols):
        c.line(x0 + i, y0, x1 + i, y1, col)


def _leg(c, pose, bob, near):
    kdx, adx, lift = pose
    hx, hy = HIP[0], HIP[1] + bob
    kx, ky = hx + kdx, hy + 7
    ax, ay = hx + adx, 45 - lift
    if near:
        thigh = ("night-5", "night-4", "night-4", "night-3")
        shin = ("night-5", "night-4", "night-3")
        shoe, sole, lace = "cat-1", "beige-1", "dusk-2"
    else:
        thigh = ("night-3", "night-3", "night-2", "night-2")
        shin = ("night-3", "night-2", "night-2")
        shoe, sole, lace = "cat-0", "beige-0", "cat-1"
    _thick(c, hx - 1, hy, kx - 1, ky, thigh)
    _thick(c, kx - 1, ky, ax, ay, shin)
    # shoe: 6 wide, toe to the right, sole on row 47 when planted; a toe-off
    # shoe tips its heel up
    sx = ax - 1
    if lift == 1:
        c.stamp(sx, 44, ["SS....", "SSSS..", ".SSSSS", "...sss"],
                {"S": shoe, "s": sole})
    else:
        c.stamp(sx, ay, ["SSS...", "SSSSSS", "ssssss"], {"S": shoe, "s": sole})
    c.set(sx + 1, ay + 1, lace)


def _box(c, x, y, cat_frame):
    """Open cardboard box (14x12 incl. flaps) with the cat peeking out: the
    awake head from cat.png (frame 5) and two paws hooked over the rim."""
    cat = [
        "...a...r..",
        "..aiR.riR.",
        "..riirriiH",
        ".rHHHHHHHH",
        ".rHEHHHEHH",
        ".wHHHnHHHH",
        "..KHHHHHK.",
    ]
    if cat_frame == "blink":
        cat[4] = ".rHeeHHeeH"
    if cat_frame == "ear":                      # far ear swivels back
        cat[0] = "...a......"
        cat[1] = "..aiR.rrR."
    c.stamp(x + 1, y - 5, cat, {"a": "amber-1", "r": "dusk-2", "R": "dusk-3",
                                "i": "wine-1", "H": "cat-2", "K": "cat-1",
                                "E": "amber-3", "e": "dusk-3", "n": "wine-2",
                                "w": "beige-0"})
    if cat_frame != "blink":
        c.set(x + 5, y - 1, "cat-0")
        c.set(x + 9, y - 1, "cat-0")
    box = [
        "AA..........aa",
        ".AAA......aaa.",
        "..bbbbbbbbbb..",
        "ffffffttffffFd",
        "ffffffttffffFd",
        "ffffffttffffFd",
        "ffffffffffffFd",
        "ffffffffffffFd",
        "ffffkkkkffffFd",
        "ffffffffffffFd",
        "ffffffffffffFd",
        "ddddddddddddDd",
    ]
    c.stamp(x, y + 1, box, {"A": "amber-4", "a": "amber-2", "b": "amber-0",
                            "f": "amber-2", "F": "amber-1", "d": "amber-1",
                            "D": "amber-0", "t": "beige-2", "k": "amber-1"})
    c.vline(x, y + 4, y + 11, "amber-3")         # lit left edge
    c.hline(x, x + 11, y + 4, "amber-3")         # lit top edge of the front
    c.set(x + 6, y + 4, "beige-3")
    c.set(x + 7, y + 4, "beige-3")
    for px in (x + 3, x + 8):                    # paws over the rim
        c.hline(px, px + 1, y + 3, "dusk-2")
        c.hline(px, px + 1, y + 4, "cat-2")
        c.set(px + 1, y + 4, "cat-1")


def draw_mover(i):
    c = Canvas(33, 48)          # drawn 1px wide, shifted left below
    bob = BOB[i]
    _leg(c, LEG_POSES[(i + 4) % 8], bob, near=False)
    c.stamp(9, 17 + bob, TORSO, TORSO_KEY)
    c.stamp(9, 4 + bob, HEAD, HEAD_KEY)
    _leg(c, LEG_POSES[i], bob, near=True)
    # near arm: shoulder -> elbow at the hip -> hand under the box
    sy = 19 + bob
    _thick(c, 13, sy, 15, sy + 6, ("wine-2", "wine-1", "wine-0"))
    _thick(c, 15, sy + 6, 19, sy + 8, ("wine-2", "wine-1"))
    cat_frame = "blink" if i == 3 else ("ear" if i == 6 else "open")
    _box(c, 18, 16 + bob, cat_frame)
    # hand cups the bottom-left corner of the box
    c.rect(19, sy + 8, 21, sy + 9, "skin-2")
    c.set(21, sy + 9, "skin-1")
    c.set(19, sy + 8, "skin-1")
    out = Canvas(32, 48)        # room for the box's right outline
    out.paste(c, -1, 0)
    out.outline()
    return out


def mover_frames():
    return [draw_mover(i) for i in range(8)]


# ---------------------------------------------------------------------------
# Moving boxes: a taped stack with marker labels
# ---------------------------------------------------------------------------
FONT = {
    "A": ["###", "#.#", "###", "#.#", "#.#"],
    "C": ["###", "#..", "#..", "#..", "###"],
    "D": ["##.", "#.#", "#.#", "#.#", "##."],
    "E": ["###", "#..", "##.", "#..", "###"],
    "I": ["#", "#", "#", "#", "#"],
    "M": ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
    "N": ["#..#", "##.#", "#.##", "#..#", "#..#"],
    "O": ["###", "#.#", "#.#", "#.#", "###"],
    "P": ["###", "#.#", "###", "#..", "#.."],
    "S": ["###", "#..", "###", "..#", "###"],
    "T": ["###", ".#.", ".#.", ".#.", ".#."],
    " ": [".", ".", ".", ".", "."],
}


def text(c, x, y, s, col):
    for ch in s:
        rows = FONT[ch]
        c.stamp(x, y, rows, {"#": col})
        x += len(rows[0]) + 1
    return x


def text_w(s):
    return sum(len(FONT[ch][0]) + 1 for ch in s) - 1


def carton(c, x0, y0, w, h, top=3, side=3, shade=False):
    """A closed carton seen from the front-left: lit top face, front face,
    darker right side face, tape over the top seam and down the front."""
    fx1 = x0 + w - side - 1              # last front-face column
    face, lit, dark, deep = (("amber-1", "amber-2", "amber-0", "wine-0") if shade
                             else ("amber-2", "amber-3", "amber-1", "amber-0"))
    # top face (a parallelogram leaning right)
    for j in range(top):
        c.hline(x0 + top - j, fx1 + top - j, y0 + j, lit)
    c.hline(x0 + top, fx1 + top, y0, "amber-4" if not shade else "amber-3")
    # front face
    c.rect(x0, y0 + top, fx1, y0 + h - 1, face)
    c.vline(x0, y0 + top, y0 + h - 1, lit)
    c.hline(x0, fx1, y0 + h - 1, dark)
    # right side face
    for j in range(side):
        c.vline(fx1 + 1 + j, y0 + top - 1 - j, y0 + h - 2 - j, dark)
    c.vline(fx1 + 1, y0 + top, y0 + h - 1, deep)
    # tape: along the top seam and down the front centre
    mid = x0 + (fx1 - x0) // 2
    for j in range(top):
        c.set(mid + top - j, y0 + j, "beige-3")
        c.set(mid + top - j + 1, y0 + j, "beige-2")
    c.rect(mid, y0 + top, mid + 1, y0 + top + 2, "beige-2")
    c.set(mid, y0 + top, "beige-3")
    return mid


def draw_boxes():
    c = Canvas(48, 32)
    # back row, top: MISC (left) and CAT (right, smaller, with air holes)
    carton(c, 3, 2, 22, 15)
    carton(c, 25, 4, 19, 12)
    # bottom row: CODE (left) and DO NOT OPEN (right, the big one)
    carton(c, 0, 15, 22, 17)
    carton(c, 21, 15, 27, 17)
    # labels in black marker (the warning in red)
    text(c, 6, 9, "MISC", "cat-0")
    text(c, 27, 9, "CAT", "cat-0")
    for hx in (38, 40):                          # air holes in the lid
        c.set(hx, 5, "amber-1")
    text(c, 3, 22, "CODE", "cat-0")
    text(c, 24, 20, "DO NOT", "wine-2")
    text(c, 27, 26, "OPEN", "wine-2")
    c.outline()
    return c


# ---------------------------------------------------------------------------
def render():
    return {
        "frontend/src/assets/fx/moving-founder.png": hstrip(mover_frames()),
        "frontend/src/assets/fx/moving-boxes.png": draw_boxes(),
    }


def gifs():
    fr = mover_frames()
    out = []
    for k in range(16):
        c = Canvas(36, 52)
        c.paste(fr[k % 8], 2, 2)
        out.append((c, 110))
    return {"moving-founder": out}


if __name__ == "__main__":
    import os
    import runpy
    here = os.path.dirname(os.path.abspath(__file__))
    sys.argv = [sys.argv[0], "moving"]
    runpy.run_path(os.path.join(here, "build.py"), run_name="__main__")
