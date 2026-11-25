"""10x10 TV faces, one per tier, matching portraits/<tier>.png in colours and
key features. Each face is an opaque video tile (their own room behind them).
Also grain.png: the grainy webcam overlay shown until Zoom Pro is bought."""
import os
import random

from common import Canvas

TIERS = ["intern", "junior-dev", "dev-farm", "senior-10x", "scrum-team", "ai-copilot",
         "agent-swarm", "quantum-farm", "alien", "singularity", "mike"]

# Shared keys. '.' is the tile background (given per face).
BASE = {"s": "skin-2", "S": "skin-1", "k": "skin-0", "e": "cat-0", "w": "ivory",
        "o": "cat-0"}

FACES = {
    # red cap, freckles, big grin, teal shirt with an ivory collar
    "intern": ("night-3", {"R": "wine-3", "r": "wine-2", "T": "teal", "t": "cyan-1",
                           "f": "skin-0"}, [
        "...RRRR...",
        "..RRRRRRrr",
        "..rrrrrr..",
        "..ssssssS.",
        "..sessesS.",
        "..fsssfsS.",
        "..swwwwS..",
        "...SSSS...",
        ".TTTwwTTT.",
        "TTtTTTTtTT",
    ]),
    # messy dark hair, open mouth (oh no, prod), dusk hoodie with strings
    "junior-dev": ("night-4", {"h": "cat-1", "H": "dusk-1", "D": "dusk-2", "d": "dusk-1",
                              "W": "ivory"}, [
        "..h.hh.h..",
        ".hhhhhhhh.",
        ".hHHhhhhhh",
        ".hhsssshh.",
        ".hseSsesh.",
        "..ssssssS.",
        "..ssoowsS.",
        "...SSSS...",
        ".DDDDDDDD.",
        "DDDWdDWDDD",
    ]),
    # four tiny feeds in one tile; one of them is asleep
    "dev-farm": None,
    # top-knot, cyan shades, enormous ginger beard, plaid shirt
    "senior-10x": ("night-2", {"h": "amber-1", "H": "amber-2", "C": "cyan-3",
                               "b": "amber-1", "B": "amber-0", "P": "wine-2",
                               "p": "wine-1"}, [
        "....HH....",
        "...hhhh...",
        "..hhhhhh..",
        "..ssssssS.",
        "..oCCoCCo.",
        "..bsssssb.",
        "..bbBBbbb.",
        "...bbbbb..",
        ".PPpbbpPP.",
        "PPpPPPPpPP",
    ]),
    # three people in front of a sticky-note board
    "scrum-team": ("night-4", {"A": "amber-3", "T": "teal", "W": "wine-3",
                               "h": "cat-1", "H": "amber-0", "q": "skin-0",
                               "Q": "skin-1", "1": "wine-2", "2": "beige-1",
                               "3": "night-2"}, [
        "AA.TT.WW..",
        "AA.TT.WW.A",
        "....HHH...",
        ".hh.sss.hh",
        ".QQ.ese.qq",
        ".QQ.sss.qq",
        "....1w1...",
        "2222111333",
        "2222111333",
        "2222111333",
    ]),
    # monitor head with a happy cyan face and an antenna
    "ai-copilot": ("night-2", {"a": "amber-3", "n": "night-5", "m": "beige-2",
                               "M": "beige-3", "x": "beige-1", "c": "cyan-1",
                               "C": "cyan-3", "g": "beige-1", "G": "beige-0",
                               "X": "beige-0"}, [
        "....a.....",
        "....n.....",
        ".MMMMMMMm.",
        ".MccccccmX",
        ".mcCccCcmx",
        ".mcCccCcm.",
        ".mccCCccm.",
        ".mxxxxxxx.",
        "...gGGg...",
        ".gggggggg.",
    ]),
    # one bright robot in front of its dark copies
    "agent-swarm": ("night-1", {"d": "night-3", "D": "night-4", "y": "cyan-1",
                                "m": "beige-2", "M": "beige-3", "x": "beige-1",
                                "v": "night-0", "C": "cyan-3", "a": "amber-3",
                                "n": "night-5"}, [
        "dd..a...dd",
        "yd..n...dy",
        "dd.MMMMmdd",
        "dd.mvvvmdd",
        "Dd.mCvCmdD",
        "...mvvvm..",
        "...xxxxx..",
        "....mnm...",
        "..mmmmmm..",
        ".mmxmmxmm.",
    ]),
    # a server cabinet staring into the webcam
    "quantum-farm": ("night-1", {"f": "cyan-1", "F": "cyan-2", "v": "night-0",
                                 "a": "amber-3", "t": "teal", "o": "night-3",
                                 "b": "amber-1"}, [
        ".FFFFFFFb.",
        ".fvvvvvfb.",
        ".fvatvafb.",
        ".fvvvvvfb.",
        ".fvtavtfb.",
        ".fvvvvvfb.",
        ".fvavtvfb.",
        ".fvvvvvfb.",
        ".fffffffb.",
        "oooooooooo",
    ]),
    # green face, big slanted eyes, hood, suit with a red heart
    "alien": ("night-2", {"n": "night-4", "T": "teal", "t": "cyan-1", "b": "beige-1",
                          "B": "beige-2", "r": "red"}, [
        "...nnnn...",
        "..nTTTTn..",
        ".nTTTTTTn.",
        ".neeTTeen.",
        ".nTeTTeTn.",
        ".nTTTTTTn.",
        "..nTttTn..",
        "...nTTn...",
        ".BBbbbbBB.",
        "BbbbbbbrbB",
    ]),
    # the eye. It has notes.
    "singularity": ("night-0", {"c": "cyan-1", "C": "cyan-2", "a": "amber-2",
                                "A": "amber-3", "Y": "amber-4", "w": "ivory",
                                "r": "cyan-3"}, [
        "......r...",
        "...cccc...",
        "..cAAAAc..",
        ".cAYYYAac.",
        ".cAYeewac.",
        ".cAYeeAac.",
        "rcaAAAaac.",
        "..caaaac..",
        "...ccccr..",
        ".r........",
    ]),
    # bald, halo, content. Mike.
    "mike": ("night-2", {"a": "amber-4", "A": "amber-3", "Y": "amber-4", "N": "night-4",
                         "n": "night-3"}, [
        "..AaaaaA..",
        "..........",
        "...sYss...",
        "..ssssssS.",
        "..sesseSS.",
        ".SssssssSk",
        "..sskkSS..",
        "...SSSS...",
        ".NNNwwNNN.",
        "NNNnwwnNNN",
    ]),
}

