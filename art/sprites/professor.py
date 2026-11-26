"""The Professor (fx/professor.png, 10 frames of 32x48): a young lecturer with
short black hair, thick brows and a trimmed dark beard, warm olive skin, a
navy blazer over an open-collar ivory shirt, brown trousers and dark shoes. Seen
from the side, facing right. Feet stand on row 47.

Frames 0-7 are a walk cycle (the same leg rig as moving.py: 0 contact, 1 down,
2 pass, 3 up, then the other leg). Frames 8-9 are talking: 8 standing with the
mouth shut, 9 a raised finger and an open mouth. Alternate 8/9 while he talks.
"""
import sys

sys.dont_write_bytecode = True  # keep art/ free of __pycache__

from moving import BOB, LEG_POSES, _thick  # noqa: E402
from pix import Canvas, hstrip  # noqa: E402

HEAD = [
    "...hhhhhh....",
    ".hhhHHHhhhh..",
    "hhhHHhhhhhhh.",
    "hhhhhhhhhhhhs",
    "hhhhhhhhsssss",
    "hhhhhhhsbbbss",
    "hhhhhhSsssess",
    "hhhhhkSssssss",
    "dhhhhSSssssssk",
    ".dhhSSgsssss.",
    "..dSggssmmsg.",
    "....gggggg...",
    "....SSSSS....",
]
HEAD_TALK = HEAD[:10] + ["..dSggssoosg.", "....gggggg...", "....SSSSS...."]
HEAD_KEY = {"h": "cat-1", "H": "dusk-2", "d": "cat-0", "s": "skin-2",
            "S": "skin-1", "k": "skin-0", "e": "cat-0", "b": "cat-0",
            "g": "cat-2", "m": "skin-0", "o": "wine-1"}

TORSO = [
    ".BBbb....cc..",
    "BbbbbbbbcIc..",
    "BbbbbbbbbIIB.",
    ".bbbbbbbbIIbB",
    ".Bbbbbbbbbibb",
    ".Bbbbbbbbbibb",
    ".Bbbbbbbbbbbb",
    ".Bbbbbbbbbbbb",
    ".Bbbbbbbbbbbn",
    ".Bbbbbbbbbbbn",
    ".Bbbbbbbbbbbn",
    ".bbbbbbbbbbnn",
    ".bbbbbbbbbbnn",
    ".nbbbbbbbbbnn",
    "..nnnnnnnnnn.",
]
TORSO_KEY = {"b": "night-4", "B": "night-5", "n": "night-3", "c": "beige-2",
             "I": "ivory", "i": "beige-2"}

HIP = (14, 31)
# Hand swing (dx, dy) from the shoulder, per walk frame: opposite the near leg.
SWING = [(-4, 9), (-3, 10), (0, 10), (3, 10), (4, 9), (3, 10), (0, 10), (-3, 10)]


def _leg(c, pose, bob, near):
    kdx, adx, lift = pose
    hx, hy = HIP[0], HIP[1] + bob
    kx, ky = hx + kdx, hy + 7
    ax, ay = hx + adx, 45 - lift
    if near:
        thigh = ("amber-2", "amber-1", "amber-1", "amber-0")
        shin = ("amber-2", "amber-1", "amber-0")
        shoe, sole = "cat-2", "cat-1"
    else:
        thigh = ("amber-0", "amber-0", "wine-0", "wine-0")
        shin = ("amber-0", "wine-0", "wine-0")
        shoe, sole = "cat-1", "cat-0"
    _thick(c, hx - 1, hy, kx - 1, ky, thigh)
    _thick(c, kx - 1, ky, ax, ay, shin)
    sx = ax - 1
    if lift == 1:
        c.stamp(sx, 44, ["SS....", "SSSS..", ".SSSSS", "...sss"],
                {"S": shoe, "s": sole})
    else:
        c.stamp(sx, ay, ["SSS...", "SSSSSS", "ssssss"], {"S": shoe, "s": sole})
    c.set(sx + 4, ay, "dusk-3" if near else "dusk-2")  # shine on the toe


def _arm(c, shoulder, hand, near=True):
    (sx, sy), (hx, hy) = shoulder, hand
    sleeve = ("night-5", "night-4") if near else ("night-3", "night-3")
    _thick(c, sx, sy, hx, hy, sleeve)
    skin = ("skin-2", "skin-1") if near else ("skin-1", "skin-0")
    c.rect(hx, hy + 1, hx + 1, hy + 2, skin[0])
    c.set(hx + 1, hy + 2, skin[1])


def _figure(i, legs, bob, head, near_hand, far_hand, finger=False):
    c = Canvas(33, 48)
    sy = 19 + bob
    _arm(c, (12, sy), (12 + far_hand[0], sy + far_hand[1]), near=False)
    _leg(c, legs[1], bob, near=False)
    c.stamp(9, 17 + bob, TORSO, TORSO_KEY)
    c.stamp(9, 4 + bob, head, HEAD_KEY)
    _leg(c, legs[0], bob, near=True)
    hx, hy = 13 + near_hand[0], sy + near_hand[1]
    _arm(c, (13, sy), (hx, hy))
    if finger:                                  # index finger up, lecturing
        c.vline(hx + 1, hy - 2, hy, "skin-2")
        c.set(hx + 1, hy - 2, "skin-1")
    out = Canvas(32, 48)
    out.paste(c, -1, 0)
    out.outline()
    return out


def frames():
    walk = []
    for i in range(8):
        dx, dy = SWING[i]
        walk.append(_figure(i, (LEG_POSES[i], LEG_POSES[(i + 4) % 8]), BOB[i], HEAD,
                            (dx, dy), (-dx, dy)))
    stand = ((2, 2, 0), (0, -1, 0))
    talk = [
        _figure(8, stand, 0, HEAD, (1, 11), (-1, 11)),
        _figure(9, stand, 0, HEAD_TALK, (7, -1), (-1, 11), finger=True),
    ]
    return walk + talk


def render():
    return {"frontend/src/assets/fx/professor.png": hstrip(frames())}


def gifs():
    fr = frames()
    walk = []
    for k in range(16):
        c = Canvas(36, 52)
        c.paste(fr[k % 8], 2, 2)
        walk.append((c, 110))
    talk = []
    for k in range(6):
        c = Canvas(36, 52)
        c.paste(fr[8 + k % 2], 2, 2)
        talk.append((c, 320))
    return {"professor-walk": walk, "professor-talk": talk}


if __name__ == "__main__":
    import os
    import runpy
    here = os.path.dirname(os.path.abspath(__file__))
    sys.argv = [sys.argv[0], "professor"]
    runpy.run_path(os.path.join(here, "build.py"), run_name="__main__")
