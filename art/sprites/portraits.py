"""32x32 roster portraits for all 11 tiers (v2, "character studies").

Every portrait is a little scene: a figure lit by cyan screen glow from the
left and warm amber lamp light from the right, in front of a background
prop that tells their story, inside a 1px rounded night-4 frame with a
stepped vignette.

How a portrait is made:
  1. `bg` paints the frame, the vignette and the story prop (no outline).
  2. The figure is drawn on its own layer, mostly as hand-placed ASCII
     stamps (heads, faces, props) plus a few primitives (torsos, rings).
  3. `finish` adds rim light to the figure's outer edge (cyan left, amber
     right), outlines it in cat-0 and clips it inside the frame.

Public API used by build.py: render() -> {path: Canvas}, composites().
"""
import math
import random

from pix import Canvas

S = 32
OUT = "frontend/src/assets/portraits/{}.png"


# ---------------------------------------------------------------------------
# frame + background
# ---------------------------------------------------------------------------
def inside(x, y):
    """True for pixels inside the rounded border."""
    if not (1 <= x <= S - 2 and 1 <= y <= S - 2):
        return False
    return (x, y) not in ((1, 1), (S - 2, 1), (1, S - 2), (S - 2, S - 2))


def frame(c):
    for i in range(2, S - 2):
        for x, y in ((i, 0), (i, S - 1), (0, i), (S - 1, i)):
            c.set(x, y, "night-4")
    for x, y in ((1, 1), (S - 2, 1), (1, S - 2), (S - 2, S - 2)):
        c.set(x, y, "night-4")


def bg(center="night-3", mid="night-2", edge="night-1", cy=13.5,
       wash_left="cyan-0", wash_right=None):
    """Stepped radial vignette, lighter behind the head, darker corners.

    wash_left/right tint a dithered strip along that edge: the screen glow
    (cyan) and lamp (warm) reaching the wall."""
    c = Canvas(S, S)
    for y in range(S):
        for x in range(S):
            if not inside(x, y):
                continue
            d = math.hypot(x - 15.5, (y - cy) * 1.1)
            if d < 9.5:
                col = center
            elif d < 11 and (x + y) % 2 == 0:
                col = center
            elif d < 15:
                col = mid
            elif d < 16.5 and (x + y) % 2 == 0:
                col = mid
            else:
                col = edge
            c.set(x, y, col)
    for wash, xs in ((wash_left, (1, 2, 3)), (wash_right, (30, 29, 28))):
        if not wash:
            continue
        for y in range(4, 28):
            for i, x in enumerate(xs):
                # solid at the very edge, dithered one step in
                if i == 0 or (i == 1 and (x + y) % 2 == 0) or \
                        (i == 2 and (x + y) % 4 == 0 and 8 < y < 24):
                    c.set(x, y, wash)
    frame(c)
    return c


# rim light: colour on the figure's outer edge -> lit colour
CYAN_RIM = {
    "skin-2": "beige-3", "skin-1": "beige-2", "skin-0": "skin-1",
    "beige-3": "ivory", "beige-2": "beige-3", "beige-1": "beige-2",
    "dusk-1": "dusk-3", "dusk-2": "cyan-1", "dusk-3": "cyan-2",
    "night-4": "night-5", "night-5": "cyan-2", "night-3": "night-5",
    "cat-1": "night-4", "cat-2": "night-5", "amber-0": "amber-1",
    "amber-1": "dusk-3", "amber-2": "beige-2", "wine-1": "dusk-2",
    "wine-2": "dusk-3", "wine-3": "beige-2", "teal": "cyan-3",
    "cyan-1": "cyan-2", "cyan-2": "cyan-3", "ivory": "ivory",
}
AMBER_RIM = {
    "skin-2": "amber-4", "skin-1": "amber-3", "skin-0": "amber-2",
    "beige-3": "amber-4", "beige-2": "amber-4", "beige-1": "amber-3",
    "dusk-1": "amber-1", "dusk-2": "amber-2", "dusk-3": "amber-3",
    "night-4": "amber-1", "night-5": "amber-2", "night-3": "amber-1",
    "cat-1": "amber-0", "cat-2": "amber-1", "amber-0": "amber-2",
    "amber-1": "amber-3", "amber-2": "amber-3", "wine-1": "wine-3",
    "wine-2": "amber-2", "wine-3": "amber-3", "teal": "amber-4",
    "cyan-1": "teal", "cyan-2": "amber-4", "ivory": "amber-4",
}


def rim(f, left=CYAN_RIM, right=AMBER_RIM, y0=0, y1=S - 1, skip=()):
    """Light the outermost figure pixel on each side of every row."""
    hits = []
    for y in range(y0, y1 + 1):
        for x in range(S):
            col = f.get(x, y)
            if col is None or col in skip:
                continue
            if left and f.get(x - 1, y) is None and col in left:
                hits.append((x, y, left[col]))
            elif right and f.get(x + 1, y) is None and col in right:
                hits.append((x, y, right[col]))
    for x, y, col in hits:
        f.set(x, y, col)


