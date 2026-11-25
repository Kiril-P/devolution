"""Pixel UI kit: 9-slice frames for windows, buttons, the WRITE CODE key,
badges and tabs, plus the mouse cursors.

Everything is drawn at 1x with Night Shift palette names. The slice insets
for each frame live in SLICES (and art/ui/README.md); build.py checks that
every edge strip between the slices is uniform, so CSS border-image can
stretch it without smearing detail.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "sprites"))

from pix import Canvas  # noqa: E402

INK = "night-0"  # UI outline: the darkest navy, so frames melt into the night

# (top, right, bottom, left) in art pixels, CSS border-image-slice order.
SLICES = {
    "window": (14, 7, 7, 5),
    "window-active": (14, 7, 7, 5),
    "button": (4, 3, 5, 3),
    "button-hover": (4, 3, 5, 3),
    "button-pressed": (4, 3, 5, 3),
    "button-disabled": (4, 3, 5, 3),
    "button-code": (7, 5, 10, 6),
    "button-code-hover": (7, 5, 10, 6),
    "button-code-pressed": (7, 5, 10, 6),
    "badge-supervised": (3, 3, 3, 3),
    "badge-remote": (3, 3, 3, 3),
    "badge-quiet": (3, 3, 3, 3),
    "tab": (5, 3, 2, 3),
    "tab-active": (5, 3, 2, 3),
    "panel": (2, 2, 2, 2),
    # HUD, cards, tooltip, taskbar, small buttons, alarm banner
    "hud": (3, 5, 6, 3),
    "hud-well": (1, 1, 1, 1),
    "card": (2, 2, 3, 2),
    "card-hover": (2, 2, 3, 2),
    "card-locked": (4, 4, 5, 4),
    "tooltip": (2, 2, 2, 2),
    "taskbar": (3, 2, 1, 2),
    "taskbar-button": (2, 2, 3, 2),
    "taskbar-button-hover": (2, 2, 3, 2),
    "taskbar-button-active": (2, 2, 3, 2),
    "button-small": (3, 2, 4, 2),
    "button-small-hover": (3, 2, 4, 2),
    "button-small-pressed": (3, 2, 4, 2),
    "banner-quiet": (7, 9, 9, 7),
    # scene speech bubble, milestone banner
    "bubble": (3, 3, 3, 3),
    "banner-milestone": (7, 9, 9, 7),
}


def notch(c, x0, y0, x1, y1, r=1):
    """Clear the r-pixel staircase at each corner of a box (rounded corners)."""
    for i in range(r):
        for j in range(r - i):
            for x, y in ((x0 + i, y0 + j), (x1 - i, y0 + j),
                         (x0 + i, y1 - j), (x1 - i, y1 - j)):
                c.set(x, y, None)


def box(c, x0, y0, x1, y1, col):
    """1px rectangle border."""
    c.hline(x0, x1, y0, col)
    c.hline(x0, x1, y1, col)
    c.vline(x0, y0, y1, col)
    c.vline(x1, y0, y1, col)


# ---------------------------------------------------------------------------
# Window: navy body, title bar, raised frame, 2px hard drop shadow
# ---------------------------------------------------------------------------
def window(active):
    """32x32. Outline, 1px bevel (light top-left, dusk bottom-right), a 2px
    frame face, a 10px title bar with an accent rule, a sunken night-1 body
    and a 2px hard drop shadow to the bottom-right."""
    W, H = 32, 32
    c = Canvas(W, H)
    R, B = W - 3, H - 3                       # outline column / row (shadow beyond)
    c.rect(2, 2, W - 1, H - 1, INK)           # drop shadow
    c.rect(0, 0, R, B, "night-3")             # frame face
    # outer bevel
    c.hline(1, R - 1, 1, "night-5" if active else "night-4")
    c.vline(1, 1, B - 1, "night-4")
    c.vline(R - 1, 2, B - 1, "dusk-0")
    c.hline(2, R - 1, B - 1, "dusk-0")
    # title bar rows 2..11
    c.rect(2, 2, R - 2, 11, "night-4" if active else "night-3")
    c.hline(2, R - 2, 2, "night-5" if active else "night-4")   # lit lip
    c.hline(2, R - 2, 11, "night-3" if active else "night-2")  # bar foot
    c.hline(2, R - 2, 12, "amber-3" if active else "cyan-1")   # accent rule
    # body: sunken (dark top-left inner edge, faint lit bottom-right)
    bx0, bx1, by0, by1 = 4, R - 3, 13, B - 3
    c.rect(bx0, by0, bx1, by1, "night-1")
    c.hline(bx0, bx1, by0, INK)
    c.vline(bx0, by0, by1, INK)
    c.hline(bx0 + 1, bx1, by1, "night-2")
    c.vline(bx1, by0 + 1, by1, "night-2")
    # outline, 1px rounded corners
    box(c, 0, 0, R, B, INK)
    c.set(0, 0, None)
    c.set(R, 0, None)
    c.set(0, B, None)
    c.set(W - 1, 2, None)
    c.set(2, H - 1, None)
    c.set(1, 1, "night-4")
    return c


def window_buttons(active):
    """Three title-bar lights (13x5) to place at the right end of the bar."""
    c = Canvas(13, 5)
    cols = (("wine-3", "red"), ("amber-2", "amber-4"), ("cyan-1", "cyan-3"))
    for i, (base, hi) in enumerate(cols):
        x = i * 4
        if not active:
            base, hi = "night-3", "night-5"
        c.rect(x + 1, 1, x + 2, 3, base)
        c.rect(x, 2, x + 3, 2, base)
        c.set(x + 1, 1, hi)
        box(c, x, 0, x + 3, 4, INK)
        notch(c, x, 0, x + 3, 4)
    return c


def panel():
    """Sunken card inside a window body (roster rows, upgrade rows): 8x8."""
    c = Canvas(8, 8)
    c.rect(0, 0, 7, 7, "night-2")
    c.hline(0, 7, 0, INK)
    c.vline(0, 0, 7, INK)
    c.hline(1, 7, 7, "night-3")
    c.vline(7, 1, 7, "night-3")
    c.hline(1, 6, 1, "night-1")
    c.vline(1, 1, 6, "night-1")
    return c


# ---------------------------------------------------------------------------
# Amber buy button (16x16). Pressed: the cap sinks 2px, so text moves 2px down.
# ---------------------------------------------------------------------------
BUTTON = {
    "normal": dict(hi="amber-4", face="amber-3", side="amber-2",
                   d1="amber-1", d2="amber-0", lo="amber-2"),
    "hover": dict(hi="ivory", face="amber-4", side="amber-3",
                  d1="amber-2", d2="amber-1", lo="amber-3"),
    "pressed": dict(hi="amber-2", face="amber-3", side="amber-2",
                    d1="amber-1", d2="amber-0", lo="amber-2"),
    "disabled": dict(hi="night-4", face="night-3", side="night-2",
                     d1="dusk-0", d2="night-0", lo="night-2"),
}


def button(state):
    W, H = 16, 16
    c = Canvas(W, H)
    k = BUTTON[state]
    sink = 2 if state == "pressed" else 0
    depth = 1 if state == "pressed" else 3
    top = sink
    face_bot = H - 2 - depth                     # last face row (the 'lo' row)
    c.rect(0, top, W - 1, H - 1, INK)
    c.rect(1, top + 1, W - 2, face_bot, k["face"])
    if state == "pressed":
        # pushed in: shadow along the top and left instead of a highlight
        c.hline(1, W - 2, top + 1, k["hi"])
        c.vline(1, top + 1, face_bot, k["side"])
    else:
        c.hline(2, W - 3, top + 1, k["hi"])
        c.vline(1, top + 2, face_bot - 1, k["hi"])
        c.set(1, top + 1, k["face"])
        c.vline(W - 2, top + 2, face_bot, k["side"])
    c.hline(2, W - 2, face_bot, k["lo"])
    # front depth
    for i in range(depth):
        c.hline(1, W - 2, face_bot + 1 + i, k["d1"] if i < depth - 1 else k["d2"])
    if depth > 1:
        c.set(1, face_bot + 1, k["side"])
    notch(c, 0, top, W - 1, H - 1)
    return c


# ---------------------------------------------------------------------------
# WRITE CODE: a chunky cyan mechanical keycap (32x32)
# ---------------------------------------------------------------------------
def keycap(state):
    """Seen from the front and a little above: a flat top face ringed by
    sloped skirts (top 2px, sides 3px, front 6px), with diagonal seams where
    the skirts meet. Pressed: the whole cap sinks 3px and the front skirt
    shrinks to 3px, so the face (and its text) moves 3px down."""
    W, H = 32, 32
    c = Canvas(W, H)
    pressed = state == "pressed"
    hover = state == "hover"
    top = 3 if pressed else 0
    front = 3 if pressed else 6
    bot = H - 1
    fx0, fx1 = 4, W - 5                       # face columns
    fy0, fy1 = top + 3, bot - front - 1       # face rows
    face = "cyan-3" if hover else "cyan-2"
    rim = "ivory" if hover else "cyan-3"
    # silhouette
    c.rect(0, top, W - 1, bot, INK)
    # skirts
    c.rect(1, top + 1, W - 2, fy0 - 1, "cyan-1")            # top skirt (2 rows)
    c.hline(3, W - 4, top + 1, "cyan-2")                    # its lit upper edge
    c.rect(1, fy0, fx0 - 1, fy1, "cyan-1")                  # left skirt
    c.vline(1, fy0, fy1, "cyan-2")
    c.rect(fx1 + 1, fy0, W - 2, fy1, "cyan-0")              # right skirt (shade)
    c.vline(fx1 + 1, fy0, fy1, "cyan-1")
    c.rect(1, fy1 + 1, W - 2, bot - 1, "cyan-1")            # front skirt
    c.rect(1, bot - front // 2, W - 2, bot - 1, "cyan-0")   # its lower half
    c.vline(W - 2, fy1 + 1, bot - 1, "cyan-0")
    # diagonal seams from the outer corners to the face corners
    for i in range(3):
        c.set(1 + i, top + 1 + min(i, 1), "cyan-2")           # top-left (lit)
        c.set(W - 2 - i, top + 1 + min(i, 1), "cyan-0")       # top-right
    for i in range(min(front, 3)):
        c.set(fx0 - 1 - i, fy1 + 1 + i, "cyan-0")             # bottom-left
        c.set(fx1 + 1 + i, fy1 + 1 + i, "cyan-0")             # bottom-right
    # face
    c.rect(fx0, fy0, fx1, fy1, face)
    if pressed:
        c.hline(fx0, fx1, fy0, "cyan-1")                      # shadowed lip
        c.vline(fx0, fy0, fy1, "cyan-1")
    else:
        c.hline(fx0 + 1, fx1 - 1, fy0, rim)
        c.vline(fx0, fy0 + 1, fy1 - 1, rim)
        c.set(fx0 + 1, fy0 + 1, rim)                          # glint
        c.hline(fx0 + 1, fx1, fy1, "cyan-2" if hover else "cyan-1")
        c.vline(fx1, fy0 + 1, fy1, "cyan-2" if hover else "cyan-1")
    # rounded silhouette (2px staircase), keeping the outline
    notch(c, 0, top, W - 1, bot, 2)
    for x, y in ((1, top + 1), (W - 2, top + 1), (1, bot - 1), (W - 2, bot - 1)):
        c.set(x, y, INK)
    return c


# ---------------------------------------------------------------------------
# Badges (9x9 pills) and tabs (16x14)
# ---------------------------------------------------------------------------
BADGE = {
    "supervised": ("teal", "cyan-1", "cyan-0"),
    "remote": ("amber-3", "amber-1", "amber-0"),
    "quiet": ("wine-3", "wine-1", "wine-0"),
}


def badge(kind):
    rim, hi, fill = BADGE[kind]
    c = Canvas(9, 9)
    c.rect(0, 0, 8, 8, INK)
    c.rect(1, 1, 7, 7, rim)
    c.rect(2, 2, 6, 6, fill)
    c.hline(2, 6, 2, hi)
    notch(c, 0, 0, 8, 8, 2)
    c.set(1, 1, INK); c.set(7, 1, INK); c.set(1, 7, INK); c.set(7, 7, INK)
    return c


def tab(active):
    W, H = 16, 14
    c = Canvas(W, H)
    if active:
        c.rect(0, 0, W - 1, H - 1, INK)
        c.rect(1, 1, W - 2, H - 1, "night-1")
        c.hline(2, W - 3, 1, "amber-4")
        c.hline(1, W - 2, 2, "amber-3")
        c.hline(1, W - 2, 3, "amber-1")
        c.vline(1, 3, H - 1, "night-3")
        c.vline(W - 2, 3, H - 1, "night-2")
        notch(c, 0, 0, W - 1, H - 1)
        # open bottom: the tab flows into the window body
        c.hline(1, W - 2, H - 1, "night-1")
        c.set(0, H - 1, INK); c.set(W - 1, H - 1, INK)
    else:
        top = 2
        c.rect(0, top, W - 1, H - 1, INK)
        c.rect(1, top + 1, W - 2, H - 3, "night-2")
        c.hline(2, W - 3, top + 1, "night-3")
        c.vline(1, top + 2, H - 3, "night-3")
        notch(c, 0, top, W - 1, H - 1)
        c.hline(0, W - 1, H - 2, INK)
        c.hline(0, W - 1, H - 1, "night-3")       # window body's top lip
    return c


# ---------------------------------------------------------------------------
# HUD: the top status strip and its sunken counter wells
# ---------------------------------------------------------------------------
def hud():
    """32x16 menu-bar strip. Outline, a lit top bevel and lip, a night-2 body
    that darkens to night-1 at the foot, an amber light strip just above the
    bottom outline (amber-2, fading to amber-1 at both ends) and the same
    2px hard drop shadow as the windows."""
    W, H = 32, 16
    c = Canvas(W, H)
    R, B = W - 3, H - 3
    c.rect(2, 2, W - 1, H - 1, INK)            # drop shadow
    c.rect(0, 0, R, B, "night-2")              # body
    c.hline(1, R - 1, 1, "night-4")            # top bevel
    c.hline(1, R - 1, 2, "night-3")            # lip
    c.vline(1, 1, B - 1, "night-3")            # left bevel
    c.vline(R - 1, 2, B - 1, "dusk-0")         # right bevel
    c.hline(2, R - 2, B - 3, "night-1")        # foot shade
    c.hline(2, R - 2, B - 2, "amber-2")        # light strip ...
    c.set(2, B - 2, "amber-1")                 # ... fading at its ends
    c.set(R - 2, B - 2, "amber-1")
    c.hline(1, R - 1, B - 1, "amber-0")        # its glow on the bottom bevel
    c.set(1, B - 1, "dusk-0")
    c.set(R - 1, B - 1, "dusk-0")
    box(c, 0, 0, R, B, INK)
    c.set(1, 1, "night-4")
    for x, y in ((0, 0), (R, 0), (0, B), (W - 1, 2), (2, H - 1)):
        c.set(x, y, None)
    return c


def hud_well():
    """6x6 sunken counter well (an LCD set into the HUD): flat night-0 glass,
    a lit night-4 lip along the bottom and night-3 up the right side, so it
    reads as cut into the bar. The top and left edges are the glass itself."""
    W, H = 6, 6
    c = Canvas(W, H)
    c.rect(0, 0, W - 1, H - 1, "night-0")
    c.hline(1, W - 1, H - 1, "night-4")        # lit lip under the well
    c.vline(W - 1, 1, H - 2, "night-3")
    c.set(0, H - 1, None)                      # 1px rounded corners
    c.set(W - 1, 0, None)
    return c


# ---------------------------------------------------------------------------
# Roster / upgrade cards (raised) and the locked plate
# ---------------------------------------------------------------------------
CARD = {
    "normal": dict(top="night-5", left="night-4", face="night-3", lo="night-2"),
    "hover": dict(top="amber-3", left="amber-1", face="night-4", lo="night-3"),
}


def card(state):
    """12x12 raised card: outline, lighter top edge, a 1px hard shadow under
    it. Hover warms the top edge to amber and lifts the face to night-4."""
    W, H = 12, 12
    k = CARD[state]
    c = Canvas(W, H)
    c.rect(1, 1, W - 1, H - 1, INK)            # 1px shadow below
    c.rect(0, 0, W - 1, H - 2, k["face"])
    c.hline(1, W - 2, 1, k["top"])
    c.vline(1, 2, H - 4, k["left"])
    c.vline(W - 2, 2, H - 3, k["lo"])
    c.hline(2, W - 2, H - 3, k["lo"])
    c.set(1, H - 3, k["left"])
    box(c, 0, 0, W - 1, H - 2, INK)
    c.set(0, 0, None)
    c.set(W - 1, 0, None)
    c.set(0, H - 2, None)
    c.set(0, H - 1, None)
    return c


def card_locked():
    """14x14 locked plate: darker, desaturated (cat-2 face, dusk rim) and
    riveted: a 2x2 screw head in each corner."""
    W, H = 14, 14
    c = Canvas(W, H)
    c.rect(1, 1, W - 1, H - 1, INK)
    c.rect(0, 0, W - 1, H - 2, "cat-2")
    c.hline(1, W - 2, 1, "dusk-2")
    c.vline(1, 2, H - 4, "dusk-1")
    c.vline(W - 2, 2, H - 3, "cat-1")
    c.hline(2, W - 2, H - 3, "cat-1")
    c.set(1, H - 3, "dusk-1")
    for x, y in ((2, 2), (W - 4, 2), (2, H - 5), (W - 4, H - 5)):
        c.set(x, y, "beige-1")
        c.set(x + 1, y, "beige-0")
        c.set(x, y + 1, "beige-0")
        c.set(x + 1, y + 1, "cat-0")
    box(c, 0, 0, W - 1, H - 2, INK)
    c.set(0, 0, None)
    c.set(W - 1, 0, None)
    c.set(0, H - 2, None)
    c.set(0, H - 1, None)
    return c


# ---------------------------------------------------------------------------
# Tooltip bubble and tail
# ---------------------------------------------------------------------------
def tooltip():
    """6x6: night-0 outline (only visible on light ground), an amber rim lit
    from the top (amber-3 top, amber-2 sides and bottom), night-0 inside."""
    W, H = 6, 6
    c = Canvas(W, H)
    c.rect(0, 0, W - 1, H - 1, INK)
    c.hline(1, W - 2, 1, "amber-3")
    c.vline(1, 2, H - 2, "amber-2")
    c.vline(W - 2, 2, H - 2, "amber-2")
    c.hline(2, W - 3, H - 2, "amber-2")
    notch(c, 0, 0, W - 1, H - 1)
    return c


def tooltip_tail():
    """5x4 pointer for the bottom edge. Its top row covers the bubble's
    amber rim row, so the bubble's inside flows into the tail."""
    c = Canvas(5, 4)
    c.stamp(0, 0, [
        "AnnnA",
        "XAnAX",
        ".XAX.",
        "..X..",
    ], {"A": "amber-2", "n": "night-0", "X": INK})
    return c