# dev-farm: four 5x5 feeds (bg, hair, skin, shirt, asleep?)
FARM = [
    ("cyan-1", "amber-1", "skin-2", "teal", False),
    ("wine-1", "cat-1", "skin-0", "wine-2", False),
    ("amber-1", "cat-0", "skin-1", "amber-2", False),
    ("night-4", "beige-2", "skin-2", "night-5", True),
]


def draw_dev_farm():
    c = Canvas(10, 10)
    for i, (bg, hair, skin, shirt, asleep) in enumerate(FARM):
        x0, y0 = (i % 2) * 5, (i // 2) * 5
        c.rect(x0, y0, x0 + 4, y0 + 4, bg)
        rows = [".hhh.", ".ese.", ".sss.", ".TTT.", "TTTTT"]
        if asleep:
            rows[1] = ".kkk."
        c.stamp(x0, y0, rows, {"h": hair, "s": skin, "e": "cat-0", "k": "skin-0",
                               "T": shirt})
        if asleep:
            c.set(x0 + 4, y0, "ivory")
    return c


def draw_face(tier):
    if tier == "dev-farm":
        return draw_dev_farm()
    bg, key, rows = FACES[tier]
    c = Canvas(10, 10)
    c.rect(0, 0, 9, 9, bg)
    c.stamp(0, 0, rows, {**BASE, **key})
    return c


def draw_grain():
    """Partly transparent noise: about a quarter of the pixels, plus a rolling
    darker scan band. Shown over every tile until Zoom Pro."""
    rnd = random.Random(7)
    c = Canvas(10, 10)
    for y in range(10):
        for x in range(10):
            r = rnd.random()
            if y == 6 and r < 0.4:
                c.set(x, y, "night-1")
            elif r < 0.08:
                c.set(x, y, "night-1")
            elif r < 0.14:
                c.set(x, y, "dusk-3")
            elif r < 0.17:
                c.set(x, y, "beige-1")
    return c


# ---------------------------------------------------------------------------
# Large faces, 21x21: shown when only one or two people are on the call (two
# tiles side by side, 1px apart, fill the 43x21 screen). Each is a 1:1 crop of
# the tier's roster portrait (art/sprites/portraits.py), so they match exactly,
# with a few touch-ups where the crop cut something that matters.
# ---------------------------------------------------------------------------
LARGE = 21
# top-left of the 21x21 window in the 32x32 portrait
LARGE_CROP = {
    "intern": (6, 4), "junior-dev": (6, 4), "senior-10x": (5, 3),
    "scrum-team": (5, 8), "ai-copilot": (5, 3), "agent-swarm": (5, 6),
    "quantum-farm": (4, 5), "alien": (5, 6), "singularity": (5, 6),
    "mike": (5, 2),
}
# dev-farm: the portrait's four call tiles, 10x10 each, around the bezel
FARM_LARGE = [(4, 3), (17, 3), (4, 15), (18, 15)]


def _portrait(tier):
    import portraits  # art/sprites/portraits.py (on the path via common)
    return portraits.TIERS[tier]()


def _crop(src, x0, y0, w, h):
    c = Canvas(w, h)
    for y in range(h):
        for x in range(w):
            c.set(x, y, src.get(x0 + x, y0 + y))
    return c


def draw_large(tier):
    p = _portrait(tier)
    if tier == "dev-farm":
        c = Canvas(LARGE, LARGE)
        c.rect(0, 0, LARGE - 1, LARGE - 1, "cat-2")         # the monitor bezel
        for i, (x0, y0) in enumerate(FARM_LARGE):
            c.paste(_crop(p, x0, y0, 10, 10), (i % 2) * 11, (i // 2) * 11)
        # the active-speaker frame, redrawn on the smaller top-left feed
        for k in range(10):
            for x, y in ((k, 0), (k, 9), (0, k), (9, k)):
                c.set(x, y, "teal")
    else:
        x0, y0 = LARGE_CROP[tier]
        c = _crop(p, x0, y0, LARGE, LARGE)
    for y in range(LARGE):                                   # opaque tile
        for x in range(LARGE):
            if c.get(x, y) is None:
                c.set(x, y, "night-1")
    return c


def render():
    out = {f"faces/{t}.png": draw_face(t) for t in TIERS}
    out["faces/grain.png"] = draw_grain()
    for t in TIERS:
        out[f"faces/large/{t}.png"] = draw_large(t)
    return out


if __name__ == "__main__":
    import runpy
    runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "build.py"),
                   run_name="__main__")