def finish(back, fig, rim_kw=None, outline=True, over=None):
    """Rim-light + outline the figure, then lay it inside the frame.

    over: optional layer drawn after the outline (glows, sparkles)."""
    if rim_kw is not False:
        rim(fig, **(rim_kw or {}))
    if outline:
        fig.outline()
    for layer in (fig, over):
        if layer is None:
            continue
        for y in range(S):
            for x in range(S):
                col = layer.get(x, y)
                if col is not None and inside(x, y):
                    back.set(x, y, col)
    return back


# ---------------------------------------------------------------------------
# drawing helpers
# ---------------------------------------------------------------------------
SKIN = {"S": "skin-2", "s": "skin-1", "d": "skin-0", "e": "cat-0",
        "w": "ivory", "m": "wine-1", "t": "ivory", "o": "cat-0"}


def k(**kw):
    """SKIN key extended with per-portrait letters (a=amber-1 style)."""
    out = dict(SKIN)
    out.update({ch: col.replace("_", "-") for ch, col in kw.items()})
    return out


def torso(f, cx, top, halfs, main, shade=None, light=None, bottom=30):
    """Rounded shoulders: halfs[i] is the half width of row top+i (the last
    value repeats).  Left third gets `light`, right third `shade`."""
    for i, y in enumerate(range(top, bottom + 1)):
        hw = halfs[min(i, len(halfs) - 1)]
        x0, x1 = int(cx - hw), int(cx + hw)
        for x in range(x0, x1 + 1):
            col = main
            if light and x <= x0 + 1 and i > 0:
                col = light
            if shade and x >= x1 - 1 and i > 0:
                col = shade
            f.set(x, y, col)


def ring(c, cx, cy, rx, ry, col, tilt=0.0, part=None, steps=360):
    """Pixel ellipse outline.  part(t, z) -> bool filters front/back by the
    depth z (sin of the angle): z > 0 is the half nearer the viewer."""
    seen = set()
    ct, st = math.cos(tilt), math.sin(tilt)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        x, y = rx * math.cos(a), ry * math.sin(a)
        px, py = round(cx + x * ct - y * st), round(cy + x * st + y * ct)
        if (px, py) in seen:
            continue
        seen.add((px, py))
        if part is None or part(math.sin(a)):
            c.set(px, py, col)


GLYPH = {  # 3x5 font for the few letters that fit
    "0": ["###", "#.#", "#.#", "#.#", "###"],
    "1": [".#.", "##.", ".#.", ".#.", "###"],
}


def text(c, x, y, s, col):
    for ch in s:
        c.stamp(x, y, GLYPH[ch], {"#": col})
        x += 4


# ---------------------------------------------------------------------------
# 1. intern: backwards cap, lanyard, a coffee run that isn't for them
# ---------------------------------------------------------------------------
def intern():
    b = bg(wash_right="dusk-1")
    # wall clock, 3:40 am
    b.stamp(3, 3, [
        ".nnn.",
        "nbbbn",
        "nbo.n",
        "nboon",
        ".nnn.",
    ], {"n": "night-5", "b": "beige-1", "o": "cat-1", ".": None})
    b.set(5, 6, "beige-1")
    b.set(5, 5, "red")  # second hand blip

    f = Canvas(S, S)
    torso(f, 15.5, 22, [4, 8, 10, 11, 12, 12, 13], "cyan-1",
          shade="cyan-0", light="cyan-2")
    f.rect(13, 21, 18, 23, "skin-1")                     # neck
    f.hline(14, 17, 23, "skin-0")
    f.stamp(12, 22, ["u......u", ".u....u."], {"u": "cyan-2"})  # collar
    # lanyard + badge
    f.line(13, 24, 15, 27, "wine-3")
    f.line(18, 24, 17, 26, "wine-3")
    f.stamp(14, 26, [
        "rrrrr",
        "BnnnB",
        "BBBBB",
        "BnnBB",
    ], {"r": "red", "B": "ivory", "n": "night-4"})

    head = [
        "......kkkk.......",
        "....kKKKKKKk.....",
        "...kKjjKKKKKk....",
        "..kKjKKKKKKKKk...",
        "..kKKKKhhKKKKkqq.",
        "..kkkkhHHhkkkkqqq",
        "..HSSSSSSSSSSH...",
        "..HSHHSSSSHHSH...",
        "..SSSSSSSSSSSS...",
        ".sSSweSSSSweSSs..",
        ".SSSeeSSSSeeSSd..",
        ".sSSssSSSSssSsd..",
        "..SSSSSSsSSSSs...",
        "..SSSmSSSSmSSs...",
        "..SSSSmttmSSSs...",
        "...SSSSmmSSSs....",
        "....sSSSSSSs.....",
        ".....ssSSss......",
    ]
    f.stamp(8, 3, head, k(K="wine-3", j="red", k="wine-2", q="wine-1",
                          H="amber-1", h="amber-0"))
    # a coffee run: two cups in a tray, neither of them theirs
    cup = [
        ".oOOo.",
        "oOOOOo",
        ".CCCc.",
        ".AAAa.",
        ".AAAa.",
        ".CCCc.",
        "..CCc.",
    ]
    ckey = {"o": "beige-1", "O": "beige-2", "C": "ivory", "c": "beige-2",
            "A": "amber-2", "a": "amber-1", "n": "amber-0"}
    f.stamp(1, 19, cup, ckey)
    f.stamp(6, 20, cup, ckey)
    f.stamp(1, 26, [
        "PPPPPPPPPPSS.",
        ".pppppppppSSs",
        "...........s.",
    ], {"P": "amber-1", "p": "amber-0", "S": "skin-2", "s": "skin-1"})
    # steam
    o = Canvas(S, S)
    o.stamp(3, 14, [".c..c.", "c..c..", ".c..c.", "..c..c"],
            {"c": "beige-0"})
    return finish(b, f, over=o)