# ---------------------------------------------------------------------------
# Taskbar and its buttons
# ---------------------------------------------------------------------------
def taskbar():
    """8x8 bottom bar: outline, lit night-4 top edge, night-3 lip, night-2
    body. Meant to sit flush on the bottom of the screen."""
    W, H = 8, 8
    c = Canvas(W, H)
    c.rect(0, 0, W - 1, H - 1, "night-2")
    c.hline(0, W - 1, 0, INK)
    c.hline(1, W - 2, 1, "night-4")
    c.hline(1, W - 2, 2, "night-3")
    c.vline(1, 2, H - 2, "night-3")
    c.vline(W - 2, 2, H - 2, "dusk-0")
    c.vline(0, 0, H - 1, INK)
    c.vline(W - 1, 0, H - 1, INK)
    c.hline(0, W - 1, H - 1, INK)
    return c


TASKBTN = {
    "normal": dict(tl="night-4", br="dusk-0", face="night-3"),
    "hover": dict(tl="night-5", br="night-3", face="night-4"),
    "active": dict(tl="night-0", br="night-3", face="night-1"),
}


def taskbar_button(state):
    """10x10 taskbar button. Raised (normal, hover); active is sunken with an
    amber-2 indicator line along its bottom: move its label 1px down."""
    W, H = 10, 10
    k = TASKBTN[state]
    c = Canvas(W, H)
    c.rect(0, 0, W - 1, H - 1, k["face"])
    c.hline(1, W - 2, 1, k["tl"])
    c.vline(1, 1, H - 2, k["tl"])
    c.hline(2, W - 2, H - 2, k["br"])
    c.vline(W - 2, 2, H - 2, k["br"])
    if state == "active":
        c.hline(2, W - 3, H - 3, "amber-2")
        c.set(1, H - 3, k["tl"])
        c.set(W - 2, H - 3, k["br"])
    box(c, 0, 0, W - 1, H - 1, INK)
    notch(c, 0, 0, W - 1, H - 1)
    return c


