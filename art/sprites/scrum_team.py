"""Agile Scrum Team: a kanban board on an easel stand, sticky notes in TODO and
DOING, one lonely note in DONE and a "burndown" chart whose line goes up
(48x40), and a standing sheet (8 x 32x48) of the scrum master: idle x2, work
x4 = moving the same sticky note from TODO to DOING and back again, forever,
slack x2 = mid-standup with a coffee (talking, then a sip).

Lanyard badge, blue shirt, short black hair, as the right-hand team member in
portraits/scrum-team.png.

The scrum master stands, so this sheet has its own standing body (legs and
hips identical in every frame) instead of people.body().

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from pix import Canvas, hstrip  # noqa: E402
from people import SKIN  # noqa: E402

TIER = "scrum-team"
SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("night-4", "night-5", "night-3"),
    "pants": ("cat-2", "dusk-1", "cat-1"),
    "shoes": ("amber-0", "amber-1"),
    "hair": {"h": "cat-1", "H": "dusk-1",
             "s": "skin-1", "S": "skin-0", "k": "amber-0", "m": "amber-0",
             "c": "skin-2"},                           # board light on the nose
}

HEAD = [
    "...hhhhh.......",
    "..hHHhhhhh.....",
    ".hHhhhhhhhh....",
    ".hhhhhhhhhhh...",
    ".hhhhhhhhhss...",
    "hhhhhsssssss...",
    "hhhhSsssesssc..",
    "hhhkSsssessss..",
    "hhhSSssssssss..",
    ".hhSssssssms...",
    "..hSSsssss.....",
    "...SSSSss......",
    ".....SSS.......",
]
HEAD_TALK = [r for r in HEAD]
HEAD_TALK[9] = ".hhSsssssseS..."
HEAD_TALK[10] = "..hSSsssssS...."
HEAD_SIP = [r for r in HEAD]
HEAD_SIP[6] = "hhhhSsssssssc.."                       # eyes shut, savouring
HEAD_SIP[7] = "hhhkSssseesss.."

NOTE_COLORS = {"a": "amber-4", "A": "amber-3"}
NOTE = ["aaa", "aaa", "AAA"]
SLOT1, SLOT2 = (20, 19), (27, 19)                     # note slots, frame px


def draw_station():
    c = Canvas(48, 40)
    # easel legs
    for lx in (20, 43):
        c.vline(lx, 26, 38, "night-4")
        c.vline(lx + 1, 26, 38, "night-3")
        c.hline(lx - 2, lx + 3, 39, "night-3")
    c.hline(21, 43, 33, "night-3")                    # cross bar
    # board
    c.rect(17, 2, 46, 25, "night-4")
    c.hline(17, 46, 2, "night-5")
    c.rect(18, 3, 45, 24, "dusk-3")
    c.hline(18, 45, 3, "beige-1")
    c.vline(18, 4, 24, "dusk-2")
    c.vline(25, 4, 24, "dusk-2")                      # column rules
    c.vline(32, 4, 24, "dusk-2")
    for x0, x1 in ((19, 23), (27, 30), (34, 38)):     # column headers
        c.hline(x0, x1, 4, "beige-2")
    c.hline(19, 45, 5, "dusk-2")
    def note(x, y, col, lo):
        c.rect(x, y, x + 2, y + 1, col)
        c.hline(x, x + 2, y + 2, lo)
    note(19, 7, "teal", "cyan-1")                     # TODO
    note(22, 7, "wine-3", "wine-2")
    note(22, 15, "cyan-3", "cyan-2")
    note(26, 7, "amber-4", "amber-3")                 # DOING
    note(29, 7, "wine-3", "wine-2")
    note(29, 15, "teal", "cyan-1")
    note(34, 7, "cyan-3", "cyan-2")                   # DONE: just the one
    # the "burndown" chart: the line goes up
    c.rect(35, 13, 44, 22, "ivory")
    c.vline(36, 14, 21, "night-3")
    c.hline(36, 43, 21, "night-3")
    for x, y in ((38, 15), (40, 17), (42, 19)):       # ideal line, dotted
        c.set(x, y, "beige-1")
    c.line(37, 20, 40, 18, "red")
    c.line(40, 18, 43, 14, "red")
    c.set(43, 15, "wine-3"); c.set(42, 14, "red")     # arrow head
    # marker tray
    c.hline(19, 44, 25, "night-5")
    c.hline(38, 40, 24, "wine-3"); c.hline(41, 43, 24, "cyan-2")
    c.outline()
    return c


TORSO = [
    "....TTTTT..",
    "...TtTTTTT.",
    "..TttTTTTTT",
    "..TtTTTTTTT",
    "..TtTTTTTTT",
    "..TtTTTTTTT",
    "..TTTTTTTTT",
    "..TTTTTTTTL",
    "..TTTTTTTTL",
    "..TTTTTTTTL",
    "..TTTTTTTLL",
    "..LTTTTTTLL",
]


def standing_body(c, bob=0):
    shirt, shirt_hi, shirt_lo = STYLE["shirt"]
    pants, pants_hi, pants_lo = STYLE["pants"]
    shoe, shoe_hi = STYLE["shoes"]
    # far leg (behind), near leg; hips and legs never move
    c.rect(8, 33, 11, 44, pants_lo)
    c.rect(11, 33, 15, 44, pants)
    c.vline(11, 34, 44, pants_hi)
    c.vline(15, 33, 44, pants_lo)
    c.rect(8, 45, 12, 47, "amber-0")                  # far shoe
    c.hline(8, 12, 47, "cat-1")
    c.rect(11, 45, 17, 47, shoe)
    c.hline(11, 16, 45, shoe_hi)
    c.hline(11, 17, 47, "cat-1")
    key = {"T": shirt, "t": shirt_hi, "L": shirt_lo}
    c.stamp(6, 21, TORSO, key)
    if bob:
        c.stamp(6, 21 + bob, TORSO[:4], key)
    c.hline(8, 16, 32, "cat-1")                       # belt
    c.set(15, 32, "beige-1")                          # buckle


def arm(c, shoulder, elbow, hand, far=False):
    """people.arm, with long sleeves and the darker skin of this character."""
    shirt, _, shirt_lo = STYLE["shirt"]
    sleeve = shirt_lo if far else shirt
    (sx, sy), (ex, ey), (hx, hy) = shoulder, elbow, hand
    for dx, dy, col in ((0, 0, sleeve), (1, 0, sleeve), (0, 1, shirt_lo)):
        c.line(sx + dx, sy + dy, ex + dx, ey + dy, col)
    c.line(ex, ey, hx, hy, sleeve)
    c.line(ex, ey + 1, hx, hy + 1, shirt_lo)
    skin, lo = ("skin-0", "amber-0") if far else ("skin-1", "skin-0")
    c.rect(hx, hy, hx + 1, hy + 1, skin)
    c.set(hx + 1, hy + 1, lo)


def lanyard(c, bob):
    c.line(13, 22 + bob, 15, 26 + bob, "cyan-2")
    c.rect(15, 26 + bob, 16, 28 + bob, "ivory")
    c.set(16, 28 + bob, "beige-2")
    c.set(15, 27 + bob, "wine-3")


S, FS = (12, 23), (15, 22)
FRAMES = ("idle", "idle-breath", "move-1", "move-2", "move-3", "move-4",
          "standup", "standup-sip")


def draw_scrum(i):
    name = FRAMES[i]
    head, hxy, bob = HEAD, (6, 9), 0
    held = rest = mug = None
    far = [(FS, (14, 29), (14, 33))]                  # far arm hangs
    if name.startswith("idle"):
        bob = -1 if name == "idle-breath" else 0
        hxy = (6, 9 + bob)
        arms = [(S, (14, 28), (17, 31))]
        rest = SLOT1
    elif name.startswith("move"):
        k = int(name[-1])
        hand = {1: (21, 21), 2: (24, 19), 3: (28, 21), 4: (24, 20)}[k]
        arms = [(S, (17, 25), hand)]
        held = (hand[0] - 1, hand[1] - 2)
        hxy = (6, 9) if k in (1, 3) else (7, 9)       # leans in to reach
    elif name == "standup":
        head = HEAD_TALK
        arms = [(S, (14, 29), (17, 26))]
        mug = (18, 24)
    else:
        head, hxy = HEAD_SIP, (5, 8)                  # head back for the sip
        arms = [(S, (15, 28), (17, 21))]
        mug = (17, 18)

    c = Canvas(32, 48)
    for (sx, sy), e, h in far:
        arm(c, (sx, sy + bob), e, h, far=True)
    standing_body(c, bob)
    lanyard(c, bob)
    x, y = hxy
    c.stamp(x, y, head, {**SKIN, **STYLE["hair"]})
    for (sx, sy), e, h in arms:
        arm(c, (sx, sy + bob), e, h)
    if held:
        c.stamp(held[0], held[1], NOTE, NOTE_COLORS)
        hx, hy = arms[0][2]
        c.rect(hx, hy, hx + 1, hy + 1, "skin-1")      # thumb over the note
    if mug:
        mx, my = mug
        c.rect(mx, my, mx + 2, my + 3, "ivory")
        c.vline(mx + 2, my, my + 3, "beige-2")
        c.hline(mx, mx + 2, my + 1, "wine-3")
        c.set(mx + 3, my + 1, "beige-2")              # handle
        c.set(mx + 3, my + 2, "beige-2")
        hx, hy = arms[0][2]
        c.set(hx, hy, "skin-1")
    if name == "standup":                             # speech bubble: "..."
        c.rect(20, 2, 28, 6, "beige-3")
        c.hline(21, 27, 1, "beige-3")
        c.hline(21, 27, 7, "beige-3")
        c.set(20, 8, "beige-3"); c.set(19, 9, "beige-3")
        for dx in (22, 24, 26):
            c.set(dx, 4, "night-3")
    c.outline()
    if rest:                                          # sits flat on the board
        c.stamp(rest[0], rest[1], NOTE, NOTE_COLORS)
    if name == "standup":                             # coffee steam
        c.set(19, 22, "beige-1"); c.set(20, 21, "dusk-3")
    return c


frame = draw_scrum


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
