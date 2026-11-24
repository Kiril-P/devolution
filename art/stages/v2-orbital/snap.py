"""Rebuild the Orbital HQ plates and 3× previews. Requires Pillow."""

from pathlib import Path
from runpy import run_path

from PIL import Image, ImageChops, ImageDraw, ImageFilter


HERE = Path(__file__).resolve().parent
ART = HERE.parents[1]
ASSETS = ART.parent / "frontend/src/assets"
SIZE = (480, 270)
PREVIEW_SIZE = (1440, 810)
ADDITIONS = {
    "orbital-ocean": "#101c39",
    "orbital-blue": "#2b527c",
    "orbital-rim": "#648fb1",
    "orbital-dawn": "#ffb57c",
}
COLORS = run_path(str(ART / "palette.py"))["PALETTE"] | ADDITIONS


def rgb(name):
    """Return a named Night Shift swatch as RGB."""
    color = COLORS[name]
    return tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))


def ink(draw, points, color, width=1):
    draw.line(points, fill=rgb(color), width=width)


def fill(draw, points, color):
    draw.polygon(points, fill=rgb(color))


def block(draw, box, color):
    draw.rectangle(box, fill=rgb(color))


def snap_native(source):
    """Reduce the source to native pixels, then clean isolated light/dark flecks."""
    # Lower the window into its shallow upper band without crushing the wall and
    # squeeze the cable bay towards the edge, away from the calendar and rack.
    x_guides = ((0, 0), (238, 78), (292, 91), (1380, 397), (1440, 422),
                (1470, 432), (1510, 442), (1672, 480))
    y_guides = ((0, 0), (425, 89), (571, 138), (655, 162), (941, 270))
    reduced = Image.new("RGB", SIZE)
    source = source.convert("RGB")
    for (left, x0), (right, x1) in zip(x_guides, x_guides[1:]):
        for (top, y0), (bottom, y1) in zip(y_guides, y_guides[1:]):
            reduced.paste(source.resize((x1 - x0, y1 - y0), Image.Resampling.BOX,
                                        box=(left, top, right, bottom)), (x0, y0))

    swatches = [channel for name in COLORS for channel in rgb(name)]
    palette = Image.new("P", (1, 1))
    palette.putpalette(swatches + swatches[:3] * (256 - len(COLORS)))
    snapped = reduced.quantize(palette=palette, dither=Image.Dither.NONE).convert("RGB")
    # Re-snap after the mode filter, which can mix channels at cluster boundaries.
    cleaned = snapped.filter(ImageFilter.ModeFilter(3))
    return cleaned.quantize(palette=palette, dither=Image.Dither.NONE).convert("RGB")


def deck(draw):
    # The center bulkhead meets the deck at y=138. The calendar return reaches y=184.
    floor = [(0, 160), (89, 138), (371, 138), (384, 145), (384, 180),
             (393, 184), (479, 184), (479, 269), (0, 269)]
    fill(draw, floor, "mortar")
    fill(draw, [(0, 163), (90, 141), (371, 141), (382, 147), (382, 181),
                (392, 188), (479, 188), (479, 269), (0, 269)], "slate")
    # Broad replacement plates and worn-in lane edges, with lower contrast than sprites.
    for points, color in (
        ([(0, 171), (62, 153), (117, 145), (101, 167), (88, 178),
          (83, 191), (69, 207), (0, 207)], "weathered-slate"),
        ([(89, 175), (314, 175), (322, 191), (331, 207), (67, 207)], "weathered-slate"),
        ([(100, 233), (289, 233), (299, 260), (89, 260)], "mortar"),
        ([(102, 234), (286, 234), (295, 258), (93, 258)], "slate"),
        ([(341, 187), (390, 188), (408, 208), (352, 208)], "weathered-slate"),
        ([(355, 211), (408, 211), (431, 239), (369, 239)], "slate"),
        ([(376, 241), (434, 241), (456, 269), (390, 269)], "weathered-slate"),
        ([(56, 241), (172, 241), (161, 269), (29, 269)], "weathered-slate"),
        ([(0, 241), (54, 241), (30, 260), (21, 269), (0, 269)], "mortar"),
    ):
        fill(draw, points, color)

    for path in (
        [(0, 209), (62, 209), (70, 207), (306, 207), (312, 209), (479, 209)],
        [(0, 239), (62, 239), (70, 241), (296, 241), (305, 239), (479, 239)],
        [(122, 150), (94, 174), (67, 209), (25, 269)],
        [(311, 151), (323, 178), (352, 231), (376, 269)],
        [(174, 242), (163, 269)],
        [(392, 189), (404, 206), (436, 245), (456, 269)],
    ):
        ink(draw, path, "mortar")
    for x, y, width, color in (
        (73, 181, 14, "slate"), (305, 189, 12, "slate"), (41, 222, 15, "weathered-slate"),
        (79, 215, 8, "weathered-slate"), (300, 213, 17, "weathered-slate"),
        (351, 220, 7, "weathered-slate"), (316, 227, 17, "weathered-slate"),
        (304, 247, 10, "weathered-slate"), (64, 254, 15, "slate"),
        (15, 262, 23, "slate"), (213, 258, 20, "weathered-slate"), (400, 260, 20, "slate"),
        (272, 264, 14, "weathered-slate"), (132, 266, 17, "slate"),
    ):
        fill(draw, [(x + 3, y), (x + width, y), (x + width - 2, y + 1),
                    (x + 5, y + 1), (x + 3, y + 2), (x, y + 2)], color)

    for x, y in ((86, 176), (102, 179), (309, 203), (330, 203), (39, 235),
                 (53, 235), (310, 235), (331, 235), (46, 263), (65, 263),
                 (304, 263), (327, 263), (421, 249), (436, 249)):
        draw.point((x, y), fill=rgb("mortar"))
        draw.point((x, y + 1), fill=rgb("weathered-slate"))

    # Low-profile grilles stay in the side lanes beyond the occupied floor.
    for x, y in ((48, 194), (445, 214)):
        fill(draw, [(x + 4, y), (x + 21, y), (x + 26, y + 9),
                    (x, y + 9)], "mortar")
        ink(draw, (x + 2, y + 9, x + 25, y + 9), "weathered-slate")
        for row in range(2, 8, 2):
            ink(draw, (x + 5, y + row, x + 20, y + row), "night-2")


