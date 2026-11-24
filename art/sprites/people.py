"""Shared side-view seated body for the tier characters (32x48 frames).

The body (torso, legs, shoes) is identical in every frame of a sheet so the
CSS steps() animation never jitters; only arms and head are passed per frame.
Coordinates are frame pixels, character faces right (toward their screen).
"""
from pix import Canvas

SKIN = {"s": "skin-2", "S": "skin-1", "k": "skin-0", "e": "cat-0",
        "c": "cyan-2", "C": "cyan-3", "m": "skin-0", "w": "ivory"}


def body(c, st, bob=0):
    """Torso + legs. st: dict of colours. bob=-1 lifts the shoulders 1px
    (in-breath) while hips and legs stay planted."""
    shirt, shirt_hi, shirt_lo = st["shirt"]
    pants, pants_hi, pants_lo = st["pants"]
    # thigh (hip at x 8, knee at x 21)
    c.rect(8, 31, 21, 34, pants)
    c.hline(9, 21, 31, pants_hi)
    c.hline(8, 21, 34, pants_lo)
    # shin + shoe
    c.rect(18, 35, 21, 44, pants)
    c.vline(18, 35, 44, pants_hi)
    c.vline(21, 35, 44, pants_lo)
    shoe, shoe_hi = st["shoes"]
    c.rect(18, 45, 24, 47, shoe)
    c.hline(18, 23, 45, shoe_hi)
    c.hline(18, 24, 47, "cat-1")
    # torso, slightly hunched (back curves to the left)
    torso = [
        "....TTTTT..",
        "...TtTTTTT.",
        "..TttTTTTTT",
        "..TtTTTTTTT",
        ".TtTTTTTTTT",
        ".TtTTTTTTTT",
        ".TTTTTTTTTT",
        ".TTTTTTTTTT",
        ".TTTTTTTTTL",
        "TTTTTTTTTTL",
        "TTTTTTTTTLL",
        "LTTTTTTTTLL",
    ]
    key = {"T": shirt, "t": shirt_hi, "L": shirt_lo}
    c.stamp(6, 21, torso, key)
    if bob:
        c.stamp(6, 21 + bob, torso[:4], key)
    c.hline(7, 16, 32, shirt_lo)                       # waist / belt shadow


def arm(c, st, shoulder, elbow, hand, hand_px=2, far=False):
    """2px-thick sleeve from shoulder to elbow, forearm to hand. The far arm
    (behind the body) uses the shadow tones so the two hands read apart."""
    shirt, shirt_hi, shirt_lo = st["shirt"]
    sleeve = shirt_lo if far else st.get("sleeve", shirt)
    (sx, sy), (ex, ey), (hx, hy) = shoulder, elbow, hand
    for dx, dy, col in ((0, 0, sleeve), (1, 0, sleeve), (0, 1, shirt_lo)):
        c.line(sx + dx, sy + dy, ex + dx, ey + dy, col)
    fore = st.get("forearm", sleeve)
    if far:
        fore = "skin-1" if fore == "skin-2" else shirt_lo
    c.line(ex, ey, hx, hy, fore)
    c.line(ex, ey + 1, hx, hy + 1, fore if fore != sleeve else shirt_lo)
    skin, skin_lo = ("skin-1", "skin-0") if far else ("skin-2", "skin-1")
    c.rect(hx, hy, hx + hand_px - 1, hy + 1, skin)
    c.set(hx + hand_px - 1, hy + 1, skin_lo)
    if not far:
        c.set(hx + hand_px - 1, hy, "cyan-3")          # screen light on knuckles


def person(st, head_rows, head_xy, arms, extra=None, under=None, bob=0,
           far_arms=()):
    """arms / far_arms: (shoulder, elbow, hand) tuples. Shoulders move with
    bob; head_xy is the final head position (callers add bob/nod)."""
    c = Canvas(32, 48)
    if under:
        under(c)
    for (sx, sy), e, h in far_arms:
        arm(c, st, (sx, sy + bob), e, h, far=True)
    body(c, st, bob)
    for (sx, sy), e, h in arms:
        arm(c, st, (sx, sy + bob), e, h)
    hx, hy = head_xy
    c.stamp(hx, hy, head_rows, {**SKIN, **st["hair"]})
    if extra:
        extra(c)
    c.outline()
    return c
