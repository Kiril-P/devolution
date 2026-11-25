"""Junior Developer: small cheap desk with a flat monitor and an energy drink
(48x40) and a seated sheet (8 x 32x48: idle x2, typing x4, slack x2 =
headphones on, leaning back, hands behind the head, nodding to music).

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
from pix import Canvas, hstrip
from people import person

SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("dusk-2", "dusk-3", "dusk-1"),
    "sleeve": "dusk-2",
    "pants": ("cat-2", "dusk-1", "cat-1"),
    "shoes": ("beige-2", "ivory"),
    "hair": {"h": "cat-1", "H": "dusk-1", "d": "cat-1"},
}

HEAD = [
    "..h.hh.h.h.....",
    ".hhhhhhhhhh....",
    "hhHHhhhhhhhh...",
    "hHHhhhhhhhhhh..",
    "hhhhhhhhhhhhhh.",
    "hhhhhhhsshhsh..",
    "hhhhSsssesssc..",
    "hhhkSsssessss..",
    "hhhSSssssssss..",
    ".hhSssssssms...",
    "..hSSsssss.....",
    "...SSSSss......",
    ".....SSS.......",
]
HEAD_CLOSED = [r for r in HEAD]
HEAD_CLOSED[6] = "hhhhSsssssssc.."
HEAD_CLOSED[7] = "hhhkSssseessss."
NOTE = [".Cc", ".C.", ".C.", "CC.", "CC."]


def draw_chair(c):
    """Cheap office chair, part of the sheet (identical in every frame)."""
    c.rect(2, 21, 5, 33, "night-3")                   # backrest
    c.vline(2, 21, 33, "night-4")
    c.set(3, 21, "night-4")
    c.rect(4, 34, 6, 35, "night-2")                   # backrest bracket
    c.rect(5, 35, 17, 36, "night-3")                  # seat
    c.hline(5, 17, 35, "night-4")
    c.rect(10, 37, 11, 43, "night-2")                 # gas lift
    c.hline(5, 16, 44, "night-3")                     # base
    for wx in (5, 10, 16):
        c.set(wx, 45, "night-4")


def draw_station():
    c = Canvas(48, 40)
    # desk: white laminate top, thin metal legs
    c.rect(22, 18, 47, 19, "beige-2")
    c.hline(22, 47, 18, "beige-3")
    c.hline(22, 47, 20, "beige-0")
    for lx in (24, 45):
        c.vline(lx, 21, 39, "night-5")
        c.vline(lx + 1, 21, 39, "night-4")
    c.hline(26, 44, 33, "night-4")                    # cross bar
    # keyboard
    c.hline(22, 29, 17, "night-5")
    c.hline(23, 28, 16, "night-4")
    # flat monitor, turned slightly toward the dev
    c.rect(28, 3, 38, 13, "night-3")                  # bezel
    c.vline(28, 3, 13, "night-4")
    c.rect(29, 4, 37, 12, "cyan-0")
    for dx, dy, n, col in ((1, 1, 4, "cyan-2"), (2, 3, 5, "teal"),
                           (2, 5, 3, "cyan-2"), (6, 5, 2, "amber-3"),
                           (1, 7, 5, "cyan-2"), (3, 9, 2, "cyan-3")):
        c.hline(29 + dx, 29 + dx + n - 1, 4 + dy - 1, col)
    c.set(29, 4, "cyan-1")
    c.rect(33, 14, 34, 16, "night-2")                 # stand
    c.hline(31, 36, 17, "night-3")
    # energy drink can
    c.rect(40, 11, 42, 17, "red")
    c.vline(40, 11, 17, "wine-3")
    c.vline(42, 12, 17, "wine-2")
    c.hline(40, 42, 10, "beige-1")
    c.set(41, 13, "amber-4"); c.set(41, 14, "amber-3"); c.set(42, 15, "amber-4")
    # sticky note on the bezel
    c.rect(36, 1, 38, 3, "amber-4")
    c.set(38, 3, "amber-3")
    c.outline()
    return c


S, FS = (12, 23), (15, 22)
LIFT, STRIKE = 20, 22
FRAMES = ("idle", "idle-breath", "type-1", "type-2", "type-3", "type-4",
          "slack", "slack-nod")


def draw_junior(i):
    name = FRAMES[i]
    head, hxy, bob, far = HEAD, (6, 9), 0, ()
    if name.startswith("idle"):
        bob = -1 if name == "idle-breath" else 0
        arms = [(S, (13, 29), (21, 26))]
        hxy = (6, 9 + bob)
    elif name.startswith("type"):
        k = int(name[-1])
        near_x, far_x = (21, 25) if k <= 2 else (23, 26)
        near_up = k in (1, 3)
        arms = [(S, (14, 28), (near_x, LIFT if near_up else STRIKE))]
        far = [(FS, (17, 28), (far_x, STRIKE if near_up else LIFT))]
        hxy = (6, 9 if near_up else 10)
    else:  # slack: leaning back, hands behind the head, headphones, music
        head = HEAD_CLOSED
        if name == "slack":
            hxy, arms = (5, 9), [(S, (2, 11), (8, 12))]
        else:
            hxy, arms = (6, 10), [(S, (2, 12), (9, 13))]

    def phones(c):
        if not name.startswith("slack"):
            return
        x, y = hxy
        c.hline(x + 3, x + 8, y - 1, "night-5")       # band
        c.set(x + 2, y, "night-5"); c.set(x + 9, y, "night-5")
        c.vline(x + 2, y + 1, y + 4, "night-5")
        # elbow sleeve: thicken the raised upper arm where it shows
        ex, ey = (2, 11) if name == "slack" else (2, 12)
        c.rect(ex, ey, ex + 2, ey + 2, STYLE["shirt"][0])
        c.set(ex, ey, STYLE["shirt"][1])
        c.set(ex + 1, ey, STYLE["shirt"][1])
        c.rect(x + 2, y + 5, x + 5, y + 9, "wine-3")  # ear cup, over the ear
        c.vline(x + 2, y + 5, y + 9, "wine-2")
        c.hline(x + 3, x + 5, y + 9, "wine-2")
        c.set(x + 5, y + 5, "red")
        nx, ny = (22, 4) if name == "slack" else (25, 2)
        c.stamp(nx, ny, NOTE, {"C": "cyan-3", "c": "cyan-2"})
    return person(STYLE, head, hxy, arms, phones, draw_chair, bob=bob,
                  far_arms=far)


def render():
    return {
        "frontend/src/assets/tiers/junior-dev/station.png": draw_station(),
        "frontend/src/assets/tiers/junior-dev/sheet.png":
            hstrip([draw_junior(i) for i in range(8)]),
    }


def composites():
    out = []
    for i in range(8):
        c = Canvas(48, 48)
        c.paste(draw_station(), 0, 8)
        c.paste(draw_junior(i), 0, 0)
        out.append(c)
    return {"junior_at_station": hstrip(out)}


def gifs():
    seq = [(0, 500), (1, 500), (0, 500), (1, 500)] + [(f, 110) for f in (2, 3, 4, 5)] * 4 + [(6, 400), (7, 400)] * 3
    frames = {}
    for i in range(8):
        c = Canvas(48, 48)
        c.paste(draw_station(), 0, 8)
        c.paste(draw_junior(i), 0, 0)
        frames[i] = c
    return {"junior-dev": [(frames[f], ms) for f, ms in seq]}