def deck_wear(base, source):
    # Keep the generated paint wear where it can break up broad dark deck plates.
    area = (65, 172, 408, 270)
    width, height = area[2] - area[0], area[3] - area[1]
    worn = rgb("dusk-2")
    flat = rgb("slate")
    mask = Image.new("L", (width, height))
    mask.putdata([
        255 if original == worn and painted == flat else 0
        for original, painted in zip(source.crop(area).getdata(), base.crop(area).getdata())
    ])
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
    base.paste(rgb("weathered-slate"), area, mask)


def flat_panels(draw):
    # Each runtime wall sprite fits fully inside a flat face.
    block(draw, (88, 88, 178, 137), "mortar")
    block(draw, (92, 91, 177, 133), "weathered-slate")
    ink(draw, (92, 134, 177, 134), "iron")
    block(draw, (301, 90, 384, 137), "mortar")
    block(draw, (304, 93, 384, 133), "weathered-slate")
    ink(draw, (304, 134, 382, 134), "iron")
    fill(draw, [(385, 90), (430, 81), (430, 181), (394, 181), (385, 176)], "mortar")
    fill(draw, [(389, 93), (428, 87), (428, 177), (395, 177), (389, 174)], "dusk-2")
    ink(draw, [(390, 139), (420, 139), (427, 135)], "mortar")
    ink(draw, [(390, 140), (420, 140), (427, 136)], "dusk-3")
    for x, y in ((94, 130), (172, 130), (308, 95), (380, 97), (315, 130),
                 (422, 94), (422, 132), (416, 171), (425, 172)):
        ink(draw, (x, y, x + 1, y), "mortar")
        draw.point((x, y + 1), fill=rgb("dusk-3"))


def dais(draw):
    # Feet on y=151 remain above the lip, with rows two through four on the main deck.
    fill(draw, [(178, 102), (299, 102), (300, 123), (305, 149), (305, 155),
                (173, 155), (173, 149), (177, 123)], "mortar")
    fill(draw, [(179, 104), (298, 104), (299, 126), (304, 149),
                (174, 149), (178, 125)], "weathered-slate")
    fill(draw, [(181, 108), (295, 108), (298, 142), (300, 148),
                (177, 148), (180, 130)], "slate")
    ink(draw, [(229, 108), (228, 117), (228, 145)], "mortar")
    ink(draw, [(184, 130), (216, 130), (220, 131), (289, 131)], "mortar")
    block(draw, (174, 150, 304, 151), "weathered-slate")
    ink(draw, (178, 152, 301, 152), "night-1")
    for x0, x1 in ((181, 198), (225, 252), (280, 298)):
        ink(draw, (x0, 153, x1, 153), "rain-shadow")
    for x in (178, 287):
        for step in range(4):
            ink(draw, (x + 3 * step, 148, x + 3 * step + 2, 150), "dusk-2")
    for x in (199, 223, 254, 278):
        draw.point((x, 153), fill=rgb("washed-slate"))


