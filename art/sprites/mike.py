"""Mike: a completely ordinary guy at a completely ordinary desk (48x40) and
a seated sheet (8 x 32x48). The most expensive hire in the game. The joke is
that nothing about him is remarkable, except the brass MIKE nameplate and a
faint halo nobody mentions (the portrait has it too).

Frames: idle x2 (leaning back, hands behind the head, eyes shut, content),
work x4 (one unhurried keystroke per loop, head perfectly still), slack x2
(payroll bounced: sips from his mug, perfectly calm).

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
from pix import Canvas
from people import person
from tiers_b_kit import run_standalone, same_rows, tier_api

SLUG = "mike"
SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("night-5", "dusk-3", "night-4"),     # plain navy tee
    "forearm": "skin-2",                              # short sleeves
    "pants": ("beige-1", "beige-2", "beige-0"),     # khakis
    "shoes": ("amber-0", "amber-1"),
    "hair": {"W": "beige-3", "m": "skin-0"},
}

# bald, side view, facing right; same face rows as the intern / junior dev,
# relaxed half-lidded eye (lid row above a 1px eye), a small content smile
HEAD = [
    "....ssssss.....",
    "..sWWsssssss...",
    ".sWssssssssss..",
    ".ssssssssssss..",
    "Sssssssssssss..",
    "SSsssssssssss..",
    "SSSsSsssSsssc..",
    "SSSkSsssessss..",
    "SSSSSssssssss..",
    ".SSSssssssms...",
    "..SSSssssm.....",
    "...SSSSss......",
    ".....SSS.......",
]
HEAD_CONTENT = [r for r in HEAD]                    # eyes closed, smiling
HEAD_CONTENT[7] = "SSSkSsssSsssss."
HEAD_CONTENT[9] = ".SSSsssssmms..."
HEAD_CONTENT[10] = "..SSSsssm......"
HEAD_SIP = [r for r in HEAD_CONTENT]
HEAD_SIP[9] = ".SSSssssssss..."
HEAD_SIP[10] = "..SSSsssss....."

MIKE = [  # 4px-tall engraved letters, 15 wide
    "x...x.x.x.x.xxx",
    "xx.xx.x.xx..xx.",
    "x.x.x.x.x.x.x..",
    "x...x.x.x.x.xxx",
]


def draw_station():
    c = Canvas(48, 40)
    # plain laminate desk with a drawer pedestal
    c.rect(20, 18, 47, 19, "beige-2")
    c.hline(20, 47, 18, "beige-3")
    c.hline(20, 47, 20, "beige-0")
    c.vline(22, 21, 39, "night-5")                    # left leg
    c.vline(23, 21, 39, "night-4")
    c.rect(36, 21, 46, 39, "beige-1")                 # drawer pedestal
    c.vline(36, 21, 39, "beige-2")
    c.vline(46, 21, 39, "beige-0")
    for y in (27, 33):
        c.hline(37, 45, y, "beige-0")
    for y in (24, 30, 36):
        c.hline(40, 42, y, "night-4")                 # handles
    # monitor: one teal checkmark on a dark screen. all green.
    c.rect(31, 1, 43, 11, "night-3")
    c.vline(31, 1, 11, "night-4")
    c.rect(32, 2, 42, 10, "cyan-0")
    c.set(32, 2, "cyan-1")
    c.stamp(34, 3, [
        "......t",
        ".....tt",
        "t...tt.",
        "tt.tt..",
        ".ttt...",
        "..t....",
    ], {"t": "teal"})
    c.rect(36, 12, 38, 13, "night-2")                 # stand (mostly hidden)
    # brass nameplate on the desk: MIKE
    c.rect(31, 12, 47, 17, "amber-2")
    c.hline(31, 47, 12, "amber-3")
    c.vline(47, 13, 17, "amber-1")
    c.hline(32, 47, 17, "amber-1")
    c.stamp(32, 13, MIKE, {"x": "amber-0"})
    c.outline()
    return c


def draw_chair(c):
    """Plain office chair, part of the sheet (identical in every frame)."""
    c.rect(2, 21, 5, 33, "night-3")
    c.vline(2, 21, 33, "night-4")
    c.set(3, 21, "night-4")
    c.rect(4, 34, 6, 35, "night-2")
    c.rect(5, 35, 17, 36, "night-3")
    c.hline(5, 17, 35, "night-4")
    c.rect(10, 37, 11, 43, "night-2")
    c.hline(5, 16, 44, "night-3")
    for wx in (5, 10, 16):
        c.set(wx, 45, "night-4")


def mug(c, x, y):
    """Ivory mug, 4 wide + handle on the left, a wine stripe (the MIKE
    lettering is on the far side; the desk plate does the talking)."""
    c.rect(x, y, x + 3, y + 4, "ivory")
    c.vline(x + 3, y, y + 4, "beige-2")
    c.hline(x, x + 3, y + 2, "wine-3")
    c.set(x + 3, y + 2, "wine-2")
    c.hline(x, x + 3, y, "beige-2")                 # rim / coffee
    c.set(x + 1, y, "amber-0"); c.set(x + 2, y, "amber-0")
    c.vline(x - 1, y + 1, y + 3, "beige-2")         # handle


S, FS = (12, 23), (15, 22)
# The room only plays the work loop (2-5, 120 ms each) and slack (6-7) for
# tiers; idle (0-1) is the satisfied lean-back, for other screens.
FRAMES = ("lean-back", "lean-back-2", "poise", "keystroke", "rest", "rest-2",
          "sip", "sip-2")
KEY_Y = 25            # desk keyboard row in sheet pixels (desk top = 26)


def draw_mike(i):
    name = FRAMES[i]
    head, hxy, bob, far = HEAD, (6, 9), 0, ()
    behind = False
    if name in ("poise", "rest", "rest-2"):   # one finger over the one key
        arms = [(S, (14, 28), (22, 22))]
        far = [(FS, (16, 29), (20, 23))]
    elif name == "keystroke":   # ...and down. that's the day's work.
        arms = [(S, (14, 28), (22, 23))]
        far = [(FS, (16, 29), (20, 23))]
    elif name.startswith("lean"):  # satisfied: leans back, hands behind head
        head, behind = HEAD_CONTENT, True
        hxy = (5, 9) if name == "lean-back" else (5, 10)
        arms = [(S, (2, 11) if name == "lean-back" else (2, 12),
                 (8, 12) if name == "lean-back" else (8, 13))]
    else:                       # slack: payroll bounced. sips his coffee.
        if name == "sip":
            head = HEAD_CONTENT
            arms = [(S, (14, 29), (17, 21))]
        else:
            head = HEAD_SIP
            arms = [(S, (14, 29), (18, 22))]
        far = [(FS, (16, 29), (20, 27))]

    def props(c):
        # keyboard on the desk (sheet-side so the key can light up)
        c.hline(20, 25, 25, "night-5")
        c.hline(21, 24, 24, "night-4")
        if name == "keystroke":
            c.set(23, 24, "cyan-3")
            c.set(24, 24, "cyan-2")
        if name.startswith("sip"):
            mx, my = (17, 15) if name == "sip" else (18, 16)
            mug(c, mx, my)
        else:
            mug(c, 27, 21)
        if behind:   # elbow sleeve on the raised upper arm, like the junior
            ex, ey = (2, 11) if name == "lean-back" else (2, 12)
            c.rect(ex, ey, ex + 2, ey + 1, STYLE["shirt"][0])
            c.set(ex, ey, STYLE["shirt"][1])

    c = person(STYLE, head, hxy, arms, props, draw_chair, bob=bob,
               far_arms=far)
    # the halo. not outlined, not discussed.
    x, y = hxy
    c.hline(x + 4, x + 9, y - 3, "amber-2")
    c.set(x + 3, y - 3, "amber-1"); c.set(x + 10, y - 3, "amber-1")
    c.hline(x + 6, x + 7, y - 3, "amber-3")
    return c


SEQ = ([(0, 500), (1, 500)] * 2 + [(f, 120) for f in (2, 3, 4, 5)] * 4
       + [(6, 400), (7, 400)] * 3)
render, composites, gifs, frames = tier_api(SLUG, draw_station, draw_mike, SEQ)
same_rows(frames(), 34, 47, 0, 20)   # chair, hips, legs, shoes never move

if __name__ == "__main__":
    run_standalone(render, composites, gifs)