# ---------------------------------------------------------------------------
# Small neutral (navy) button for minor actions ("lay off")
# ---------------------------------------------------------------------------
SMALL = {
    "normal": dict(hi="night-5", face="night-4", side="night-3",
                   lo="night-3", d1="dusk-0", d2="night-1"),
    "hover": dict(hi="dusk-3", face="night-5", side="night-4",
                  lo="night-4", d1="night-3", d2="dusk-0"),
    "pressed": dict(hi="night-3", face="night-4", side="night-3",
                    lo="night-3", d1="dusk-0", d2="night-1"),
}


def small_button(state):
    """12x12, the amber button's little navy sibling with a 2px front.
    Pressed: the cap sinks 1px, so its label moves 1px down."""
    W, H = 12, 12
    k = SMALL[state]
    c = Canvas(W, H)
    pressed = state == "pressed"
    top = 1 if pressed else 0
    depth = 1 if pressed else 2
    face_bot = H - 2 - depth
    c.rect(0, top, W - 1, H - 1, INK)
    c.rect(1, top + 1, W - 2, face_bot, k["face"])
    if pressed:
        c.hline(1, W - 2, top + 1, k["hi"])
        c.vline(1, top + 1, face_bot, k["side"])
    else:
        c.hline(2, W - 3, top + 1, k["hi"])
        c.vline(1, top + 2, face_bot - 1, k["hi"])
        c.vline(W - 2, top + 2, face_bot, k["side"])
    c.hline(2, W - 2, face_bot, k["lo"])
    for i in range(depth):
        c.hline(1, W - 2, face_bot + 1 + i, k["d1"] if i < depth - 1 else k["d2"])
    notch(c, 0, top, W - 1, H - 1)
    return c