def viewport(draw):
    # A few points of starlight, bright port labels, and cold sill reflections.
    for x, y in ((107, 34), (116, 39), (126, 29), (148, 33), (179, 30), (206, 26)):
        draw.point((x, y), fill=rgb("beige-2"))

    # Trace the atmospheric limb and pick out cities lost to the cluster cleanup.
    horizon = [(94, 62), (106, 58), (122, 54), (137, 50), (155, 46),
               (173, 42), (201, 38), (230, 34), (258, 32), (282, 30), (320, 30)]
    ink(draw, [(x, y - 1) for x, y in horizon], "orbital-blue")
    ink(draw, horizon, "rain-edge")
    ink(draw, [(94, 62), (155, 46), (173, 42), (201, 38)], "orbital-rim")
    ink(draw, [(317, 30), (334, 30), (358, 31), (374, 33), (391, 35), (402, 37)],
        "orbital-dawn")
    ink(draw, [(339, 30), (354, 30), (364, 31)], "amber-4")
    ink(draw, [(347, 29), (354, 29), (359, 30)], "beige-3")
    for x, y, width in ((131, 64, 1), (145, 61, 2), (152, 58, 1), (156, 56, 1),
                        (161, 58, 2), (172, 56, 2), (178, 53, 1), (162, 64, 2),
                        (149, 66, 2), (151, 72, 1), (159, 73, 1), (169, 68, 1),
                        (268, 62, 1), (275, 52, 1), (278, 48, 2), (286, 52, 2),
                        (287, 48, 1), (292, 49, 2), (297, 45, 2), (299, 53, 1),
                        (282, 57, 2), (304, 58, 1), (311, 61, 1), (321, 74, 2),
                        (339, 60, 1), (346, 63, 2), (363, 59, 1), (387, 66, 2)):
        ink(draw, (x, y, x + width - 1, y), "amber-3" if width > 1 else "skin-2")
    for left, right in ((184, 205), (283, 304)):
        block(draw, (left - 2, 84, right + 2, 88), "night-2")
        ink(draw, (left - 1, 85, right + 1, 85), "cyan-1")
        ink(draw, (left, 86, right, 86), "rain-edge")
    for left, right, y in ((130, 175, 82), (209, 278, 82), (306, 343, 82),
                           (123, 175, 89), (209, 278, 89), (320, 366, 89)):
        ink(draw, (left, y, right, y), "rain-shadow")


GLYPHS = {
    "'": (4, 4, 0, 0, 0),
    "A": (2, 5, 7, 5, 5),
    "C": (3, 4, 4, 4, 3),
    "D": (6, 5, 5, 5, 6),
    "E": (7, 4, 6, 4, 7),
    "K": (5, 5, 6, 5, 5),
    "L": (4, 4, 4, 4, 7),
    "O": (2, 5, 5, 5, 2),
    "R": (6, 5, 6, 5, 5),
    "S": (3, 4, 2, 1, 6),
    "T": (7, 2, 2, 2, 2),
    "W": (5, 5, 7, 7, 5),
    "Y": (5, 5, 2, 2, 2),
}


def lettering(draw, left, top, text, color):
    for index, letter in enumerate(text):
        for y, row in enumerate(GLYPHS[letter]):
            for x in range(3):
                if row & (4 >> x):
                    draw.point((left + index * 4 + x, top + y), fill=rgb(color))


