"""AI Coding Copilot: grey lab bench with a monitor showing one big green
approval tick, an APPROVED rubber stamp and a power strip on the floor (48x40),
and a seated sheet (8 x 32x48) of a boxy robot with a CRT head, in the same
cheap chair as the junior dev: idle x2 (antenna blinks), typing x4 with pipe
arms and blinking screen eyes, slack x2 = a loading spinner where the face was.

CRT head with a happy face, antenna, grey body with a three-LED chest panel,
as in portraits/ai-copilot.png. Its wage is 0, so payroll never bounces, but
the slack frames exist for consistency.

Placement: draw the sheet frame at station (0, -8), i.e. both sprites share
their bottom edge and left edge.
"""
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from pix import Canvas, hstrip  # noqa: E402

TIER = "ai-copilot"
SHEET_OFFSET = (0, -8)


def draw_chair(c):
    """Copy of junior_dev.draw_chair: the bot took the junior's chair."""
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


def draw_station():
    c = Canvas(48, 40)
    # grey lab bench, thin legs
    c.rect(22, 18, 47, 19, "beige-0")
    c.hline(22, 47, 18, "beige-1")
    c.hline(22, 47, 20, "night-3")
    for lx in (24, 45):
        c.vline(lx, 21, 39, "night-5")
        c.vline(lx + 1, 21, 39, "night-4")
    c.hline(26, 44, 33, "night-4")
    # keyboard
    c.hline(22, 29, 17, "night-5")
    c.hline(23, 28, 16, "night-4")
    # monitor: the pull request, approved by its own author
    c.rect(28, 2, 40, 13, "night-3")
    c.vline(28, 2, 13, "night-4")
    c.rect(29, 3, 39, 12, "cyan-0")
    c.rect(30, 4, 31, 5, "beige-2")                   # author avatar...
    c.set(31, 5, "cyan-3")
    c.hline(33, 38, 4, "beige-3")                     # PR title
    c.hline(33, 36, 5, "cyan-1")
    for i, (x, y) in enumerate(((31, 8), (32, 9), (33, 10), (34, 9),
                                (35, 8), (36, 7), (37, 6))):
        c.set(x, y, "teal")                           # ...approved: one big tick
        c.set(x, y + 1, "cyan-1" if i != 2 else "teal")
    c.set(33, 11, "cyan-1")
    c.rect(33, 14, 34, 16, "night-2")
    c.hline(31, 36, 17, "night-3")
    # APPROVED rubber stamp, red ink
    c.rect(42, 10, 44, 11, "wine-3")                  # knob
    c.hline(42, 44, 10, "red")
    c.vline(43, 12, 13, "amber-1")                    # handle
    c.rect(41, 14, 45, 16, "night-4")                 # block
    c.hline(41, 45, 14, "night-5")
    c.hline(41, 45, 17, "red")                        # inked face
    # power cable along the floor to a power strip under the bench
    c.hline(0, 30, 39, "dusk-2")
    c.rect(31, 37, 38, 39, "beige-1")
    c.hline(31, 38, 37, "beige-2")
    for x in (33, 35):
        c.set(x, 38, "night-3")
    c.set(37, 38, "teal")
    c.outline()
    return c


# CRT head, 3/4 toward the viewer: casing, a bulging back, the face screen
def draw_head(c, y, face):
    x = 5
    c.rect(x - 2, y + 2, x, y + 9, "beige-1")         # CRT back
    c.vline(x - 2, y + 3, y + 8, "beige-0")
    c.rect(x, y, x + 13, y + 11, "beige-2")           # casing
    c.hline(x, x + 13, y, "beige-3")
    c.vline(x, y, y + 11, "beige-3")
    c.hline(x + 1, x + 13, y + 11, "beige-1")
    c.vline(x + 13, y + 1, y + 11, "beige-1")
    c.rect(x + 2, y + 2, x + 11, y + 9, "cyan-0")     # screen
    c.hline(x + 2, x + 11, y + 2, "night-2")
    c.set(x + 12, y + 10, "amber-3")                  # power LED
    c.vline(x + 6, y - 4, y - 1, "night-5")           # antenna
    face(c, x + 2, y + 2)


def face_happy(c, x, y):
    for ex in (x + 1, x + 6):                         # ^ ^
        c.set(ex, y + 3, "cyan-3"); c.set(ex + 1, y + 2, "cyan-3")
        c.set(ex + 2, y + 3, "cyan-3")
    c.hline(x + 2, x + 7, y + 5, "cyan-3")            # smile
    c.set(x + 1, y + 4, "cyan-3"); c.set(x + 8, y + 4, "cyan-3")
    c.hline(x + 3, x + 6, y + 6, "cyan-2")
    c.set(x, y + 5, "wine-3"); c.set(x + 9, y + 5, "wine-3")  # cheeks


def face_look(c, x, y, shift=0):
    for ex in (x + 2, x + 6):                         # square eyes, glancing right
        c.rect(ex + shift, y + 2, ex + shift + 1, y + 3, "cyan-3")
    c.hline(x + 3 + shift, x + 6 + shift, y + 5, "cyan-2")