# ---------------------------------------------------------------------------
# 2. junior dev: hoodie, headphones round the neck, energy drink, red build
# ---------------------------------------------------------------------------
def junior_dev():
    b = bg(wash_left="cyan-0", wash_right="dusk-1")
    # monitor edge on the left: the build is red
    b.rect(1, 6, 5, 18, "cat-2")
    b.rect(1, 7, 4, 17, "cyan-0")
    for y, w, col in ((8, 2, "cyan-1"), (10, 3, "cyan-1"), (12, 2, "red"),
                      (13, 3, "red"), (15, 2, "cyan-1")):
        b.hline(1, w, y, col)
    b.vline(5, 6, 18, "night-4")

    f = Canvas(S, S)
    torso(f, 15.5, 22, [5, 9, 11, 12, 13, 13, 14], "dusk-2",
          shade="dusk-1", light="dusk-3")
    # hood bunched behind the neck
    f.stamp(10, 20, [
        "..hhhhhhhhh.",
        ".hHHHHHHHHHh",
        "hHH......HHh",
    ], {"h": "dusk-1", "H": "dusk-3"})
    f.rect(13, 21, 18, 24, "skin-1")
    f.hline(13, 18, 21, "skin-0")
    # hoodie strings
    f.vline(13, 25, 28, "ivory"); f.vline(18, 25, 27, "ivory")
    # headphones resting on the collarbone
    f.stamp(9, 22, [
        ".Cc........Cc.",
        "CCcb......bCCc",
        "Cccbbbbbbbbccc",
        ".cc........cc.",
    ], {"c": "wine-2", "C": "wine-3", "b": "cat-2"})

    head = [
        "......i..i......",
        "....iiJiiJii....",
        "...iJJiiiiiiI...",
        "..iJiiiiiiiiiI..",
        ".iiJiiiiiiiiiIi.",
        ".iJiiSiiiiSiiIi.",
        ".iiSSSSiiSSSSIi.",
        ".iSSSkSSSSkSSSi.",
        "..SSkSSSSSSkSS..",
        ".sSSweSSSSweSSs.",
        ".SSSweSSSSweSSd.",
        ".sSSbbSSSSbbSsd.",
        "..SSSSSSsSSSSs..",
        "..SSSmmmmmmSSs..",
        "..SSmttttttmSs..",
        "...SSmmmmmmSs...",
        "....sSSSSSSs....",
    ]
    f.stamp(8, 4, head, k(i="cat-1", J="night-4", I="cat-2", k="cat-1",
                          b="dusk-2"))
    # sweat drop
    f.stamp(23, 9, ["z", "Z"], {"z": "cyan-3", "Z": "cyan-2"})
    # energy drink, fingers round it
    f.stamp(21, 19, [
        ".bbbb.",
        ".BbbB.",
        ".nntn.",
        ".nttn.",
        "SStnn.",
        "Ssttn.",
        "SStnn.",
        ".ntnn.",
        ".nnnn.",
    ], {"b": "beige-1", "B": "beige-2", "n": "night-0", "t": "teal",
        "S": "skin-2", "s": "skin-1"})
    return finish(b, f, rim_kw={"skip": ("cyan-3",)})


# ---------------------------------------------------------------------------
# 3. dev farm: a 2x2 video call. one talking, one frozen, one muted, one asleep
# ---------------------------------------------------------------------------
def _call_face(c, x0, y0, skin, hair, shirt, mouth, eyes="open", extra=None):
    """A 13x13 call tile at (x0, y0)."""
    sk = {"skin-2": ("skin-2", "skin-1"), "skin-1": ("skin-1", "skin-0"),
          "skin-0": ("skin-0", "amber-0")}[skin]
    rows = [
        ".............",
        ".............",
        "....hhhhh....",
        "...hhhhhhh...",
        "...hSSSSSh...",
        "...SeSSSeS...",
        "...SSSSSSs...",
        "...SSmmmSs...",
        "....SSSSs....",
        "..TTTsssTTT..",
        ".TTTTTTTTTTT.",
        "TTTTTTTTTTTTT",
        "TTTTTTTTTTTTT",
    ]
    key = {"h": hair, "S": sk[0], "s": sk[1], "e": "cat-0", "m": mouth,
           "T": shirt}
    if eyes == "shut":
        rows[5] = "...SdSSSdS..."
        key["d"] = sk[1]
    c.stamp(x0, y0, rows, key)
    if extra:
        extra(c, x0, y0)