def edge_details(draw):
    # Recessed return bay. Overpaint the source's duplicate calendar here.
    fill(draw, [(429, 105), (442, 106), (442, 138), (448, 151), (479, 166),
                (479, 189), (445, 182), (429, 174)], "mortar")
    fill(draw, [(443, 145), (479, 163), (479, 185), (446, 176), (434, 170)],
         "slate")
    ink(draw, [(445, 151), (479, 169)], "weathered-slate")
    ink(draw, [(448, 175), (479, 185)], "dusk-2")
    for x, color in ((432, "old-copper"), (435, "night-4"), (438, "rain-shadow")):
        cable = [(x, 102), (x, 149), (x + 3, 156), (x + 13, 161), (x + 23, 161)]
        ink(draw, [(xx - 1, yy) for xx, yy in cable], "night-1", 3)
        ink(draw, cable, color, 2)
    for y in (112, 132, 148):
        block(draw, (430, y, 440, y + 3), "cat-1")
        ink(draw, (431, y, 439, y), "weathered-slate")
        ink(draw, (433, y + 2, 437, y + 2), "dusk-2")
    block(draw, (455, 158, 467, 166), "iron")
    block(draw, (456, 159, 466, 164), "slate")
    ink(draw, (461, 161, 464, 161), "cyan-1")
    draw.point((458, 161), fill=rgb("amber-2"))

    # Velcro straps pin the mugs to the shelf even when the station drifts.
    block(draw, (442, 66, 479, 86), "wine-0")
    block(draw, (443, 67, 479, 69), "worn-leather")
    ink(draw, (444, 67, 479, 67), "skin-1")
    for x, body, lip in ((445, "skin-1", "beige-3"), (457, "wine-2", "wine-3"),
                         (469, "beige-1", "beige-2")):
        draw.rounded_rectangle((x + 5, 73, x + 10, 81), radius=2,
                               fill=rgb("cat-0"), outline=rgb(body))
        fill(draw, [(x, 72), (x + 7, 72), (x + 7, 82), (x + 5, 84),
                    (x + 2, 84), (x, 82)], body)
        ink(draw, (x + 1, 72, x + 6, 72), lip)
        ink(draw, (x + 1, 74, x + 1, 81), lip)
        ink(draw, (x, 79, x + 7, 79), "dusk-1", 2)
        ink(draw, (x + 2, 79, x + 4, 79), "dusk-3")
    ink(draw, (442, 85, 479, 85), "worn-leather")
    ink(draw, (442, 86, 479, 86), "iron")

    block(draw, (443, 91, 478, 113), "cat-1")
    block(draw, (444, 92, 477, 112), "old-copper")
    block(draw, (445, 93, 476, 111), "wine-0")
    lettering(draw, 447, 94, "WORLD'S", "skin-2")
    lettering(draw, 447, 100, "OKAYEST", "orbital-dawn")
    lettering(draw, 455, 106, "CEO", "skin-2")
    for x, y in ((453, 123), (461, 127), (449, 130), (468, 134), (461, 139)):
        ink(draw, (x, y, x + (1 if y % 2 else 0), y), "amber-2")
        draw.point((x, y + 1), fill=rgb("worn-leather"))

    # The low hatch belongs to the cat. The sill is cut into the door plate.
    block(draw, (27, 138, 45, 158), "iron")
    block(draw, (28, 139, 44, 155), "worn-leather")
    block(draw, (30, 141, 42, 155), "night-1")
    fill(draw, [(31, 142), (41, 142), (41, 149), (38, 152), (31, 152)],
         "mortar")
    ink(draw, (32, 144, 40, 144), "weathered-slate")
    ink(draw, (29, 156, 43, 156), "skin-1")
    draw.point((30, 140), fill=rgb("amber-2"))
    draw.point((42, 140), fill=rgb("amber-2"))
    fill(draw, [(13, 160), (64, 160), (59, 166), (8, 166)], "iron")
    for x in range(14, 55, 10):
        fill(draw, [(x + 3, 161), (x + 7, 161), (x + 3, 165), (x - 1, 165)],
             "worn-leather")
    for x, y in ((63, 115), (67, 123), (58, 133)):
        draw.point((x, y), fill=rgb("skin-2"))


def light_plate():
    """Use stepped light pools, with solid black as neutral screen input."""
    image = Image.new("RGBA", SIZE, (0, 0, 0, 255))
    pool = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(pool)

    for points, color, alpha in (
        ([(108, 83), (388, 83), (374, 91), (321, 96), (163, 96), (121, 92)],
         "orbital-rim", 33),
        ([(136, 84), (361, 84), (347, 91), (153, 91)], "cyan-2", 29),
        ([(181, 108), (294, 108), (307, 154), (332, 167),
          (310, 171), (172, 171), (155, 168), (173, 151)], "orbital-rim", 18),
        ([(185, 111), (289, 111), (300, 149), (309, 158), (289, 166),
          (190, 166), (172, 158)], "orbital-rim", 32),
        ([(183, 147), (295, 147), (299, 150), (180, 150)], "rain-edge", 36),
        ([(7, 164), (55, 160), (83, 165), (82, 175), (64, 184), (0, 181)],
         "amber-2", 26),
        ([(15, 163), (55, 162), (69, 167), (62, 172), (6, 173)], "amber-2", 24),
        ([(449, 187), (471, 189), (479, 194), (479, 207), (462, 206), (449, 199)],
         "amber-2", 20),
    ):
        draw.polygon(points, fill=(*rgb(color), alpha))

    for center_x, center_y, width, height, color, strengths in (
        (37, 58, 26, 17, "amber-3", (24, 42, 74)),
        (456, 57, 23, 18, "amber-3", (24, 40, 70)),
        (346, 241, 46, 18, "amber-2", (12, 25, 40)),
    ):
        for inset, alpha in enumerate(strengths):
            rx = width * (5 - inset) // 5
            ry = height * (5 - inset * 2) // 5
            draw.ellipse((center_x - rx, center_y - ry, center_x + rx, center_y + ry),
                         fill=(*rgb(color), alpha))
    for left, right in ((184, 205), (283, 304)):
        draw.line((left, 86, right, 86), fill=(*rgb("cyan-3"), 153))
    for x, y in ((35, 56), (454, 55)):
        draw.rectangle((x, y, x + 4, y + 1), fill=(*rgb("ivory"), 117))

    return Image.alpha_composite(image, pool).convert("RGB")