def face_blink(c, x, y):
    for ex in (x + 2, x + 6):
        c.hline(ex + 1, ex + 2, y + 3, "cyan-2")
    c.hline(x + 4, x + 7, y + 5, "cyan-2")


SPIN = [(0, -3), (2, -2), (3, 0), (2, 2), (0, 3), (-2, 2), (-3, 0), (-2, -2)]


def face_spinner(step):
    def f(c, x, y):
        cx, cy = x + 5, y + 4
        for j, (dx, dy) in enumerate(SPIN):
            age = (step - j) % 8
            col = ("cyan-3", "cyan-3", "cyan-2")[age] if age < 3 else "cyan-1"
            c.set(cx + dx, cy + dy, col)
    return f


def robot_arm(c, shoulder, elbow, hand, far=False):
    pipe, pipe_hi = ("night-3", "night-4") if far else ("night-4", "night-5")
    (sx, sy), (ex, ey), (hx, hy) = shoulder, elbow, hand
    c.line(sx, sy, ex, ey, pipe)
    c.line(sx, sy + 1, ex, ey + 1, pipe)
    c.line(sx + 1, sy, ex + 1, ey, pipe_hi)
    c.line(ex, ey, hx, hy, pipe_hi)
    c.line(ex, ey + 1, hx, hy + 1, pipe)
    c.rect(ex, ey, ex + 1, ey + 1, "beige-0" if far else "beige-1")  # elbow
    claw, lo = ("beige-1", "beige-0") if far else ("beige-2", "beige-1")
    c.rect(hx, hy, hx + 1, hy + 1, claw)
    c.set(hx + 1, hy + 1, lo)
    if not far:
        c.set(hx + 1, hy, "cyan-3")


def robot_body(c, bob):
    # pelvis, pipe legs, foot blocks (never move)
    c.rect(6, 30, 12, 34, "beige-0")
    c.rect(12, 31, 20, 32, "night-4")                 # thigh pipe
    c.hline(12, 20, 31, "night-5")
    c.rect(19, 30, 21, 33, "beige-1")                 # knee joint
    c.set(20, 31, "amber-3")
    c.rect(19, 34, 20, 44, "night-4")                 # shin pipe
    c.vline(19, 34, 44, "night-5")
    c.rect(18, 45, 24, 47, "beige-1")                 # foot
    c.hline(18, 23, 45, "beige-2")
    c.hline(18, 24, 47, "beige-0")
    # box torso
    t = 20 + bob
    c.rect(6, t, 16, 30, "beige-2")
    c.hline(6, 16, t, "beige-3")
    c.vline(6, t, 30, "beige-3")
    c.vline(16, t + 1, 30, "beige-1")
    c.hline(7, 16, 30, "beige-1")
    c.rect(7, t + 3, 11, t + 6, "night-2")            # chest panel
    for x, col in ((8, "amber-3"), (9, "cyan-2"), (10, "wine-3")):
        c.set(x, t + 5, col)
    c.hline(7, 11, t + 3, "night-3")
    c.hline(8, 14, t + 8, "beige-1")                  # panel seam
    c.rect(10, t - 2, 11, t - 1, "night-4")           # neck


S, FS = (13, 23), (15, 22)
LIFT, STRIKE = 20, 22
FRAMES = ("idle", "idle-blink", "type-1", "type-2", "type-3", "type-4",
          "loading", "loading-2")


def draw_copilot(i):
    name = FRAMES[i]
    bob, head_y, far, bulb = 0, 6, (), "amber-4"
    if name.startswith("idle"):
        arms = [(S, (13, 28), (21, 26))]
        face = face_happy
        if name == "idle-blink":
            bulb, bob, head_y = "amber-1", -1, 5
    elif name.startswith("type"):
        k = int(name[-1])
        near_x, far_x = (21, 25) if k <= 2 else (23, 26)
        near_up = k in (1, 3)
        arms = [(S, (14, 28), (near_x, LIFT if near_up else STRIKE))]
        far = [(FS, (17, 28), (far_x, STRIKE if near_up else LIFT))]
        head_y = 6 if near_up else 7
        face = {1: lambda c, x, y: face_look(c, x, y, 1), 2: face_blink,
                3: lambda c, x, y: face_look(c, x, y, 2), 4: face_happy}[k]
    else:  # loading: hands in the lap, spinner face
        arms = [(S, (14, 29), (19, 29))]
        far = [(FS, (16, 29), (20, 28))]
        face = face_spinner(1 if name == "loading" else 5)
        bulb = "cyan-2"

    c = Canvas(32, 48)
    draw_chair(c)
    c.line(5, 28, 1, 33, "dusk-2")                    # power cable to the floor
    c.vline(1, 34, 47, "dusk-2")
    for (sx, sy), e, h in far:
        robot_arm(c, (sx, sy + bob), e, h, far=True)
    robot_body(c, bob)
    for (sx, sy), e, h in arms:
        robot_arm(c, (sx, sy + bob), e, h)
    draw_head(c, head_y, face)
    c.rect(10, head_y - 6, 12, head_y - 5, bulb)      # antenna bulb
    c.set(10, head_y - 6, "amber-4" if bulb == "amber-4" else bulb)
    c.outline()
    return c


frame = draw_copilot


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