def dev_farm():
    b = bg(center="night-2", mid="night-2", edge="night-1", wash_left=None)
    f = Canvas(S, S)
    # monitor bezel
    f.rect(2, 2, 29, 27, "cat-2")
    f.hline(2, 29, 2, "night-4")
    tiles = [(3, 3, "night-3"), (16, 3, "dusk-1"),
             (3, 15, "cyan-0"), (16, 15, "amber-0")]
    for x0, y0, col in tiles:
        f.rect(x0, y0, x0 + 12, y0 + 11, col)
    # top left: talking, active-speaker frame
    _call_face(f, 3, 2, "skin-2", "amber-1", "teal", "wine-1")
    f.set(9, 9, "wine-2"); f.set(8, 10, "ivory")  # open mouth (overdrawn)
    f.stamp(5, 6, ["c", "c", "C"], {"c": "night-5", "C": "night-5"})
    for x in range(3, 16):
        f.set(x, 3, "teal"); f.set(x, 14, "teal")
    for y in range(3, 15):
        f.set(3, y, "teal"); f.set(15, y, "teal")
    # top right: frozen mid-sneeze, pixelated
    _call_face(f, 16, 2, "skin-1", "cat-1", "wine-2", "wine-1")
    for by in range(3, 15, 2):
        for bx in range(16, 29, 2):
            col = f.get(bx + 1, by + 1)
            for yy in range(by, min(by + 2, 15)):
                for xx in range(bx, min(bx + 2, 29)):
                    f.set(xx, yy, col)
    f.stamp(25, 4, ["wW", "Ww"], {"w": "ivory", "W": "night-5"})  # buffering
    # bottom left: talking into a muted mic
    _call_face(f, 3, 15, "skin-0", "cat-1", "amber-2", "cat-0")
    f.set(9, 22, "wine-1"); f.set(8, 22, "cat-0"); f.set(10, 22, "cat-0")
    f.stamp(4, 21, [
        ".rrr.",
        "rr..r",
        "r.r.r",
        "r..rr",
        ".rrr.",
    ], {"r": "red"})
    # bottom right: asleep
    _call_face(f, 16, 15, "skin-2", "beige-2", "night-5", "skin-1",
               eyes="shut")
    f.stamp(26, 16, ["zzz", ".z.", "z..", "zzz"], {"z": "ivory"})
    # name strip + stand
    f.rect(12, 28, 19, 28, "night-4")
    f.rect(9, 29, 22, 30, "night-5")
    return finish(b, f, rim_kw=False)


# ---------------------------------------------------------------------------
# 4. senior 10x: man bun, beard, glasses full of code, smug, clacky keyboard
# ---------------------------------------------------------------------------
def senior_10x():
    b = bg(wash_left="cyan-0", wash_right="dusk-1")
    # big monitor on the left, the code he's not even looking at
    b.rect(1, 4, 6, 20, "cyan-0")
    for y, w in ((6, 3), (8, 4), (9, 2), (11, 4), (13, 3), (15, 4), (17, 2)):
        b.hline(2, 1 + w, y, "cyan-1")
    b.vline(6, 4, 20, "cat-2")
    # mug, still steaming
    b.stamp(24, 12, [
        "......",
        "......",
        "oooooo.",
        "oIIIIoo",
        "oIccIo.o",
        "oIIIIo.o",
        "oIIIIoo",
        ".oooo.",
    ], {"c": "night-5", "I": "beige-2", "o": "cat-0", "c": "cyan-1"})
    b.set(26, 12, "night-5"); b.set(28, 12, "night-5")
    b.set(25, 13, "night-5"); b.set(27, 13, "night-5")

    f = Canvas(S, S)
    torso(f, 15.5, 22, [6, 9, 11, 12, 13, 13, 14], "wine-2",
          shade="wine-1", light="wine-3")
    for x in (6, 10, 21, 25):                 # flannel checks
        f.vline(x, 24, 30, "wine-1")
    for y in (26, 29):
        f.hline(3, 28, y, "wine-1")
    f.rect(13, 22, 18, 30, "cat-2")           # dark tee in the open shirt
    f.stamp(12, 22, ["W......W", ".W....W.", "..W..W.."], {"W": "wine-3"})
    head = [
        "......aaa.......",
        ".....aYAAa......",
        "......aqa.......",
        "....aAAYAAAa....",
        "...aAYAAAAAAa...",
        "..aAAaAAAAaAAa..",
        "..aASSSSSSSSAa..",
        "..aSSSSSSSSSSa..",
        "..SSkkkSSSSSSS..",
        "..SSSSSSSkkkSS..",
        ".soooooooooooos.",
        ".sogzzgooggzgod.",
        ".SoggzgooggzzoS.",
        "..oooooSSooooo..",
        "..AAAAAssAAAAA..",
        "..aAYYAAAAAYma..",
        "..aAAAAmmmmmAa..",
        "..aAAAAAAAAAAa..",
        "...aAAYAAAAAa...",
        "....aAAAAAAa....",
        ".....aaAAaa.....",
    ]
    f.stamp(8, 2, head, k(a="amber-0", A="amber-1", Y="amber-2", q="teal",
                          k="amber-0", g="cyan-1", z="cyan-3"))
    # mechanical keyboard, RGB underglow
    kb = Canvas(S, S)
    kb.stamp(1, 26, [
        ".oooooooooooooooooooooooooooo.",
        "oaKKKKKKKKKKKKKKKKKKKKKKKKKKco",
        "oKkKkKkKkKkKkKkKkKkKkKkKkKkKKo",
        "oKKKKKKrKKKKKKKKKKKKKKKKKKKKKo",
        "1122233344455566677788899900ee",
    ], {"o": "cat-0", "K": "beige-2", "k": "beige-0", "a": "amber-3",
        "c": "cyan-2", "r": "wine-3",
        "1": "cyan-1", "2": "cyan-2", "3": "teal", "4": "cyan-3",
        "5": "beige-3", "6": "amber-4", "7": "amber-3", "8": "amber-2",
        "9": "wine-3", "0": "wine-2", "e": "dusk-2"})
    return finish(b, f, over=kb)