def foreground():
    """A cropped deck rail and soft storage case frame the extreme edges."""
    image = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(image)
    fill(draw, [(0, 228), (8, 232), (26, 253), (35, 257), (39, 268),
                (39, 269), (0, 269)], "cat-0")
    fill(draw, [(0, 231), (8, 234), (28, 255), (35, 259), (36, 262),
                (25, 261), (8, 241), (0, 238)], "slate")
    ink(draw, [(0, 230), (8, 233), (22, 248), (29, 253), (35, 257)], "dusk-2")
    block(draw, (6, 243, 11, 262), "cat-1")
    ink(draw, (10, 245, 10, 261), "slate")
    block(draw, (13, 253, 16, 266), "cat-1")
    ink(draw, (0, 264, 23, 264), "night-2", 2)

    fill(draw, [(441, 257), (449, 251), (464, 247), (479, 248),
                (479, 269), (441, 269)], "cat-0")
    fill(draw, [(443, 257), (452, 252), (466, 249), (479, 250), (479, 258),
                (463, 261), (447, 261)], "dusk-1")
    ink(draw, [(444, 257), (460, 259), (475, 255), (479, 255)], "dusk-2")
    fill(draw, [(454, 251), (458, 250), (470, 257), (468, 264),
                (464, 264), (464, 259)], "old-copper")
    ink(draw, (464, 261, 464, 265), "worn-leather")
    return image


def asset(path, frame=None):
    with Image.open(ASSETS / path) as image:
        rgba = image.convert("RGBA")
        return rgba.crop(frame) if frame else rgba


def previews(base, light, frame):
    lit = ImageChops.screen(base, light).convert("RGBA")
    preview = Image.alpha_composite(lit, frame)
    composite = lit.copy()
    station = asset("tiers/junior-dev/station.png")
    sheet = "tiers/junior-dev/sheet.png"
    # Real Junior slots in front. A few Junior stand-ins demonstrate depth and
    # headroom for the larger roster before their own art is available.
    for x, y, pose in ((180, 112, 2), (250, 112, 3), (92, 150, 4),
                       (196, 190, 5), (120, 226, 3), (170, 226, 2), (220, 226, 4)):
        composite.alpha_composite(station, (x, y))
        composite.alpha_composite(asset(sheet, (32 * pose, 0, 32 * (pose + 1), 48)),
                                  (x, y - 8))
    composite.alpha_composite(asset("founder/desk.png"), (312, 190))
    composite.alpha_composite(asset("founder/sheet.png", (0, 0, 32, 48)), (324, 206))
    composite.alpha_composite(asset("founder/cat.png", (0, 0, 24, 16)), (345, 190))
    composite.alpha_composite(frame)
    with Image.open(ART / "stages/guides/stage-5.png") as guide:
        composite.alpha_composite(guide.convert("RGBA"))
    for image, name in ((preview, "preview-3x.png"), (composite, "composite-3x.png")):
        image.resize(PREVIEW_SIZE, Image.Resampling.NEAREST).save(HERE / name)


def main():
    with Image.open(HERE / "source.png") as source:
        snapped = snap_native(source)
    base = snapped.copy()
    draw = ImageDraw.Draw(base)
    deck(draw)
    deck_wear(base, snapped)
    flat_panels(draw)
    dais(draw)
    viewport(draw)
    edge_details(draw)

    light = light_plate()
    frame = foreground()
    for image, name in ((base, "5.png"), (light, "5-light.png"), (frame, "5-fg.png")):
        image.save(ASSETS / "stages" / name)
    previews(base, light, frame)


if __name__ == "__main__":
    main()
