"""Alien Freelancer: a dark desk on a single column, a monitor full of
glyphs and an unpayable invoice taped to it (48x40), and a seated sheet
(8 x 32x48) of a hooded, three-eyed, three-armed freelancer on a hover chair,
working two jobs at once: an extra arm sprouts from the back of the shoulder
and holds a phone up to the hood (the other client), elbow out the back so it
reads against the room, while the near (lit) and far (shadowed) arms type.
The far arm arches over the near hand, so the two hands sit at opposite ends
of the keyboard with the keys and clear space between them. The glowing drink
waits on the desk.

Frames: idle x2 (on the call, hands on the keys, breath), work x4 (the typing
hands alternate, head and phone nod on the near strikes), slack x2 (payroll
bounced: the phone arm drops behind the chair, all three eyes close, the near
hand lifts the drink and it sips through the straw).

Every limb is drawn on its own layer with a 1 px edge (dusk-1 over the
hoodie, cat-0 elsewhere), so arms in front of the body stay separate shapes
at 1x. Rows 31-47 (hips, thighs, hover chair, shins, shoes) are identical in
every frame; same_rows() checks it on import.

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
from pix import Canvas
from people import body
from tiers_b_kit import limb, run_standalone, same_rows, tier_api

SLUG = "alien"
SHEET_OFFSET = (0, -8)

STYLE = {
    "shirt": ("dusk-2", "dusk-3", "dusk-1"),       # the hoodie (portrait)
    "pants": ("cat-2", "dusk-1", "cat-1"),
    "shoes": ("night-4", "night-5"),
}

# hooded head, three-quarter view facing right: hood (h/H), teal face
# (G, g shade), and the portrait's three eyes as dark slits: the small one
# on the forehead over the near and far eyes (e = eye, w = glint, l = lid)
HEAD = [
    "....hhhhhhh.....",
    "..hhHHHHHHHhh...",
    ".hHHHHHHHHdGGh..",
    ".hHHHHHHHdGeeGh.",
    "hHHHHHHHdGGGGGGh",
    "hHHHHHHdGGGGGGGG",
    "hHHHHHHdGeewGGee",
    "hHHHHHHdGGGGGGGG",
    "hHHHHHHdGGGGGGGG",
    "hHHHHHHdGGGGmmG.",
    ".hHHHHHdGGGGGG..",
    ".hHHHHHHdgGGG...",
    "..hHHHHHdggg....",
    "...hhHHHHh......",
]
HEAD_SIP = [r for r in HEAD]            # all three eyes shut, blissful
HEAD_SIP[3] = ".hHHHHHHHdGGGGh."
HEAD_SIP[4] = "hHHHHHHHdGGllGGh"
HEAD_SIP[6] = "hHHHHHHdGGGGGGGG"
HEAD_SIP[7] = "hHHHHHHdGlllGGll"
HEAD_KEY = {"h": "dusk-1", "H": "dusk-2", "d": "dusk-3", "G": "teal",
            "g": "cyan-1", "l": "cyan-0", "e": "cat-0", "w": "cyan-3",
            "m": "cyan-0", "c": "cyan-3"}
HEAD_XY = (5, 8)


def draw_station():
    c = Canvas(48, 40)
    # desk: dark top on a single column (it's an orbital office)
    c.rect(19, 18, 47, 19, "night-4")
    c.hline(19, 47, 18, "night-5")
    c.hline(19, 47, 20, "night-2")
    c.hline(19, 30, 18, "dusk-3")                   # rim light near the dev
    c.rect(32, 21, 35, 36, "night-3")                # column
    c.vline(32, 21, 36, "night-4")
    c.rect(27, 37, 40, 39, "night-3")                # base
    c.hline(27, 40, 37, "night-4")
    c.set(30, 38, "teal"); c.set(37, 38, "teal")     # hover lights
    # desk keyboard (lower arms)
    c.hline(20, 27, 17, "night-5")
    c.hline(21, 26, 16, "night-4")
    c.set(22, 16, "teal"); c.set(25, 16, "teal")
    # monitor: glyphs nobody on the team can read
    c.rect(31, 3, 46, 14, "night-3")
    c.vline(31, 3, 14, "night-4")
    c.rect(32, 4, 45, 13, "cyan-0")
    c.set(32, 4, "cyan-1")
    for x, y, rows, col in (
            (33, 6, ["x.xx.x", "xx.x.x"], "teal"),
            (40, 6, ["xx.", "x.x"], "cyan-2"),
            (33, 9, ["x.x.xx", ".xx.x."], "cyan-2"),
            (40, 9, ["xxx.x", "x.xx."], "teal"),
            (33, 12, ["xx.x"], "amber-3")):
        c.stamp(x, y, rows, {"x": col})
    c.rect(38, 15, 39, 17, "night-2")                # stand
    # the invoice, taped to the bezel, in a currency you can't spell
    c.rect(41, 0, 46, 6, "ivory")
    c.vline(46, 1, 6, "beige-2")
    c.hline(41, 46, 6, "beige-2")
    c.stamp(42, 1, ["r.r", "rrr", ".r.", "rrr"], {"r": "red"})
    c.set(45, 2, "beige-1"); c.set(45, 4, "beige-1")
    c.set(41, 0, "amber-4")                          # tape
    c.outline()
    return c


def seg(c, a, b, top, lo):
    """2px limb segment: shallow ones get their shadow row underneath,
    steep ones get it on the left (the monitor lights them from the right)."""
    (ax, ay), (bx, by) = a, b
    if abs(bx - ax) >= abs(by - ay):
        c.line(ax, ay + 1, bx, by + 1, lo)
    else:
        c.line(ax - 1, ay, bx - 1, by, lo)
    c.line(ax, ay, bx, by, top)


def arm(c, shoulder, elbow, hand, far=False, hand_fn=None):
    """Bare teal arm (the sleeves are cut off: three arms don't fit in a
    human hoodie) with a three-fingered hand. Near arms are lit, the far arm
    sits in the shadow tones."""
    if far:
        top, lo, hand_c = "cyan-1", "cyan-1", "cyan-1"
    else:
        top, lo, hand_c = "teal", "cyan-1", "teal"
    seg(c, shoulder, elbow, top, lo)
    seg(c, elbow, hand, top, lo)
    if hand_fn:
        hand_fn(c, hand, hand_c, lo)
        return
    hx, hy = hand
    c.rect(hx, hy, hx + 1, hy + 1, hand_c)
    c.set(hx + 2, hy + 1, lo)                        # third finger
    if not far:
        c.set(hx + 1, hy, "cyan-3")                  # screen light


def drink(c, x, y, level=0, bubbles=False, sip=False):
    """Tall glass of something glowing, with a straw. On the desk the straw
    leans toward the monitor; held up to sip, it leans into the mouth.
    level drops the drink by that many px (it's being sipped)."""
    c.rect(x, y + 1, x + 2, y + 5, "amber-3")
    c.vline(x + 1, y + 2 + level, y + 4, "amber-4")
    if level:
        c.hline(x, x + 2, y + 1 + level, "amber-2")     # surface, lower
        c.rect(x, y + 1, x + 2, y + level, "night-5")   # empty glass
    c.set(x, y + 1, "ivory"); c.set(x + 2, y + 1, "ivory")
    c.hline(x, x + 2, y + 5, "amber-2")
    if sip:
        c.line(x + 1, y + 1, x - 2, y, "red")         # straw, into the mouth
    else:
        c.line(x + 2, y + 1, x + 3, y - 1, "red")    # straw
    if bubbles:
        c.set(x + 3, y, "amber-4")
        c.set(x + 4, y - 2, "amber-3")


def draw_chair(c):
    """Hover chair: the same seat height as everyone else, no legs."""
    c.rect(2, 21, 5, 33, "night-3")                  # backrest
    c.vline(2, 21, 33, "night-4")
    c.set(3, 21, "night-4")
    c.rect(4, 34, 6, 35, "night-2")
    c.rect(5, 35, 17, 36, "night-3")                 # seat
    c.hline(5, 17, 35, "night-4")
    c.rect(9, 37, 12, 38, "night-2")                 # thruster pod
    c.hline(9, 12, 39, "teal")
    c.set(10, 41, "cyan-1"); c.set(11, 43, "cyan-0")  # exhaust shimmer


PS = (8, 22)            # phone arm: sprouts from the back of the shoulder
NS = (12, 23)           # near typing arm
FS = (16, 20)           # far typing arm (behind the head and torso)
LIFT, STRIKE = 21, 22
DESK_GLASS = (28, 20)


def phone(c, x, y, lit=True):
    """Phone pressed to the side of the hood: another client on the line.
    A dark case with the lit screen's edge glowing cyan; the hand is drawn
    over its lower half."""
    c.rect(x, y, x + 1, y + 4, "night-0")
    c.set(x + 1, y, "night-5")                       # top edge glint
    c.vline(x, y + 1, y + 3, "cyan-3" if lit else "night-4")


def phone_grip(c, hand, col, lo):
    """Fingers wrapped round the phone (drawn after it)."""
    hx, hy = hand
    c.rect(hx, hy, hx + 1, hy + 1, col)
    c.set(hx + 2, hy + 1, lo)


FRAMES = ("idle", "idle-breath", "type-1", "type-2", "type-3", "type-4",
          "slack-sip", "slack-sip-2")


def draw_alien(i):
    name = FRAMES[i]
    c = Canvas(32, 48)
    head, (hx, hy), bob = HEAD, HEAD_XY, 0
    call, glass, held = True, DESK_GLASS + (0, False, False), False
    ns = NS
    if name.startswith("idle"):
        bob = -1 if name == "idle-breath" else 0
        hy += bob
        ns = (NS[0], NS[1] + bob)
        near = (ns, (12, 28), (19, STRIKE))
        far = (FS, (22, 17 + bob), (25, STRIKE))
    elif name.startswith("type"):
        k = int(name[-1])
        up = k in (1, 3)                  # near hand lifted, far hand strikes
        nx, fx = (19, 25) if k <= 2 else (20, 24)
        hy += 0 if up else 1              # nod on the near strike
        near = (NS, (12, 28), (nx, LIFT if up else STRIKE))
        far = (FS, (22, 17), (fx, STRIKE if up else LIFT - 1))
    else:   # payroll bounced: hangs up, eyes shut, sips the drink
        sip2 = name.endswith("2")
        head, call = HEAD_SIP, False
        near = (NS, (12, 28), (18, 20))
        far = (FS, (22, 17), (25, STRIKE))       # limp on the keys
        glass = (20, 17, 1 if sip2 else 0, sip2, True)
        held = True

    def layer(draw):
        """Draw a part on its own layer and give it a 1px edge where it
        crosses something already drawn, so a limb in front of the hoodie
        (or the jaw over the far arm) stays a separate shape. Over the
        hoodie the edge is dusk-1, elsewhere cat-0; open edges are left to
        the final silhouette outline."""
        lay = Canvas(32, 48)
        draw(lay)
        edge = lay.copy()
        edge.outline()
        for y in range(48):
            for x in range(32):
                under = c.get(x, y)
                if lay.get(x, y) is None and edge.get(x, y) and under:
                    c.set(x, y, "dusk-1" if under.startswith("dusk") else "cat-0")
        c.paste(lay, 0, 0)

    draw_chair(c)
    arm(c, *far, far=True)
    body(c, STYLE, bob)
    layer(lambda l: l.stamp(hx, hy, head, HEAD_KEY))
    dy = hy - HEAD_XY[1]
    if call:                 # raised high: elbow up and out the back
        layer(lambda l: (
            phone(l, 6, 8 + dy),
            arm(l, (PS[0], PS[1] + bob), (2, 13 + dy), (5, 11 + dy),
                hand_fn=phone_grip)))
    else:                                # dropped: hangs behind the chair
        layer(lambda l: (phone(l, 2, 25, lit=False),
                         arm(l, PS, (3, 24), (1, 27), hand_fn=phone_grip)))
    if not held:
        drink(c, *glass)
    layer(lambda l: (arm(l, *near), drink(l, *glass) if held else None))
    c.outline()
    return c


render, composites, gifs, frames = tier_api(SLUG, draw_station, draw_alien)
same_rows(frames(), 31, 47, 0, 31)   # hips, thigh, hover chair, shins, shoes

if __name__ == "__main__":
    run_standalone(render, composites, gifs)