# ---------------------------------------------------------------------------
# 5. scrum team: three people, a sticky-note wall, a burndown going up
# ---------------------------------------------------------------------------
def scrum_team():
    b = bg(center="night-3", wash_left=None)
    # board
    b.rect(2, 2, 29, 16, "beige-0")
    b.rect(3, 3, 28, 15, "beige-1")
    b.vline(11, 3, 15, "beige-0"); b.vline(20, 3, 15, "beige-0")
    notes = {  # (x, y): colour, three columns: todo / doing / done
        (4, 4): "amber-3", (7, 4): "amber-3", (4, 8): "wine-3",
        (7, 8): "amber-3", (4, 12): "amber-3", (7, 12): "cyan-2",
        (13, 4): "cyan-2", (16, 4): "amber-3", (13, 8): "wine-3",
        (22, 4): "teal", (25, 4): "teal", (22, 8): "teal",
    }
    for (x, y), col in notes.items():
        b.rect(x, y, x + 2, y + 2, col)
        b.hline(x, x + 1, y + 1, "beige-0" if col != "wine-3" else "wine-1")

    f = Canvas(S, S)

    def person(x0, y0, rows, key, shirt, sh):
        torso(f, x0 + 3, y0 + 9, [2, 4, 4, 5], shirt, shade=sh)
        f.stamp(x0, y0, rows, key)

    # right: tired, holding coffee
    person(22, 13, [
        ".hhhhh.",
        "hhhhhhh",
        "hSSSSSh",
        "SeSSSeS",
        "SSSSSSs",
        "SSmmmSs",
        ".SSSSs.",
        "..sss..",
    ], k(h="cat-1", S="skin-0", s="amber-0", m="amber-0"),
        "night-5", "night-4")
    # left: holding the burndown, proud
    person(3, 13, [
        ".hhhhh.",
        "hhhhhhhh",
        "hSSSSSsh",
        "SeSSSeSh",
        "SSSSSSs.",
        "SmSSSmS.",
        ".SmmmS..",
        "..sss...",
    ], k(h="wine-1"), "teal", "cyan-1")
    # middle, front and taller: the scrum master, thumbs up
    person(12, 11, [
        "..hhhh..",
        ".hhhhhh.",
        "hhSSSShh",
        "hSSSSSSh",
        "SweSSweS",
        "SSSSSSSs",
        "SmSSSSmS",
        ".SmmmmS.",
        "..ssss..",
    ], k(h="cat-1", m="wine-1", w="ivory"),
        "wine-2", "wine-1")
    f.rect(13, 21, 18, 21, "wine-2")
    # coffee for the right one
    f.stamp(26, 24, ["oo", "CC", "CC"], {"o": "beige-1", "C": "ivory"})
    # burndown chart, trending the wrong way
    f.stamp(1, 21, [
        "WWWWWWWW",
        "WaWWWrrW",
        "WaWWWWrW",
        "WaWWrWWW",
        "WaWrWWWW",
        "WarWWWWW",
        "WaaaaaaW",
        "WWWWWWWW",
    ], {"W": "ivory", "a": "night-4", "b": "beige-1", "r": "red"})
    f.stamp(8, 24, ["S", "S"], {"S": "skin-2"})
    return finish(b, f)