# ---------------------------------------------------------------------------
# Contact shadows (the only art with partial alpha)
# ---------------------------------------------------------------------------
class AlphaCanvas:
    """A one-colour canvas whose pixels hold an alpha (0-255). Used for the
    contact shadows: night-0 in two or three hard alpha steps."""

    def __init__(self, w, h, colour=INK):
        self.w, self.h, self.colour = w, h, colour
        self.a = [[0] * w for _ in range(h)]

    def get(self, x, y):
        return self.a[y][x]

    def image(self):
        from PIL import Image
        from palette import rgb
        im = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        r, g, b = rgb(self.colour)
        for y in range(self.h):
            for x in range(self.w):
                if self.a[y][x]:
                    im.putpixel((x, y), (r, g, b, self.a[y][x]))
        return im


SHADOW_STEPS = ((0.30, 170), (0.62, 120), (1.0, 70))  # (ellipse radius^2, alpha)


def shadow(w, h):
    """Stepped elliptical contact shadow: a dark core, a middle ring and a
    faint rim, with the rim checker-dithered on its outermost pixels so the
    oval doesn't end in a hard staircase."""
    c = AlphaCanvas(w, h)
    cx, cy = (w - 1) / 2, (h - 1) / 2
    rx, ry = w / 2, h / 2
    for y in range(h):
        for x in range(w):
            d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
            for lim, a in SHADOW_STEPS:
                if d <= lim:
                    if lim == 1.0 and d > 0.85 and (x + y) % 2:
                        break  # dithered fringe
                    c.a[y][x] = a
                    break
    return c


