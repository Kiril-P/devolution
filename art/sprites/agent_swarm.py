"""Autonomous Agent Swarm: a three-cradle charging dock, a standing terminal
and a kanban board where every card is already in DONE (48x40), and a sheet
(8 x 32x48) of three tiny monitor-headed bots (the portrait's bot, shrunk).

Frames: idle x2 (the standup: three bots huddled in front of the screen,
speech bubble trading places), work x4 (they zip round the terminal in a
loop with speed streaks while the screen scrolls), slack x2 (payroll
bounced: all three docked, eyes dimmed, a low-battery blink in red).

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
from pix import Canvas
from tiers_b_kit import run_standalone, same_rows, tier_api

SLUG = "agent-swarm"
SHEET_OFFSET = (0, -8)

BOT = [
    "...a...",
    "..BNB..",
    "BBBBBBB",
    "BQQQQQb",
    "BQcQcQb",
    "BQQQQQb",
    ".bbbbb.",
]
BOT_KEY = {"a": "amber-4", "N": "night-5", "B": "beige-2", "b": "beige-0",
           "Q": "cyan-0", "c": "cyan-3"}
CRADLES = (1, 9, 17)         # dock cradle x, sheet; a docked bot sits on y 30
SCREEN = (19, 13, 29, 21)    # terminal screen box in sheet pixels


def draw_station():
    c = Canvas(48, 40)
    # charging dock: a low bench with three cradles
    c.rect(0, 30, 25, 39, "night-3")
    c.hline(0, 25, 30, "night-4")
    c.vline(25, 30, 39, "night-2")
    for x in CRADLES:
        c.rect(x + 1, 29, x + 5, 29, "night-5")          # cradle lip
        c.hline(x + 2, x + 4, 30, "cyan-1")              # contacts
        c.set(x + 3, 33, "teal")                          # charge light
    c.hline(1, 24, 37, "night-2")
    # standing terminal on a post
    c.rect(18, 4, 30, 14, "night-3")
    c.vline(18, 4, 14, "night-4")
    c.rect(19, 5, 29, 13, "cyan-0")
    c.rect(23, 15, 24, 29, "night-4")                     # post
    c.vline(23, 15, 29, "night-5")
    c.hline(21, 26, 16, "night-5")                        # keyboard shelf
    # kanban board on an easel: TODO and DOING empty, DONE full
    c.rect(33, 7, 46, 22, "night-5")                     # frame
    c.rect(34, 8, 45, 21, "beige-2")
    c.hline(34, 45, 8, "beige-3")
    for x in (37, 41):
        c.vline(x, 10, 20, "beige-1")
    for x0 in (35, 38, 42):
        c.hline(x0, x0 + 1, 9, "night-4")                 # column headers
    cards = ["amber-4", "teal", "wine-3", "amber-4"]
    for j, col in enumerate(cards):
        y = 11 + j * 3
        c.rect(42, y, 44, y + 1, col)
    c.set(35, 14, "beige-1"); c.set(39, 17, "beige-1")    # old tape marks
    c.vline(35, 23, 39, "night-4")                        # easel legs
    c.vline(44, 23, 39, "night-4")
    c.line(39, 23, 40, 39, "night-3")
    c.outline()
    return c


def bot(c, x, y, eyes="cyan-3", lamp="amber-4", flame=True, face=0):
    """7x7 bot. face: -1 looks left, 1 looks right (eyes shift)."""
    key = dict(BOT_KEY, c=eyes, a=lamp)
    c.stamp(x, y, BOT, key)
    if face:
        for ex in (2, 4):
            c.set(x + ex, y + 4, "cyan-0")
        for ex in (2, 4):
            c.set(x + ex + face, y + 4, eyes)
    if flame:
        c.set(x + 2, y + 7, "amber-3"); c.set(x + 4, y + 7, "amber-3")


FRAMES = ("standup", "standup-2", "zip-1", "zip-2", "zip-3", "zip-4",
          "docked", "docked-blink")
# work loop: a clockwise lap round the terminal, three bots a third apart
LAP = [(12, 1), (18, 2), (22, 6), (23, 11), (22, 16), (18, 20), (12, 21), (7, 20), (2, 16), (1, 11), (2, 6), (6, 2)]  # clockwise ellipse, bot top-left


def screen(c, name, k=0):
    x0, y0, x1, y1 = SCREEN
    if name.startswith("docked"):
        c.set(x0 + 1, y1 - 1, "amber-3" if name == "docked" else "amber-1")
        return
    if name.startswith("standup"):      # video call: three bot faces
        for fx in (x0 + 1, x0 + 4, x0 + 7):
            c.rect(fx, y0 + 2, fx + 2, y0 + 4, "cyan-1")
            c.set(fx, y0 + 3, "cyan-3"); c.set(fx + 2, y0 + 3, "cyan-3")
        c.hline(x0 + 1, x0 + 9, y0 + 6, "teal")
        return
    lines = [(1, 5, "cyan-2"), (2, 4, "teal"), (1, 7, "cyan-2"),
             (3, 3, "amber-3"), (1, 6, "teal"), (2, 5, "cyan-2")]
    for j in range(4):
        dx, n, col = lines[(j + k) % len(lines)]
        c.hline(x0 + dx, x0 + dx + n - 1, y0 + 1 + 2 * j, col)


def draw_swarm(i):
    name = FRAMES[i]
    c = Canvas(32, 48)
    trail = []                      # speed streaks, drawn un-outlined
    if name.startswith("standup"):
        up = name == "standup"
        bot(c, 2, 13, face=1)                         # three-way huddle
        bot(c, 10, 9 if up else 10, face=0)
        bot(c, 15, 15 if up else 14, face=-1)
        bx, by = (12, 2) if up else (3, 6)            # speech bubble
        c.rect(bx, by, bx + 5, by + 3, "ivory")
        c.set(bx + (1 if up else 4), by + 4, "ivory")
        for d in (1, 3) if up else (2, 4):
            c.set(bx + d, by + 1, "night-3")
    elif name.startswith("zip"):
        k = i - 2
        for b in range(3):
            x, y = LAP[(k * 3 + b * 4) % 12]
            px, py = LAP[(k * 3 + b * 4 - 1) % 12]
            # speed streak trailing back toward the previous spot
            dx, dy = x - px, y - py
            n = max(abs(dx), abs(dy)) or 1
            for t, col in ((5, "cyan-2"), (7, "cyan-1"), (9, "cyan-1"),
                           (11, "cyan-0")):
                trail.append((x + 3 - dx * t // n, y + 3 - dy * t // n, col))
            bot(c, x, y, face=1 if dx > 0 else -1)
    else:
        for j, x in enumerate(CRADLES):
            low = j == 1 and name == "docked-blink"
            bot(c, x, 30, eyes="cyan-1", lamp="red" if low else "amber-1",
                flame=False)
    c.outline()
    # screen content last, so it isn't outlined; bots in front cover it
    s = Canvas(32, 48)
    screen(s, name, i)
    for x, y, col in trail:
        s.set(x, y, col)
    for y in range(48):
        for x in range(32):
            if s.px[y][x] and c.px[y][x] is None:
                c.px[y][x] = s.px[y][x]
    return c


render, composites, gifs, frames = tier_api(SLUG, draw_station, draw_swarm)

if __name__ == "__main__":
    run_standalone(render, composites, gifs)