# ---------------------------------------------------------------------------
# 6. ai copilot: a monitor-faced robot, waving, a little too happy to help
# ---------------------------------------------------------------------------
def ai_copilot():
    b = bg(wash_left="cyan-0")
    # chat bubble
    o = Canvas(S, S)
    o.stamp(20, 2, [
        ".WWWWWWWW.",
        "WWWWWWWWWW",
        "WWcWWcWWcW",
        "WWWWWWWWWW",
        ".WWWWWWWW.",
        "..WW......",
        "..W.......",
    ], {"W": "ivory", "c": "cyan-1"})

    f = Canvas(S, S)
    torso(f, 14.5, 24, [4, 8, 10, 11, 11], "beige-1", shade="beige-0",
          light="beige-2")
    f.rect(13, 21, 16, 24, "night-4")                  # neck stalk
    f.hline(13, 16, 22, "night-5")
    f.rect(11, 26, 18, 28, "night-4")                  # chest panel
    f.set(12, 27, "teal"); f.set(14, 27, "amber-3"); f.set(16, 27, "red")
    # monitor head
    head = [
        "........a.......",
        "........A.......",
        "..BBBBBBBBBBBBB.",
        ".BWWWWWWWWWWWWBb",
        ".BWQQQQQQQQQQWBb",
        ".BWQQQQQQQQQQWBb",
        ".BWQQcQQQQcQQWBb",
        ".BWQcQcQQcQcQWBb",
        ".BWQQQQQQQQQQWBb",
        ".BWQrcccccccrWBb",
        ".BWQQcccccccQWBb",
        ".BWQQQcccccQQWBb",
        ".BWQQQQQQQQQQWBb",
        ".BWWWWWWWWWWWWBb",
        "..BBBBBBBBBBBBBb",
        "...bbbbbbbbbbbb.",
    ]
    f.stamp(6, 5, head, {"a": "amber-4", "A": "night-5", "B": "beige-2",
                         "W": "beige-3", "b": "beige-0", "Q": "cyan-0",
                         "c": "cyan-3", "r": "wine-3"})
    f.set(14, 4, "amber-3")
    # waving arm
    f.stamp(2, 10, [
        "h.h.",
        "hhhh",
        "hhhh",
        ".jj.",
        ".jj.",
        "..jj",
        "...jj",
        "....jj",
    ], {"h": "ivory", "j": "night-5"})                  # waving
    o.stamp(1, 8, ["...", "c.c", ".c."], {"c": "amber-4"})  # sparkle
    return finish(b, f, over=o)


# ---------------------------------------------------------------------------
# 7. agent swarm: one bot in front, its copies queueing behind
# ---------------------------------------------------------------------------
BOT = [
    "......aa......",
    "......NN......",
    "..BBBBBBBBBB..",
    ".BWWWWWWWWWWb.",
    ".BQQQQQQQQQQb.",
    ".BQccQQQQccQb.",
    ".BQccQQQQccQb.",
    ".BQQQQQQQQQQb.",
    ".BBBBBBBBBBBb.",
    ".BBBBnnnnBBBb.",
    "..bbbbbbbbbb..",
    "....nnnnnn....",
    ".TTTTTTTTTTTT.",
    "TTTTTPPPPTTTTt",
    "TTTTTPppPTTTTt",
    "TTTTTPPPPTTTTt",
    "TTTTTTTTTTTTTt",
    "TTTTTTTTTTTTTt",
    "TTTTTTTTTTTTTt",
    "TTTTTTTTTTTTTt",
]
MINI = [  # the same bot at ~60%
    "...aa...",
    ".BBBBBB.",
    "BQQQQQQB",
    "BQcQQcQB",
    "BBBBBBBB",
    "..nnnn..",
    ".TTTTTT.",
    "TTTTTTTT",
    "TTTTTTTT",
    "TTTTTTTT",
    "TTTTTTTT",
    "TTTTTTTT",
]


def agent_swarm():
    b = bg(center="night-2", wash_left="cyan-0", wash_right="dusk-1")
    far = {"a": "night-4", "B": "night-4", "Q": "night-1", "c": "cyan-1",
           "n": "night-3", "T": "night-3"}
    near = {"a": "night-5", "B": "night-5", "Q": "night-1", "c": "cyan-2",
            "n": "night-4", "T": "night-4"}
    # copies, far to near; each outlined so the stack separates
    for x0, y0, key in ((7, 2, far), (17, 2, far), (2, 7, near),
                        (22, 7, near)):
        g = Canvas(S, S)
        g.stamp(x0, y0, MINI, key)
        g.outline("night-1")
        for y in range(S):
            for x in range(S):
                if g.get(x, y) and inside(x, y):
                    b.set(x, y, g.get(x, y))
    f = Canvas(S, S)
    f.stamp(9, 12, BOT, {"a": "amber-4", "N": "night-5", "B": "beige-2",
                         "W": "ivory", "b": "beige-0", "Q": "cyan-0",
                         "c": "cyan-3", "n": "night-4", "T": "beige-1",
                         "t": "beige-0", "P": "night-4", "p": "teal"})
    return finish(b, f, rim_kw={"skip": ("cyan-3", "teal")})


