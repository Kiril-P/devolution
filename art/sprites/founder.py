"""Founder: the hero desk (80x64) and the seated founder sheet (8 x 32x48)."""
from pix import Canvas, hstrip

# Where the founder frame sits inside the desk sprite (top-left, desk pixels).
FOUNDER_OFFSET = (12, 16)


# ---------------------------------------------------------------------------
# Desk
# ---------------------------------------------------------------------------
def draw_desk():
    c = Canvas(80, 64)

    # ---- floor cushion (behind the desk's right leg? no: in front, right) --
    # drawn first so the desk leg overlaps its left edge a little.
    cushion = [
        "....aaaaaaaaa....",
        "..aaAAAAAAaaaaa..",
        ".aAAAAAAAAaaaaaa.",
        "aaAAAAAbAAaaaaaab",
        "aaaAAAAAaaaaaaabb",
        "baaaaaaaaaaaabbbb",
        "bbbaaaaaaaaabbbbb",
        "Bbbbbbbbbbbbbbbbb",
        "BBbbbbbbbbbbbbbBB",
        ".BBBBBbbbbbBBBBB.",
        "..BBBBBBBBBBBBB..",
    ]
    c.stamp(63, 53, cushion, {"A": "wine-3", "a": "wine-2", "b": "wine-1",
                              "B": "wine-0"})
    c.hline(64, 78, 58, "wine-2")             # piping
    c.set(70, 56, "wine-0")  # tuft button
    c.set(69, 55, "wine-2")

    # ---- desk ---------------------------------------------------------------
    DX0, DX1, TOP = 4, 63, 40
    c.rect(DX0, TOP, DX1, TOP + 2, "amber-2")        # top surface (3 rows)
    c.hline(DX0, DX1, TOP, "amber-1")                # far edge, darker
    c.rect(DX0, TOP + 3, DX1, TOP + 6, "amber-1")    # front apron
    c.hline(DX0, DX1, TOP + 3, "amber-3")            # lit front lip
    c.hline(DX0, DX1, TOP + 6, "amber-0")
    c.hline(DX0 + 1, DX1 - 1, TOP + 7, "wine-0")     # shadow under apron
    # wood grain on the apron
    for x, n in ((9, 5), (22, 7), (37, 4), (50, 6)):
        c.hline(x, x + n - 1, TOP + 5, "amber-0")
    # legs
    for lx in (6, 58):
        c.rect(lx, TOP + 7, lx + 3, 63, "amber-1")
        c.vline(lx, TOP + 7, 63, "amber-2")
        c.vline(lx + 3, TOP + 7, 63, "amber-0")
        c.set(lx + 1, TOP + 7, "amber-0")
        c.set(lx + 2, TOP + 7, "amber-0")
    # drawer box hanging under the right side
    c.rect(43, TOP + 7, 57, 55, "amber-1")
    c.hline(43, 57, TOP + 7, "amber-0")
    c.vline(43, TOP + 8, 55, "amber-2")
    c.hline(43, 57, 55, "amber-0")
    c.hline(44, 56, 51, "amber-0")
    c.hline(48, 52, 49, "amber-3")                   # handles
    c.hline(48, 52, 53, "amber-3")

    # ---- CRT ----------------------------------------------------------------
    FX0, FX1, FY0, FY1 = 30, 53, 17, 36             # front face
    c.rect(FX0, FY0, FX1, FY1, "beige-2")
    c.vline(FX0, FY0, FY1, "beige-3")                # left bevel catches lamp
    c.vline(FX0 + 1, FY0, FY1, "beige-3")
    c.hline(FX0, FX1, FY1, "beige-1")
    # side face receding to the right (2:1), in shadow
    for i in range(6):
        x = FX1 + 1 + i
        top = FY0 - 1 - i // 2
        c.vline(x, top, FY1 - 1 - i // 2, "beige-1")
        c.set(x, FY1 - 1 - i // 2, "beige-0")
    for vy in range(20, 32, 2):                      # vents
        c.hline(FX1 + 2, FX1 + 4, vy - (1 if vy > 25 else 0), "beige-0")
    # top face
    for j in range(3):
        c.hline(FX0 + 1 + 2 * j, FX1 + 2 * j, FY0 - 1 - j, "beige-3")
    c.hline(FX0 + 2, FX0 + 9, FY0 - 1, "ivory")      # lamp glint on top edge
    c.hline(FX0 + 1, FX1, FY0, "beige-2")
    # screen recess
    SX0, SX1, SY0, SY1 = 33, 50, 19, 32
    c.rect(SX0 - 1, SY0 - 1, SX1 + 1, SY1 + 1, "beige-1")
    c.hline(SX0 - 1, SX1 + 1, SY1 + 1, "beige-3")
    c.vline(SX1 + 1, SY0 - 1, SY1, "beige-2")
    c.rect(SX0, SY0, SX1, SY1, "cyan-0")
    for x, y in ((SX0, SY0), (SX1, SY0), (SX0, SY1), (SX1, SY1)):
        c.set(x, y, "night-1")
    # code on screen: indented lines, a highlighted keyword, a cursor
    code = [(2, 2, 5, "teal"), (4, 4, 7, "cyan-2"), (4, 6, 4, "cyan-2"),
            (9, 6, 3, "amber-3"), (6, 8, 6, "cyan-2"), (4, 10, 3, "cyan-2"),
            (2, 12, 4, "teal")]
    for dx, dy, n, col in code:
        c.hline(SX0 + dx, SX0 + dx + n - 1, SY0 + dy - 1, col)
    c.hline(SX0 + 7, SX0 + 8, SY0 + 11, "cyan-3")    # cursor
    c.set(SX0 + 1, SY0 + 1, "cyan-3")                # glare
    c.set(SX0 + 2, SY0 + 1, "cyan-1")
    c.set(SX0 + 1, SY0 + 2, "cyan-1")
    # badge + power led
    c.hline(FX0 + 3, FX0 + 7, FY1 - 2, "beige-1")
    c.set(FX1 - 3, FY1 - 2, "teal")
    # sticky note on the bezel corner
    c.rect(FX0 + 1, FY0 + 1, FX0 + 4, FY0 + 4, "amber-4")
    c.hline(FX0 + 1, FX0 + 4, FY0 + 4, "amber-3")
    c.hline(FX0 + 2, FX0 + 3, FY0 + 2, "amber-2")
    # stand
    c.rect(35, 37, 48, 39, "beige-1")
    c.hline(35, 48, 37, "beige-0")
    c.vline(35, 38, 39, "beige-2")

    # ---- keyboard -----------------------------------------------------------
    c.rect(31, 41, 50, 42, "beige-2")
    c.hline(31, 50, 43, "beige-0")
    for kx in range(32, 50, 2):
        c.set(kx, 42, "beige-1")
    c.hline(32, 49, 41, "beige-3")
    c.hline(31, 50, 44, "amber-0")                   # shadow on the lip

    # ---- mug (teal, steaming) -----------------------------------------------
    c.rect(56, 36, 60, 41, "teal")
    c.vline(56, 36, 41, "cyan-3")
    c.vline(60, 36, 41, "cyan-1")
    c.hline(56, 60, 36, "cyan-1")                    # rim / coffee
    c.hline(57, 59, 36, "amber-0")
    c.set(61, 37, "cyan-1"); c.set(62, 38, "cyan-1")
    c.set(62, 39, "cyan-1"); c.set(61, 40, "cyan-1")

    # ---- book stack + papers on the left -------------------------------------
    c.rect(17, 37, 27, 38, "wine-2")
    c.hline(17, 27, 38, "wine-1")
    c.vline(27, 37, 38, "ivory")
    c.rect(18, 35, 26, 36, "cyan-1")
    c.hline(18, 26, 35, "cyan-2")
    c.vline(26, 35, 36, "ivory")
    c.rect(19, 39, 28, 39, "ivory")                  # loose paper

    # ---- lamp -----------------------------------------------------------------
    c.rect(8, 38, 15, 39, "amber-0")                 # base
    c.hline(9, 14, 38, "amber-1")
    c.hline(10, 12, 37, "amber-1")
    c.line(11, 36, 7, 24, "amber-0")                 # lower arm
    c.line(7, 24, 15, 13, "amber-0")                 # upper arm
    c.set(7, 24, "amber-2")                          # elbow joint
    c.set(11, 36, "amber-2")
    shade = [
        "....sss....",
        "...sASSs...",
        "..sAASSSs..",
        "..sASSSSs..",
        ".sAASSSSSs.",
        "sAASSSSSSSs",
        "gggIIIIIggg",
    ]
    c.stamp(13, 11, shade, {"S": "amber-2", "s": "amber-1", "A": "amber-3",
                            "g": "amber-4", "I": "ivory"})
    c.hline(16, 20, 18, "amber-4")                   # light spilling below
    c.set(18, 19, "amber-4")

    # warm light pool on the desk top and on the CRT's left side
    def near(cx, cy, r):
        return lambda x, y: (x - cx) ** 2 + ((y - cy) * 2) ** 2 <= r * r
    c.recolor("amber-2", "amber-3", (DX0, TOP, DX1, TOP + 2), near(19, 41, 12))
    c.recolor("amber-1", "amber-2", (DX0, TOP, DX1, TOP), near(19, 41, 9))
    c.recolor("beige-2", "beige-3", (FX0, FY0, FX1, FY1), near(30, 24, 6))

    # ---- CRT top, now bare (cat.png lies here): vent slots + a warm glint --
    for vx in (40, 44, 48):
        c.hline(vx, vx + 2, 15, "beige-1")
        c.set(vx + 3, 15, "beige-2")
    c.outline()
    return c


# ---------------------------------------------------------------------------
# Founder (seen from behind / three-quarter, seated, facing the CRT)
# ---------------------------------------------------------------------------
HAIR = {"h": "amber-0", "H": "amber-1", "d": "wine-0", "s": "skin-2",
        "S": "skin-1", "c": "cyan-2", "C": "cyan-3"}

HEAD = [
    "..h..h.hh..h..",
    "...hhhhhhhhh.h",
    ".hhHHhhhhhhhhh",
    "hhHHHHhhhhhhhh",
    ".HHHhhhhhhhhhh",
    "hhhhhhhhhhhhhd",
    "hhhhhhhhhhhhdd",
    ".hhhhhhhhhhdsS",
    "dhhhhhhhhhdssc",
    ".dhhhhhhhdsssc",
    ".ddhhhhhdsSsc.",
    "..dddddddSSc..",
]

HEAD_DOWN = [
    "..h..h.hh.h...",
    "..hhhhhhhhhh..",
    ".hHHHhhhhhhhh.",
    "hHHHHHhhhhhhhh",
    "hHHHhhhhhhhhhh",
    "hhhhhhhhhhhhhd",
    "dhhhhhhhhhhhdd",
    ".dhhhhhhhhhdd.",
    "..ddddddddd...",
]


# Per-frame pose. bob: shoulders/hood/head up (-1) for the in-breath.
# head: extra head drop (nod). r: right hand (x, y) of the hand's top-left.
# l: left elbow lift (negative = raised). Frames 0-1 idle, 2-5 typing loop,
# 6-7 slack (leaning back, hands clasped behind the head).
POSE = {
    0: dict(bob=0, head=0, r=(27, 26), l=0),
    1: dict(bob=-1, head=0, r=(27, 26), l=-1),
    2: dict(bob=0, head=0, r=(28, 22), l=1),     # right hand lifts high
    3: dict(bob=0, head=1, r=(28, 25), l=-2),    # right strikes, left elbow up
    4: dict(bob=0, head=0, r=(26, 22), l=1),     # right lifts, shifted left
    5: dict(bob=0, head=1, r=(26, 25), l=-2),    # strike, nod
    6: dict(bob=0, head=0, slack=True),
    7: dict(bob=-1, head=0, slack=True, tilt=True),
}
FRAMES = tuple(range(8))
FRAME_ROLES = ("idle", "idle-breath", "type-1", "type-2", "type-3", "type-4",
               "slack", "slack-sigh")

BODY = [
    "......wwwwwwwwwwwww.....",
    "....wWWwwwwwwwwwwwwwc...",
    "...wWWwwwwwwwwwwwwwwwc..",
    "..wWWwwwwwwwwwwwwwwwwwc.",
    "..wWwwwwwwwwwwwwwwwwwwc.",
    ".wWWwwwwwwwwwwwwwwwwwwwc",
    ".wWwwwwwwwwwwwwwwwwwwwwc",
    ".wwwwwwwwwwwwwwwwwwwwwvc",
    ".wwwwwwwwwwwwwwwwwwwwvvc",
    ".wwwwwwwwwwwwwwwwwwwwvv.",
    ".wwwwwwwwwwwwwwwwwwwvvv.",
    "..wwwwwwwwwwwwwwwwwvvv..",
    "..wwwwwwwwwwwwwwwwvvvv..",
]
BODY_KEY = {"w": "wine-1", "W": "wine-2", "v": "wine-0", "c": "cyan-1"}
HOOD = [
    "...HHHHHHH...",
    ".HHhhhhhhhHH.",
    "HHhhvvvvvhhHH",
    ".Hhvvvvvvvhh.",
    "..hhhhhhhhh..",
]
HOOD_KEY = {"H": "wine-3", "h": "wine-2", "v": "wine-0"}


def _chair(c):
    c.rect(3, 41, 24, 42, "night-3")                 # seat edge
    c.hline(3, 24, 41, "night-4")
    c.rect(13, 43, 14, 45, "night-2")                # post
    c.hline(6, 21, 46, "night-3")                    # star base
    for wx in (6, 13, 21):
        c.set(wx, 47, "night-4")
    back = [
        "..bbbbbbbbbbbbbb..",
        ".bBBBBBBBBBBBBBBb.",
        "bBBbbbbbbbbbbbbbbd",
        "bBbbbbbbbbbbbbbbbd",
        "bBbbbbbbbbbbbbbbbd",
        "bBbbbbbbbbbbbbbbbd",
        "bBbbbbbbbbbbbbbbbd",
        "bbbbbbbbbbbbbbbbdd",
        ".bdddddddddddddd.d",
        "..dddddddddddddd..",
    ]
    c.stamp(5, 30, back, {"b": "night-3", "B": "night-5", "d": "night-2"})
    c.rect(13, 40, 14, 40, "night-2")


def _right_arm(c, hand, bob):
    """Forearm from the elbow (hidden at the body's right edge) to the hand."""
    hx, hy = hand
    ex, ey = 23, 28 + bob
    for d, col in ((0, "wine-2"), (1, "wine-1"), (2, "wine-0")):
        c.line(ex, ey + d, hx - 1, hy + d, col)
    c.set(hx - 1, hy, "cyan-1")                      # cuff lit by the screen
    c.rect(hx, hy, hx + 2, hy + 1, "skin-2")         # hand, 3x2
    c.set(hx + 2, hy + 1, "skin-1")
    c.set(hx + 1, hy, "cyan-3")                      # screen light on knuckles
    c.set(hx + 2, hy, "cyan-3")
    if hy <= 23:                                     # lifted: fingers curl down
        c.set(hx + 2, hy + 2, "skin-1")
        c.set(hx + 1, hy + 2, "skin-0")


def _left_elbow(c, lift, bob):
    """The far-left elbow pokes out past the torso; it rises when the left
    hand comes off the keys."""
    y = 25 + lift + bob
    c.stamp(1, y, [
        "..aa.",
        ".abbv",
        "abbbv",
        "abbbv",
        "abbv.",
        ".bv..",
    ], {"a": "wine-2", "b": "wine-1", "v": "wine-0"})


def _slack_arms(c, bob):
    """Hands clasped behind the head, elbows flared out both sides."""
    ey = 11 + bob
    sy = 21 + bob
    # upper arms (3px thick, offset sideways because they are steep)
    for d, col in ((0, "wine-2"), (1, "wine-1"), (2, "wine-1")):
        c.line(5 + d, sy, 1 + d, ey + 1, col)
    for d, col in ((0, "wine-0"), (1, "wine-1"), (2, "wine-1")):
        c.line(23 - d, sy, 28 - d, ey + 1, col)
    c.vline(23, sy - 1, sy + 1, "cyan-1")              # screen rim on the right
    # forearms run in toward the back of the head
    for d, col in ((0, "wine-2"), (1, "wine-1"), (2, "wine-0")):
        c.line(2, ey + d, 10, ey + 1 + d, col)
        c.line(27, ey + d, 19, ey + 1 + d, col if d else "wine-1")
    c.set(1, ey + 1, "wine-2")                         # elbow points
    c.set(28, ey + 1, "wine-0")


def _hands_on_head(c, hx, hy):
    c.stamp(hx, hy, [".sssss.", "sSsSsSs", ".SSSSS."],
            {"s": "skin-2", "S": "skin-1"})


def draw_founder(i):
    p = POSE[i]
    bob = p["bob"]
    c = Canvas(32, 48)
    slack = p.get("slack", False)

    if slack:
        _slack_arms(c, bob)
    # torso: drawn twice on an in-breath so the shoulders rise 1px while the
    # hips stay planted
    c.stamp(3, 19, BODY, BODY_KEY)
    if bob:
        c.stamp(3, 19 + bob, BODY[:5], BODY_KEY)
    c.vline(14, 22 + bob, 30, "wine-0")              # spine crease
    c.stamp(8, 16 + bob, HOOD, HOOD_KEY)

    if not slack:
        _left_elbow(c, p["l"], bob)
        _right_arm(c, p["r"], bob)
    _chair(c)

    hy = 5 + bob + p["head"]
    hx = 9 - (1 if p.get("tilt") else 0)
    c.stamp(hx, hy, HEAD, HAIR)
    if slack:
        _hands_on_head(c, hx + 3, hy + 7)
    elif i in (3, 5):
        c.set(hx + 13, hy + 8, "cyan-3")              # screen flicker on cheek
    c.outline()
    return c


def render():
    desk = draw_desk()
    sheet = hstrip([draw_founder(f) for f in FRAMES])
    return {
        "frontend/src/assets/founder/desk.png": desk,
        "frontend/src/assets/founder/sheet.png": sheet,
    }


def composites():
    """Preview-only: the founder placed in front of the desk, each frame."""
    out = []
    for f in FRAMES:
        d = draw_desk()
        d.paste(draw_founder(f), *FOUNDER_OFFSET)
        out.append(d)
    return {"founder_at_desk": hstrip(out)}


def gifs():
    """Preview-only animation: idle, typing burst, slack."""
    seq = [(0, 500), (1, 500), (0, 500), (1, 500)] + [(f, 110) for f in (2, 3, 4, 5)] * 4 + [(6, 400), (7, 400)] * 3
    frames = {}
    for f in range(8):
        d = draw_desk()
        d.paste(draw_founder(f), *FOUNDER_OFFSET)
        frames[f] = d
    return {"founder": [(frames[f], ms) for f, ms in seq],
            "desk-life": desk_life_gif()}


# Where the desk's companions go, in desk.png pixels (top-left of a frame).
STEAM_OFFSET = (55, 24)   # fx/steam.png frame; puffs leave the mug at x 57-58
ZZZ_OFFSET = (42, -6)     # fx/zzz.png frame, above the sleeping cat's head


def desk_life_gif():
    """Preview of everything alive at the desk: founder, cat, steam, zzz.
    Canvas is 80x72 with the desk at y=8 so the zzz has room above."""
    import cat as cat_mod
    import fx
    cats = cat_mod.frames()
    founder_seq = ([0, 1] * 2 + [2, 3, 4, 5] * 6 + [6, 7] * 2)
    cat_seq = [0] * 6 + [1] * 6 + [2, 3, 2] + [0] * 6 + [1] * 6 + [4] + [0] * 4
    out = []
    n = 48
    for t in range(n):
        c = Canvas(80, 72)
        c.paste(draw_desk(), 0, 8)
        cf = cat_seq[t % len(cat_seq)]
        c.paste(cats[cf], CAT_OFFSET_X, 8 + CAT_OFFSET_Y)
        c.paste(fx.steam(t % 6), STEAM_OFFSET[0], 8 + STEAM_OFFSET[1])
        c.paste(fx.zzz((t // 3) % 4), ZZZ_OFFSET[0], 8 + ZZZ_OFFSET[1])
        c.paste(draw_founder(founder_seq[t % len(founder_seq)]),
                FOUNDER_OFFSET[0], 8 + FOUNDER_OFFSET[1])
        out.append((c, 130))
    return out


CAT_OFFSET_X, CAT_OFFSET_Y = 33, 0   # mirrors cat.CAT_OFFSET