# ---------------------------------------------------------------------------
# "Payroll bounced" alarm banner and its hazard tape
# ---------------------------------------------------------------------------
def banner_quiet():
    """26x22 alarm banner: wine plate with a red lit lip, wine-2 inner band,
    a wine-1 body, hazard-tape wedges (amber-3 / night-0) in all four inside
    corners and the windows' 2px hard drop shadow."""
    W, H = 26, 22
    c = Canvas(W, H)
    R, B = W - 3, H - 3
    c.rect(2, 2, W - 1, H - 1, INK)
    c.rect(0, 0, R, B, "wine-1")
    c.hline(1, R - 1, 1, "red")
    c.vline(1, 2, B - 1, "wine-3")
    c.vline(R - 1, 2, B - 1, "wine-2")
    c.hline(2, R - 1, B - 1, "wine-2")
    c.hline(2, R - 2, 2, "wine-2")
    c.vline(2, 3, B - 2, "wine-2")
    c.vline(R - 2, 3, B - 2, "wine-0")
    c.hline(3, R - 2, B - 2, "wine-0")
    # hazard wedges, stripes run the same way in every corner like real tape
    x0, x1, y0, y1 = 3, R - 3, 3, B - 3
    n = 3
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            near = min(x - x0, x1 - x) + min(y - y0, y1 - y)
            if near <= n:
                c.set(x, y, "amber-3" if ((x + y) // 2) % 2 == 0 else INK)
    box(c, 0, 0, R, B, INK)
    for x, y in ((0, 0), (R, 0), (0, B), (W - 1, 2), (2, H - 1)):
        c.set(x, y, None)
    return c


def banner_milestone():
    """26x22 milestone banner, the celebratory twin of banner_quiet: a gold
    frame (amber-4 lit lip, amber-3 / amber-2 rims, amber-1 shade) around a
    dark amber-0 plate, a lit four-point star in each inside corner and the
    windows' 2px hard drop shadow."""
    W, H = 26, 22
    c = Canvas(W, H)
    R, B = W - 3, H - 3
    c.rect(2, 2, W - 1, H - 1, INK)
    c.rect(0, 0, R, B, MILESTONE_BODY)
    c.hline(1, R - 1, 1, "amber-4")
    c.vline(1, 2, B - 1, "amber-3")
    c.vline(R - 1, 2, B - 1, "amber-1")
    c.hline(2, R - 1, B - 1, "amber-1")
    c.hline(2, R - 2, 2, "amber-2")
    c.vline(2, 3, B - 2, "amber-2")
    c.vline(R - 2, 3, B - 2, "amber-0" if MILESTONE_BODY != "amber-0" else "wine-0")
    c.hline(3, R - 2, B - 2, "amber-0" if MILESTONE_BODY != "amber-0" else "wine-0")
    # stars: ivory core, amber-4 arms, an amber-2 glint on the diagonal
    for cx, cy in ((5, 5), (R - 5, 5), (5, B - 5), (R - 5, B - 5)):
        c.set(cx, cy, "ivory")
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            c.set(cx + dx, cy + dy, "amber-4")
        c.set(cx + 1, cy + 1, "amber-2")
    box(c, 0, 0, R, B, INK)
    for x, y in ((0, 0), (R, 0), (0, B), (W - 1, 2), (2, H - 1)):
        c.set(x, y, None)
    return c


MILESTONE_BODY = "amber-1"


# ---------------------------------------------------------------------------
# Scene speech bubble (lives in the 480x270 scene, so it is tiny)
# ---------------------------------------------------------------------------
BUBBLE_KEY = {"X": INK, "w": "ivory", "b": "beige-2"}


def bubble():
    """7x7, slices 3 3 3 3: ivory paper, a 1px beige-2 shadow edge along the
    bottom and right (lit from the top-left), night-0 outline with 1px
    rounded corners."""
    c = Canvas(7, 7)
    c.stamp(0, 0, [
        ".XXXXX.",
        "XwwwwwX",
        "XwwwwwX",
        "XwwwwbX",
        "XwwwwbX",
        "XbbbbbX",
        ".XXXXX.",
    ], BUBBLE_KEY)
    return c


def bubble_tail():
    """5x4 tail for the bubble's bottom edge, pointing down-left. Its top row
    goes on the bubble's bottom outline row and opens it; the shadow edge runs
    on into the tail."""
    c = Canvas(5, 4)
    c.stamp(0, 0, [
        "XbbbX",
        "XbbX.",
        "XbX..",
        "XX...",
    ], BUBBLE_KEY)
    return c


def hazard_tile():
    """8x6 hazard tape tile (night-0 edges, 2px amber-3 / night-0 diagonal
    stripes). Seamless with background-repeat: repeat-x."""
    c = Canvas(8, 6)
    c.rect(0, 0, 7, 5, INK)
    for y in range(1, 5):
        for x in range(8):
            if ((x + y) // 2) % 2 == 0:
                c.set(x, y, "amber-3")
    return c


# ---------------------------------------------------------------------------
# Stage path pips (16x16 frames around the 12x12 stage icons)
# ---------------------------------------------------------------------------
PIP = {
    "todo": dict(hi="night-4", ring="night-3", lo="dusk-0", inner="night-1"),
    "active": dict(hi="amber-4", ring="amber-3", lo="amber-1", inner="night-3"),
    "done": dict(hi="cyan-3", ring="cyan-2", lo="cyan-0", inner="night-2"),
}


def stage_pip(state):
    """16x16 rounded frame; the 12x12 stage icon goes at (2, 2)."""
    k = PIP[state]
    c = Canvas(16, 16)
    c.rect(0, 0, 15, 15, INK)
    c.rect(1, 1, 14, 14, k["ring"])
    c.hline(2, 13, 1, k["hi"])
    c.vline(1, 2, 13, k["hi"])
    c.hline(2, 14, 14, k["lo"])
    c.vline(14, 2, 14, k["lo"])
    c.rect(2, 2, 13, 13, k["inner"])
    notch(c, 0, 0, 15, 15, 2)
    for x, y in ((1, 1), (14, 1), (1, 14), (14, 14)):
        c.set(x, y, INK)
    return c

# ---------------------------------------------------------------------------
# Cursors (16x16, hotspot noted in README)
# ---------------------------------------------------------------------------
ARROW = [
    "X...............",
    "XX..............",
    "XwX.............",
    "XwwX............",
    "XwwwX...........",
    "XwwwwX..........",
    "XwwwwwX.........",
    "XwwwwwwX........",
    "XwwwwwwgX.......",
    "XwwwwwggXX......",
    "XwwwwwXXXXX.....",
    "XwwXwwX.........",
    "XwX.XwwX........",
    "XX..XwgX........",
    "X....XwgX.......",
    ".....XXX........",
]

HAND = [
    ".....XX.........",
    "....XwwX........",
    "....XwwX........",
    "....XwwX........",
    "....XwwXXX......",
    "....XwwXwwXXX...",
    ".XX.XwwXwwXwwXX.",
    "XwwXXwwwwwwwwXwX",
    "XwwwXwwwwwwwwwwX",
    ".XwwwwwwwwwwwwgX",
    "..XwwwwwwwwwwwgX",
    "..XwwwwwwwwwwggX",
    "...XwwwwwwwwwgX.",
    "....XwwwwwwwgX..",
    ".....XggggggX...",
    ".....XXXXXXXX...",
]


def cursor(rows):
    c = Canvas(16, 16)
    c.stamp(0, 0, rows, {"X": "cat-0", "w": "ivory", "g": "beige-2"})
    return c


def render():
    out = {}
    pre = "frontend/src/assets/ui/"
    out[pre + "window.png"] = window(False)
    out[pre + "window-active.png"] = window(True)
    out[pre + "window-lights.png"] = window_buttons(True)
    out[pre + "window-lights-off.png"] = window_buttons(False)
    out[pre + "panel.png"] = panel()
    for s, name in (("normal", "button"), ("hover", "button-hover"),
                    ("pressed", "button-pressed"), ("disabled", "button-disabled")):
        out[pre + name + ".png"] = button(s)
    for s, name in (("normal", "button-code"), ("hover", "button-code-hover"),
                    ("pressed", "button-code-pressed")):
        out[pre + name + ".png"] = keycap(s)
    for k in BADGE:
        out[pre + f"badge-{k}.png"] = badge(k)
    out[pre + "tab.png"] = tab(False)
    out[pre + "tab-active.png"] = tab(True)
    out[pre + "hud.png"] = hud()
    out[pre + "hud-well.png"] = hud_well()
    out[pre + "card.png"] = card("normal")
    out[pre + "card-hover.png"] = card("hover")
    out[pre + "card-locked.png"] = card_locked()
    out[pre + "tooltip.png"] = tooltip()
    out[pre + "tooltip-tail.png"] = tooltip_tail()
    out[pre + "taskbar.png"] = taskbar()
    for s, name in (("normal", "taskbar-button"), ("hover", "taskbar-button-hover"),
                    ("active", "taskbar-button-active")):
        out[pre + name + ".png"] = taskbar_button(s)
    for s, name in (("normal", "button-small"), ("hover", "button-small-hover"),
                    ("pressed", "button-small-pressed")):
        out[pre + name + ".png"] = small_button(s)
    out[pre + "shadow-desk.png"] = shadow(56, 6)
    out[pre + "shadow-person.png"] = shadow(24, 4)
    out[pre + "banner-quiet.png"] = banner_quiet()
    out[pre + "banner-hazard.png"] = hazard_tile()
    out[pre + "banner-milestone.png"] = banner_milestone()
    out[pre + "bubble.png"] = bubble()
    out[pre + "bubble-tail.png"] = bubble_tail()
    for s in ("todo", "active", "done"):
        name = "stage-pip" if s == "todo" else f"stage-pip-{s}"
        out[pre + name + ".png"] = stage_pip(s)
    out[pre + "cursor.png"] = cursor(ARROW)
    out[pre + "cursor-hand.png"] = cursor(HAND)
    return out