# ---------------------------------------------------------------------------
# 8. quantum farm: one rack, in two states at once
# ---------------------------------------------------------------------------
RACK = [
    "oooooooooo",
    "oNNNNNNNNo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oDvvvvDLDo",
    "oDDDDDDDDo",
    "oNNNNNNNNo",
    "oooooooooo",
    ".o......o.",
]


def quantum_farm():
    b = bg(center="night-2", wash_left="cyan-0", wash_right="dusk-1")
    # floor glow
    for x0, x1, y in ((7, 24, 27), (4, 27, 28), (8, 23, 29)):
        for x in range(x0, x1 + 1):
            if (x + y) % 2 == 0 or y == 28:
                b.set(x, y, "cyan-0")
    # the two states it is also in: see-through, offset, colour-split
    for dx, dy, line, fill, led, label, lx in (
            (-6, -1, "cyan-1", "cyan-0", "cyan-2", "0", 3),
            (6, 1, "amber-1", "wine-0", "amber-3", "1", 26)):
        g = Canvas(S, S)
        g.stamp(11 + dx, 4 + dy, RACK, {"o": line, "N": line, "D": fill,
                                        "v": line, "L": led})
        for y in range(S):
            for x in range(S):
                c2 = g.get(x, y)
                if c2 is None or not inside(x, y):
                    continue
                if c2 == fill and (x + y) % 2:
                    continue
                b.set(x, y, c2)
    f = Canvas(S, S)
    f.stamp(11, 4, RACK, {"o": "night-5", "N": "night-4", "D": "cat-2",
                          "v": "night-3", "L": "teal"})
    leds = ["cyan-3", "amber-3", "cyan-3", "amber-3", "teal", "cyan-3",
            "amber-3", "cyan-3"]
    for i, col in enumerate(leds):
        f.set(18, 7 + 2 * i, col)
    o = Canvas(S, S)
    for x, y, col in ((9, 2, "cyan-3"), (23, 8, "amber-4"), (3, 14, "cyan-2"),
                      (28, 17, "amber-3"), (8, 25, "cyan-3"),
                      (22, 26, "amber-4"), (15, 1, "ivory")):
        o.set(x, y, col)
    return finish(b, f, rim_kw={"skip": ("cyan-3", "amber-3", "teal")},
                  over=o)


# ---------------------------------------------------------------------------
# 9. alien: hood up, three tired eyes, laptop with a souvenir sticker
# ---------------------------------------------------------------------------
def alien():
    b = bg(wash_left="cyan-0", wash_right="dusk-1")
    for x, y, col in ((4, 4, "ivory"), (26, 6, "cyan-3"), (7, 10, "beige-1"),
                      (25, 12, "beige-1"), (3, 16, "beige-1"),
                      (28, 3, "beige-1")):
        b.set(x, y, col)

    f = Canvas(S, S)
    torso(f, 15.5, 21, [6, 9, 11, 12, 13, 13], "dusk-2", shade="dusk-1",
          light="dusk-3")
    head = [
        "......hhhhhhhh......",
        "....hhHHHHHHHHhh....",
        "...hHHHhhhhhhHHHh...",
        "..hHHhhGGGGGGhhHHh..",
        "..hHhGGGGGGGGGGhHh..",
        ".hHhGGGGllllGGGGhHh.",
        ".hHhGGGGeeeeGGGGhHh.",
        ".hHhGGGGGGGGGGGghHh.",
        ".hHhGlllGGGGlllghHh.",
        ".hHhGeeeGGGGeeeghHh.",
        "..hHhGGGGGGGGGghHh..",
        "..hHhhGGGGGGGgghHh..",
        "...hHhhGmmmmGghHh...",
        "....hHhhGGGGghHh....",
        ".....hHHhggghHH.....",
        "......hHHHHHHH......",
    ]
    f.stamp(6, 4, head, {"h": "dusk-1", "H": "dusk-2", "G": "teal",
                         "g": "cyan-1", "l": "cyan-1", "e": "cat-0",
                         "m": "cyan-0"})
    f.vline(13, 20, 22, "ivory"); f.vline(18, 20, 22, "ivory")  # strings
    # laptop lid from behind
    f.stamp(4, 23, [
        "LLLLLLLLLLLLLLLLLLLLLLLL",
        "LllllllllllllllllllllllL",
        "LlllllCCClllllllllllllll",
        "LllllCttCClllllRRlRRlllL",
        "LllllCtCCtlllllRRRRRlllL",
        "LllllCCCttllllllRRRllllL",
        "LlllllCCClllllllLRllllL",
        "LllllllllllllllllllllllL",
    ], {"L": "beige-2", "l": "beige-1", "C": "cyan-2", "t": "teal",
        "R": "red"})
    return finish(b, f)


