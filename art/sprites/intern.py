"""Unpaid Intern: folding chair + laptop on a cardboard box (48x40) and a
seated sheet (8 x 32x48: idle x2, typing x4, slack on phone x2).

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
from pix import Canvas, hstrip
from people import person

SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("beige-2", "beige-3", "beige-1"),
    "pants": ("night-4", "night-5", "night-3"),
    "shoes": ("wine-1", "wine-2"),
    "forearm": "skin-2",
    "hair": {"h": "amber-0", "H": "amber-1", "a": "amber-2", "A": "amber-3",
             "b": "amber-1"},
}

HEAD = [
    "...aaaaaa......",
    "..aAAaaaaa.....",
    ".aAAaaaaaaa....",
    ".aaaaaaaaaabbbb",
    ".hhhhhssssss...",
    "hhhhhsssssss...",
    "hhhhSsssesssc..",
    "hhhkSsssessss..",
    "hhhSSssssssss..",
    ".hhSssssssms...",
    "..hSSsssss.....",
    "...SSSSss......",
    ".....SSS.......",
]
# looking down at the phone: eyes lower, half shut
HEAD_PHONE = [r for r in HEAD]
HEAD_PHONE[6] = "hhhhSsssssss..."
HEAD_PHONE[7] = "hhhkSssseesss.."
# phone scroll, mid-blink: lids shut
HEAD_PHONE_BLINK = [r for r in HEAD_PHONE]
HEAD_PHONE_BLINK[7] = "hhhkSsssSSsss.."


def draw_station():
    c = Canvas(48, 40)
    # folding chair (grey metal), mostly hidden by the intern
    c.rect(4, 15, 7, 21, "dusk-3")                    # backrest pad
    c.vline(4, 15, 21, "beige-1")
    c.vline(6, 21, 27, "dusk-2")                      # backrest post
    c.rect(5, 27, 18, 28, "dusk-3")                   # seat
    c.hline(5, 18, 27, "beige-1")
    c.line(7, 29, 16, 39, "dusk-2")                   # X legs
    c.line(16, 29, 7, 39, "dusk-3")
    # cardboard box
    c.rect(24, 25, 45, 39, "amber-2")
    c.rect(24, 24, 45, 24, "amber-3")                 # top edge
    c.vline(24, 25, 39, "amber-3")
    c.vline(45, 25, 39, "amber-1")
    c.rect(34, 24, 35, 30, "beige-2")                 # tape
    c.hline(25, 44, 39, "amber-1")
    c.stamp(28, 31, [".o.", "ooo", ".o.", ".o."], {"o": "amber-1"})  # this way up
    c.stamp(38, 33, ["xx.x", "x.xx"], {"x": "amber-1"})           # scribble
    c.set(46, 24, "amber-2"); c.set(47, 23, "amber-3")             # flap
    c.set(23, 24, "amber-2")
    # laptop: base + lid seen edge-on, screen facing the intern (left)
    c.rect(25, 22, 36, 23, "night-5")
    c.hline(25, 36, 22, "beige-1")
    c.hline(27, 33, 22, "cyan-1")                     # screen light on keys
    c.line(37, 22, 39, 12, "night-4")
    c.line(38, 22, 40, 12, "night-5")
    c.line(36, 21, 38, 12, "cyan-2")                  # lit screen face
    c.set(38, 12, "cyan-3"); c.set(37, 16, "cyan-3")
    c.set(40, 16, "wine-3")                           # sticker on the lid
    # instant noodle cup
    c.rect(41, 19, 44, 23, "ivory")
    c.hline(41, 44, 21, "wine-3")
    c.vline(44, 19, 23, "beige-2")
    c.hline(41, 44, 18, "beige-2")
    c.set(42, 17, "amber-3"); c.set(43, 16, "amber-3")  # fork
    c.outline()
    return c


S, FS = (12, 23), (15, 22)        # near / far shoulder
LIFT, STRIKE = 26, 28               # hand rows: in the air / on the keys
FRAMES = ("idle", "idle-breath", "type-1", "type-2", "type-3", "type-4",
          "slack", "slack-scroll")


def draw_intern(i):
    name = FRAMES[i]
    bob, nod, head = 0, 0, HEAD
    far = ()
    if name.startswith("idle"):
        bob = -1 if name == "idle-breath" else 0
        arms = [(S, (12, 29), (17, 30))]
    elif name.startswith("type"):
        k = int(name[-1])
        near_x, far_x = (23, 27) if k <= 2 else (25, 28)
        near_up = k in (1, 3)
        arms = [(S, (15, 29), (near_x, LIFT if near_up else STRIKE))]
        far = [(FS, (18, 29), (far_x, STRIKE if near_up else LIFT))]
        nod = 0 if near_up else 1
    else:  # slack: phone held up near the face, thumb scrolling
        arms = [(S, (16, 29), (19, 24))]
        head = HEAD_PHONE if name == "slack" else HEAD_PHONE_BLINK
        nod = 0 if name == "slack" else 1

    def phone(c):
        if not name.startswith("slack"):
            return
        c.rect(20, 19, 21, 24, "night-0")
        if name == "slack":
            c.vline(20, 20, 23, "cyan-3")
            c.set(20, 21, "cyan-1")
            c.set(19, 23, "skin-2")                   # thumb low
        else:
            c.vline(20, 20, 23, "cyan-2")
            c.set(20, 22, "cyan-3")
            c.set(19, 21, "skin-2")                   # thumb flicks up
    return person(STYLE, head, (6, 9 + bob + nod), arms, phone, bob=bob,
                  far_arms=far)


def render():
    return {
        "frontend/src/assets/tiers/intern/station.png": draw_station(),
        "frontend/src/assets/tiers/intern/sheet.png":
            hstrip([draw_intern(i) for i in range(8)]),
    }


def composites():
    out = []
    for i in range(8):
        c = Canvas(48, 48)
        c.paste(draw_station(), 0, 8)
        c.paste(draw_intern(i), 0, 0)
        out.append(c)
    return {"intern_at_station": hstrip(out)}


def gifs():
    seq = [(0, 500), (1, 500), (0, 500), (1, 500)] + [(f, 110) for f in (2, 3, 4, 5)] * 4 + [(6, 400), (7, 400)] * 3
    frames = {}
    for i in range(8):
        c = Canvas(48, 48)
        c.paste(draw_station(), 0, 8)
        c.paste(draw_intern(i), 0, 0)
        frames[i] = c
    return {"intern": [(frames[f], ms) for f, ms in seq]}
