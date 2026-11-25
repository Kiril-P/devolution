"""12x12 UI icons with a 1px cat-0 outline. Light from the top-left.

Each icon is an ASCII stamp (inside the 10x10 interior, the outline is added
automatically) plus a few hand-set pixels. `bevel()` colours the lit and shaded
edges of one flat area; it only touches the area's own border pixels.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "sprites"))

from pix import Canvas  # noqa: E402


def bevel(c, fill, lit, dark):
    """Pixels of colour `fill` whose top/left neighbour is empty become `lit`;
    those whose bottom/right neighbour is empty become `dark`."""
    lit_px, dark_px = [], []
    for y in range(c.h):
        for x in range(c.w):
            if c.get(x, y) != fill:
                continue
            if c.get(x + 1, y) is None or c.get(x, y + 1) is None:
                dark_px.append((x, y))
            elif c.get(x - 1, y) is None or c.get(x, y - 1) is None:
                lit_px.append((x, y))
    for x, y in lit_px:
        c.set(x, y, lit)
    for x, y in dark_px:
        c.set(x, y, dark)


def icon(rows, key, after=None):
    c = Canvas(12, 12)
    c.stamp(0, 0, rows, key)
    if after:
        after(c)
    c.outline()
    return c


COIN = [
    "............",
    "....yyyy....",
    "..yyyyyyyy..",
    "..yyyyyyyy..",
    ".yyyyyyyyyy.",
    ".yyyyyyyyyy.",
    ".yyyyyyyyyy.",
    ".yyyyyyyyyy.",
    "..yyyyyyyy..",
    "..yyyyyyyy..",
    "....yyyy....",
    "............",
]


def coin_face(c):
    bevel(c, "amber-3", "amber-4", "amber-1")


def i_loc():
    return icon([
        "............",
        "...cc..cc...",
        "...c....c...",
        "...c....c...",
        "...c.aa.c...",
        "..c..aa..c..",
        "...c.aa.c...",
        "...c.AA.c...",
        "...c....c...",
        "...c....c...",
        "...cc..cc...",
        "............",
    ], {"c": "cyan-3", "a": "amber-3", "A": "amber-2"})


def i_cash():
    def f(c):
        coin_face(c)
        c.stamp(4, 2, [
            "..d.",
            ".ddd",
            "d...",
            ".dd.",
            "...d",
            "ddd.",
            ".d..",
        ], {"d": "amber-1"})
    return icon(COIN, {"y": "amber-3"}, f)


def i_wage():
    """Coin with a red minus tag: money going out."""
    def f(c):
        coin_face(c)
        c.vline(4, 3, 7, "amber-1")
        c.vline(5, 3, 7, "amber-1")
        # minus tag in the bottom-right, cut out with a 1px outline gap
        c.rect(5, 7, 11, 11, None)
        c.rect(6, 8, 10, 10, "red")
        c.hline(6, 10, 8, "wine-3")
        c.hline(7, 9, 9, "ivory")
        c.hline(6, 10, 10, "wine-2")
    return icon(COIN, {"y": "amber-3"}, f)


def i_rate():
    def f(c):
        bevel(c, "teal", "cyan-3", "cyan-1")
    return icon([
        "............",
        ".....tt.....",
        "....tttt....",
        "...tttttt...",
        "..tttttttt..",
        ".tttttttttt.",
        "....tttt....",
        "....tttt....",
        "....tttt....",
        "....tttt....",
        "....tttt....",
        "............",
    ], {"t": "teal"}, f)


def i_lock():
    def f(c):
        bevel(c, "amber-3", "amber-4", "amber-1")
    return icon([
        "............",
        "....ssss....",
        "...sS..ss...",
        "...s....s...",
        "...s....s...",
        "..bbbbbbbb..",
        "..bbbbbbbb..",
        "..bbbkkbbb..",
        "..bbbkkbbb..",
        "..bbbbkbbb..",
        "..bbbbbbbb..",
        "............",
    ], {"s": "beige-1", "S": "beige-3", "b": "amber-3", "k": "amber-0"}, f)


def i_desk():
    return icon([
        "............",
        "...mmmmmm...",
        "...mssssm...",
        "...msSssm...",
        "...mssssm...",
        "...mmmmmm...",
        ".....nn.....",
        ".tttttttttt.",
        ".dddddddddd.",
        ".l........l.",
        ".l........l.",
        "............",
    ], {"m": "beige-2", "s": "cyan-1", "S": "cyan-3", "n": "beige-1",
        "t": "amber-3", "d": "amber-1", "l": "amber-2"})


# --- stages ------------------------------------------------------------------
def i_stage1():
    """Basement: the bare bulb on its wire."""
    return icon([
        ".....w......",
        ".....w......",
        "....ccc.....",
        "....cCc.....",
        "...gAAAg....",
        "..AYYAAAA...",
        "..AYAAAAA...",
        "..AAAAAAg...",
        "...gAAAg....",
        "....ggg.....",
        "............",
        "............",
    ], {"w": "amber-0", "c": "beige-1", "C": "beige-2",
        "A": "amber-3", "Y": "ivory", "g": "amber-2"},
        lambda c: (c.set(1, 3, "amber-4"), c.set(9, 3, "amber-4"),
                   c.set(0, 6, "amber-4"), c.set(10, 6, "amber-4"),
                   c.set(1, 9, "amber-4"), c.set(9, 9, "amber-4")))


def i_stage2():
    """Garage: pitched roof over a roller door."""
    return icon([
        "............",
        ".....rr.....",
        "...rrrrrr...",
        ".rrrrrrrrrr.",
        ".wwwwwwwwww.",
        ".wddddddddw.",
        ".wDDDDDDDDw.",
        ".wddddddddw.",
        ".wDDDDDDDDw.",
        ".wddddddaaw.",
        ".wwwwwwwwww.",
        "............",
    ], {"r": "wine-2", "w": "beige-2", "d": "night-5", "D": "night-4",
        "a": "amber-3"})


def i_stage3():
    """Coworking: glass front with warm and cool windows."""
    return icon([
        "............",
        ".bbbbbbbbbb.",
        ".bcCbAAbcCb.",
        ".bccbaabccb.",
        ".bbbbbbbbbb.",
        ".bAAbcCbAAb.",
        ".baabccbaab.",
        ".bbbbbbbbbb.",
        ".bcCbddbcCb.",
        ".bccbddbccb.",
        ".bbbbddbbbb.",
        "............",
    ], {"b": "night-5", "c": "cyan-1", "C": "cyan-3", "A": "amber-4",
        "a": "amber-3", "d": "amber-1"})


def i_stage4():
    """Campus: a tall tower beside a low wing, a flag on top."""
    return icon([
        "....f.......",
        "....fFF.....",
        "....f.......",
        "...TTTT.....",
        "...TaTT.....",
        "...TTTT.....",
        "...TaTTwwww.",
        ".wwTTTTwawa.",
        ".wawTaTwwww.",
        ".wwwTTTwawa.",
        ".wwwTTTwwww.",
        "............",
    ], {"f": "beige-2", "F": "red", "T": "beige-2", "w": "beige-1",
        "a": "amber-3"})


def i_stage5():
    """Orbital HQ: a ringed planet and a station light."""
    def f(c):
        bevel(c, "dusk-3", "beige-2", "dusk-2")
    return icon([
        "............",
        "........C...",
        "....ppp.....",
        "...ppppp....",
        "rr.ppppp....",
        ".rrrppppprr.",
        "...pprrrrr.r",
        "...ppppp....",
        "....ppp.....",
        "..C.........",
        "............",
        "............",
    ], {"p": "dusk-3", "r": "cyan-2", "C": "cyan-3"}, f)


def i_cat():
    return icon([
        "............",
        "..k......k..",
        "..kk....kk..",
        "..kRkkkkRk..",
        "..kkkkkkkk..",
        ".kkkkkkkkkk.",
        ".kkeekkeekk.",
        ".kkkkkkkkkk.",
        ".kkkkpkkkkk.",
        "..kkkkkkkk..",
        "...kkkkkk...",
        "............",
    ], {"k": "dusk-2", "R": "wine-3", "e": "amber-4", "p": "wine-3"},
        lambda c: (c.hline(3, 8, 4, "dusk-3"), c.set(2, 1, "dusk-3"),
                   c.set(9, 1, "dusk-3"), c.vline(1, 5, 8, "dusk-3")))


def i_coffee():
    return icon([
        "............",
        "....s..s....",
        ".....s..s...",
        "....s..s....",
        "............",
        ".mmmmmmmm...",
        ".mccccccmhh.",
        ".mMMMMMMm.h.",
        ".mMMMMMMm.h.",
        ".mMMMMMMmhh.",
        "..mmmmmm....",
        "............",
    ], {"s": "dusk-3", "m": "teal", "M": "cyan-2", "c": "amber-0", "h": "cyan-1"},
        lambda c: (c.vline(1, 5, 9, "cyan-3"), c.vline(8, 6, 9, "cyan-1"),
                   c.hline(2, 7, 10, "cyan-1")))


def i_warning():
    return icon([
        "............",
        ".....aa.....",
        "....aaaa....",
        "....akka....",
        "...aakkaa...",
        "...aakkaa...",
        "..aaakkaaa..",
        "..aaaaaaaa..",
        ".aaaakkaaaa.",
        ".aaaaaaaaaa.",
        ".dddddddddd.",
        "............",
    ], {"a": "amber-3", "k": "cat-0", "d": "amber-1"},
        lambda c: (c.set(5, 1, "amber-4"), c.set(4, 2, "amber-4"),
                   c.set(3, 4, "amber-4"), c.set(3, 5, "amber-4"),
                   c.set(2, 6, "amber-4"), c.set(2, 7, "amber-4"),
                   c.set(1, 8, "amber-4"), c.set(1, 9, "amber-4"),
                   c.set(10, 8, "amber-2"), c.set(10, 9, "amber-2"),
                   c.set(9, 6, "amber-2"), c.set(9, 7, "amber-2")))


def i_settings():
    def f(c):
        bevel(c, "beige-2", "ivory", "beige-0")
    return icon([
        "............",
        ".....gg.....",
        "..g.gggg.g..",
        "..gggggggg..",
        "...gg..gg...",
        ".ggg....ggg.",
        ".ggg....ggg.",
        "...gg..gg...",
        "..gggggggg..",
        "..g.gggg.g..",
        ".....gg.....",
        "............",
    ], {"g": "beige-2"}, f)


def i_stats():
    """Three rising bars on a baseline; a 1px gap lets the outline split them."""
    c2 = Canvas(12, 12)
    for x0, y0, fill, lit, dark in ((1, 6, "teal", "cyan-3", "cyan-1"),
                                    (4, 3, "cyan-2", "cyan-3", "cyan-1"),
                                    (7, 1, "amber-3", "amber-4", "amber-1")):
        c2.rect(x0, y0, x0 + 1, 9, fill)
        c2.vline(x0, y0, 9, lit)
        c2.vline(x0 + 1, y0 + 1, 9, dark)
    c2.outline()
    c2.hline(0, 11, 10, "night-5")
    return c2


def i_roster():
    return icon([
        "............",
        "....hhhh....",
        "...hhhhhh...",
        "...hsssss...",
        "...sseses...",
        "...sssssS...",
        "....SssS....",
        "..wwwccwww..",
        ".wwwwccwwww.",
        ".wWwwwwwwWw.",
        ".wWwwwwwwWw.",
        "............",
    ], {"h": "amber-1", "s": "skin-2", "S": "skin-1", "e": "cat-0",
        "w": "wine-2", "W": "wine-1", "c": "ivory"},
        lambda c: (c.hline(4, 7, 1, "amber-2"), c.hline(2, 9, 7, "wine-3")))


def i_upgrades():
    """Wrench, diagonal, head top-right."""
    def f(c):
        bevel(c, "beige-2", "ivory", "beige-0")
    return icon([
        "............",
        ".......gg.g.",
        "......gg..g.",
        "......gg.gg.",
        "......ggggg.",
        ".....gggg...",
        "....ggg.....",
        "...ggg......",
        "..ggg.......",
        ".ggg........",
        ".gg.........",
        "............",
    ], {"g": "beige-2"}, f)


def i_hardware():
    return icon([
        "............",
        "..p.p.p.p...",
        ".bbbbbbbbb..",
        "pbBBBBBBBbp.",
        ".bBccccdBb..",
        "pbBcCccdBbp.",
        ".bBccccdBb..",
        "pbBddddBBbp.",
        ".bBBBBBBBb..",
        ".bbbbbbbbb..",
        "..p.p.p.p...",
        "............",
    ], {"p": "beige-1", "b": "night-5", "B": "night-4", "c": "cyan-2",
        "C": "cyan-3", "d": "cyan-1"},
        lambda c: c.hline(1, 9, 2, "dusk-3"))


def i_management():
    """Necktie under a shirt collar."""
    return icon([
        "............",
        "...ww..ww...",
        "...wwrrww...",
        "....wrrw....",
        ".....rr.....",
        "....rRrr....",
        "....rRrr....",
        "....rRrr....",
        "....rRrr....",
        ".....rr.....",
        "............",
        "............",
    ], {"w": "ivory", "r": "wine-2", "R": "wine-3"},
        lambda c: (c.vline(7, 5, 8, "wine-1"), c.set(6, 9, "wine-1"),
                   c.set(6, 3, "wine-1"), c.set(3, 1, "beige-2")))


def i_tech():
    """Flask with glowing liquid and a bubble."""
    return icon([
        "............",
        "....gggg....",
        ".....gg.....",
        ".....gg.....",
        ".....gg.....",
        "....gccg....",
        "...gCccdg...",
        "..gccoccdg..",
        "..gCcccccg..",
        "..gccccddg..",
        "...gggggg...",
        "............",
    ], {"g": "beige-2", "c": "cyan-2", "C": "cyan-3", "d": "cyan-1",
        "o": "ivory"},
        lambda c: (c.set(4, 1, "ivory"), c.vline(5, 2, 4, "beige-3"),
                   c.vline(6, 2, 4, "beige-1"), c.hline(4, 8, 10, "beige-1")))


SPEAKER = [
    "............",
    ".....g......",
    "....gg......",
    "...ggg......",
    ".gggggg.....",
    ".gggggg.....",
    ".gggggg.....",
    ".gggggg.....",
    "...ggg......",
    "....gg......",
    ".....g......",
    "............",
]


def _speaker(c):
    bevel(c, "beige-2", "ivory", "beige-0")
    c.vline(3, 5, 6, "beige-1")                 # magnet box meets the cone


def i_sound():
    """Speaker with two cyan sound waves."""
    rows = [r[:7] + w for r, w in zip(SPEAKER, [
        ".....", ".....", "..C..", "...C.", ".c.C.", ".c.C.",
        ".c.C.", ".c.C.", "...C.", "..C..", ".....", "....."])]
    return icon(rows, {"g": "beige-2", "c": "cyan-3", "C": "cyan-2"},
                lambda c: (_speaker(c), c.set(9, 2, "cyan-3"), c.set(9, 9, "cyan-1"),
                           c.vline(10, 6, 8, "cyan-1")))


def i_sound_off():
    """The same speaker, muted: a red X where the waves were."""
    def f(c):
        _speaker(c)
        for d in range(4):
            c.set(7 + d, 4 + d, "red")
            c.set(10 - d, 4 + d, "red")
        c.set(7, 4, "wine-3")
        c.set(10, 7, "wine-2")
        c.set(7, 7, "wine-2")
    return icon(SPEAKER, {"g": "beige-2"}, f)


def render():
    return {
        "loc": i_loc(), "cash": i_cash(), "rate": i_rate(), "lock": i_lock(),
        "desk": i_desk(), "wage": i_wage(),
        "stage-1": i_stage1(), "stage-2": i_stage2(), "stage-3": i_stage3(),
        "stage-4": i_stage4(), "stage-5": i_stage5(),
        "cat": i_cat(), "coffee": i_coffee(), "warning": i_warning(),
        "settings": i_settings(), "stats": i_stats(), "roster": i_roster(),
        "upgrades": i_upgrades(), "hardware": i_hardware(),
        "management": i_management(), "tech": i_tech(),
        "sound": i_sound(), "sound-off": i_sound_off(),
    }