# ---------------------------------------------------------------------------
# 10. singularity: an eye-orb with orbiting rings, code raining behind
# ---------------------------------------------------------------------------
def singularity():
    b = bg(center="dusk-0", mid="night-2", edge="night-0", cy=15,
           wash_left=None)
    cx, cy = 15.5, 15.5
    for y in range(S):                       # soft glow
        for x in range(S):
            if inside(x, y) and math.hypot(x - cx, y - cy) < 9.5:
                b.set(x, y, "dusk-1")
    rnd = random.Random(11)
    for x in range(2, 30, 2):
        for _ in range(2):
            y = rnd.randint(-4, 26)
            n = rnd.randint(3, 7)
            for i in range(n):
                yy = y + i
                if not inside(x, yy) or math.hypot(x - cx, yy - cy) < 9.5:
                    continue
                b.set(x, yy, "cyan-2" if i == n - 1 else
                      ("cyan-1" if i >= n - 3 else "cyan-0"))
    f = Canvas(S, S)
    ring(f, cx, cy, 14, 4.5, "night-5", tilt=-0.4, part=lambda z: z < 0)
    o = Canvas(S, S)
    o.ellipse(9, 9, 22, 22, "amber-2")
    o.ellipse(9, 10, 21, 22, "amber-3")
    o.ellipse(10, 11, 21, 21, "amber-4")
    o.ellipse(12, 12, 19, 19, "cyan-2")      # iris
    o.ellipse(13, 13, 18, 18, "cyan-1")
    o.ellipse(14, 14, 17, 17, "cat-0")       # pupil
    o.rect(12, 11, 13, 12, "ivory")          # glint
    o.set(11, 13, "ivory")
    for x in range(8, 24):                   # outline the orb
        for y in range(8, 24):
            if o.get(x, y) is None and any(
                    o.get(x + dx, y + dy) not in (None, "cat-0")
                    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                f.set(x, y, "cat-0")
    ring(o, cx, cy, 14, 4.5, "cyan-3", tilt=-0.4, part=lambda z: z >= 0)
    for x, y, col in ((2, 20, "ivory"), (28, 10, "amber-4"),
                      (27, 11, "amber-3")):
        o.set(x, y, col)
    return finish(b, f, rim_kw=False, outline=False, over=o)


# ---------------------------------------------------------------------------
# 11. mike: a perfectly ordinary man. the halo is not discussed.
# ---------------------------------------------------------------------------
def mike():
    b = bg(center="night-3", wash_left=None)
    for y in range(S):
        for x in range(S):
            d = math.hypot(x - 15.5, (y - 8) * 1.4)
            if d < 7 and (x + y) % 2 == 0 and b.get(x, y) == "night-3":
                b.set(x, y, "dusk-0")
    f = Canvas(S, S)
    torso(f, 15.5, 24, [5, 9, 11, 12, 13, 13, 14], "night-5",
          shade="night-4", light="dusk-3")
    f.rect(13, 22, 18, 25, "skin-1")
    f.hline(13, 18, 22, "skin-0")
    f.stamp(10, 23, [
        "WWW......WWW",
        ".WWW....WWW.",
        "..WWW..WWW..",
    ], {"W": "ivory"})
    f.vline(15, 26, 29, "night-4")
    f.set(16, 27, "beige-2"); f.set(16, 29, "beige-2")
    head = [
        "....SSSSSS....",
        "..SSWWSSSSSS..",
        ".SSWSSSSSSSSS.",
        ".SSSSSSSSSSSs.",
        "SSSSSSSSSSSSSs",
        "SSSSSSSSSSSSSs",
        "SSbbbSSSSbbbSs",
        "SSSSSSSSSSSSSs",
        "SSSeSSSSSSeSSs",
        "SSSeSSSSSSeSSs",
        ".SSSSSSsSSSSs.",
        ".SSSSSSsSSSSs.",
        ".SSSSSSSSSSSs.",
        "..SSSddddSSs..",
        "...SSSSSSSs...",
        ".....ssss.....",
    ]
    f.stamp(9, 6, head, k(W="beige-3", b="skin-1"))
    for y in (13, 14, 15):
        f.set(8, y, "skin-2"); f.set(23, y, "skin-1")
    o = Canvas(S, S)
    o.stamp(8, 1, [
        "....aaaaaaaa....",
        ".AAa........aAA.",
        "....AAAYYAAA....",
    ], {"a": "amber-2", "A": "amber-3", "Y": "amber-4"})
    warm = {"skin-2": "amber-4", "skin-1": "amber-3", "night-5": "beige-1",
            "dusk-3": "beige-2", "night-4": "amber-1", "ivory": "ivory"}
    return finish(b, f, rim_kw={"left": warm, "right": warm}, over=o)


TIERS = {
    "intern": intern, "junior-dev": junior_dev, "dev-farm": dev_farm,
    "senior-10x": senior_10x, "scrum-team": scrum_team,
    "ai-copilot": ai_copilot, "agent-swarm": agent_swarm,
    "quantum-farm": quantum_farm, "alien": alien,
    "singularity": singularity, "mike": mike,
}


def render():
    return {OUT.format(k): fn() for k, fn in TIERS.items()}


def composites():
    """Preview-only: all portraits in a row (with a 2px gap)."""
    row = Canvas(len(TIERS) * 34, 32)
    for i, fn in enumerate(TIERS.values()):
        row.paste(fn(), i * 34, 0)
    return {"portraits_all": row}
