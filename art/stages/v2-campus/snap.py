"""Rebuild the Tech Campus stage and its previews with Pillow."""

from pathlib import Path
from runpy import run_path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
ART = HERE.parents[1]
ASSETS = ART.parent / "frontend/src/assets"
SIZE = (480, 270)
FLOOR_Y = 138
CAMPUS_PALETTE = {
    "campus-shadow": "#383244",
    "campus-felt": "#39384e",
    "campus-glass": "#2b3958",
    "campus-coral": "#a2454f",
}
PALETTE = run_path(str(ART / "palette.py"))["PALETTE"] | CAMPUS_PALETTE

# Source coordinate and destination coordinate pairs, shared by adjacent panels.
X_GUIDES = ((0, 0), (328, 92), (1000, 288), (1306, 385), (1672, 480))
Y_GUIDES = ((0, 0), (95, 25), (310, 71), (397, 90), (580, FLOOR_Y),
            (623, 153), (941, 270))


def align(source, x_guides, y_guides):
    for (sx0, x0), (sx1, x1) in zip(x_guides, x_guides[1:]):
        for (sy0, y0), (sy1, y1) in zip(y_guides, y_guides[1:]):
            # BOX integrates a whole native pixel while keeping the panel edges exact.
            patch = source.resize(
                (x1 - x0, y1 - y0), Image.Resampling.BOX,
                box=(sx0, sy0, sx1, sy1),
            )
            yield (x0, y0), patch


def snap():
    with Image.open(HERE / "source.png") as source_file:
        source = source_file.convert("RGB")
    aligned = Image.new("RGB", SIZE)
    for position, patch in align(source, X_GUIDES, Y_GUIDES):
        aligned.paste(patch, position)

    # Move the access entrance and beanbag into the rightmost bay.
    access_x = ((1306, 414), (1355, 431), (1540, 462), (1672, 480))
    for position, patch in align(source, access_x, Y_GUIDES[2:-1]):
        aligned.paste(patch, position)

    ink = Image.new("P", (1, 1))
    entries = bytes.fromhex("".join(color[1:] for color in PALETTE.values()))
    ink.putpalette(entries + entries[:3] * (256 - len(PALETTE)))
    # Suppress isolated source flecks before mapping to solid swatches.
    return aligned.filter(ImageFilter.MedianFilter(3)).quantize(
        palette=ink, dither=Image.Dither.NONE,
    ).convert("RGB")


def paint(image):
    c = PALETTE
    paint_carpet(image)
    draw = ImageDraw.Draw(image)

    # Continuous acoustic panel, without seams in any runtime wall-prop box.
    draw.rectangle((93, 94, 413, 137), fill=c["campus-shadow"])
    draw.rectangle((90, 134, 413, 137), fill=c["iron"])
    draw.line((92, 134, 412, 134), fill=c["dusk-2"])
    draw.line((94, 136, 410, 136), fill=c["slate"])
    for x in (120, 184, 205, 277):
        draw.line((x, 96, x, 132), fill=c["mortar"])
        draw.line((x + 1, 96, x + 1, 132), fill=c["dusk-2"])

    # Oiled veneer and a dark air return under the window bank.
    draw.rectangle((288, 94, 413, 133), fill=c["campus-shadow"])
    draw.rectangle((289, 96, 411, 98), fill=c["dusk-2"])
    draw.line((290, 96, 411, 96), fill=c["concrete"])
    for x in (290, 331, 372, 412):
        draw.line((x, 99, x, 133), fill=c["mortar"])
        draw.line((x + 1, 99, x + 1, 132), fill=c["dusk-2"])
    draw.rectangle((304, 123, 399, 129), fill=c["iron"])
    draw.line((304, 122, 399, 122), fill=c["dusk-2"])
    for x in range(307, 399, 3):
        draw.line((x, 124, x, 127), fill=c["slate"])
    draw.line((305, 129, 398, 129), fill=c["dusk-2"])

    # Mitered frame and inlaid brass lettering for the company's only visible slogan.
    draw.rectangle((298, 74, 380, 90), fill=c["iron"])
    draw.rectangle((299, 74, 379, 89), fill=c["old-copper"])
    draw.rectangle((300, 75, 378, 88), fill=c["campus-shadow"])
    draw.line((301, 87, 377, 87), fill=c["dusk-2"])
    for x in (301, 376):
        draw.point((x, 77), fill=c["skin-1"])
    for x in (307, 313):
        draw.polygon([(x, 84), (x + 4, 77), (x + 7, 77), (x + 3, 84)],
                     fill=c["old-copper"])
    letter(draw, "BE BOLD", (326, 79))

    paint_glass(draw)
    paint_play_area(draw)

    # Paint the access panels back on the three doors after snapping.
    for x, y in ((132, 56), (273, 56), (457, 112)):
        draw.rectangle((x - 1, y - 1, x + 4, y + 7), fill=c["night-0"])
        draw.rectangle((x, y, x + 3, y + 6), fill=c["slate"])
        draw.rectangle((x, y + 1, x + 2, y + 3), fill=c["cyan-1"])
        draw.line((x + 1, y + 1, x + 2, y + 1), fill=c["cyan-3"])
        draw.point((x + 1, y + 5), fill=c["cyan-2"])

    # Small connections make the safety rail read as glass and steel at 1×.
    for x in (97, 111, 202, 237, 269):
        draw.line((x, 73, x, 79), fill=c["skin-1"])
        draw.line((x + 1, 77, x + 1, 79), fill=c["old-copper"])
        draw.point((x, 72), fill=c["skin-2"])

    # A cool running board across the back of the walkable floor.
    draw.line((92, FLOOR_Y, 413, FLOOR_Y), fill=c["mortar"])
    draw.line((96, 140, 410, 140), fill=c["campus-felt"])


def paint_play_area(draw):
    c = PALETTE
    # Clusters along the near edge of the pit. A single upper pixel is the
    # plastic highlight, with the floor of the slide still visible behind them.
    for x, y, body, highlight in (
        (33, 131, "cyan-1", "cyan-2"), (39, 129, "amber-2", "amber-3"),
        (44, 132, "campus-coral", "wine-3"), (47, 129, "cyan-1", "cyan-2"),
        (53, 132, "amber-2", "amber-3"), (57, 128, "wine-2", "wine-3"),
        (61, 132, "cyan-1", "cyan-2"), (65, 130, "amber-2", "amber-4"),
        (70, 132, "campus-coral", "wine-3"), (76, 131, "amber-2", "amber-3"),
    ):
        draw.rectangle((x, y, x + 3, y + 2), fill=c[body])
        draw.line((x + 1, y - 1, x + 2, y - 1), fill=c[body])
        draw.point((x + 1, y), fill=c[highlight])
    draw.line([(38, 135), (71, 135), (82, 132)], fill=c["skin-1"])
    draw.line([(10, 138), (20, 141), (25, 140), (29, 143)], fill=c["dusk-1"])
    draw.line([(8, 144), (14, 146), (28, 146), (33, 143)], fill=c["dusk-2"])


def paint_carpet(image):
    # Retile the floor with solid facets and a staggered repeat. Keep the
    # source pixels right beneath the ball pit, door and beanbags.
    carpet = Image.new("RGB", SIZE, PALETTE["slate"])
    draw = ImageDraw.Draw(carpet)
    rows = ((138, 43), (149, 49), (163, 57), (181, 68),
            (204, 81), (234, 97), (270, 116))
    lit_columns = ((-4, 0, 2), (-3, 1, 3), (-4, -2, 0, 3),
                   (-3, -1, 2), (-2, 0, 2), (-2, 1))
    for row, ((top, small), (bottom, large)) in enumerate(zip(rows, rows[1:])):
        for column in range(-7, 7):
            offset = column + (0.5 if row % 2 else 0)
            left_top = int(239 + offset * small)
            right_top = left_top + small
            left_bottom = int(239 + offset * large)
            right_bottom = left_bottom + large
            color = "campus-felt" if column in lit_columns[row] else "slate"
            draw.polygon([(left_top, top), (right_top - 1, top),
                          (right_bottom - 1, bottom), (left_bottom, bottom)],
                         fill=PALETTE[color])
    for x, y, width in ((94, 143, 44), (172, 144, 36), (274, 143, 29),
                        (345, 145, 39), (15, 160, 13), (425, 160, 31)):
        draw.line((x, y, x + width, y), fill=PALETTE["weathered-slate"])
    mask = Image.new("L", SIZE)
    coverage = ImageDraw.Draw(mask)
    coverage.rectangle((90, FLOOR_Y, 412, 152), fill=255)
    coverage.rectangle((0, 153, 479, 269), fill=255)
    image.paste(carpet, mask=mask)


def paint_glass(draw):
    c = PALETTE

    # Rain in front of the car park. Short vertical clusters sit over broad glass.
    for x, y, length in ((295, 35, 7), (302, 42, 5), (306, 33, 5), (310, 51, 4),
                         (321, 32, 6), (326, 45, 7), (332, 37, 5), (340, 32, 4),
                         (347, 42, 4), (355, 37, 6), (368, 33, 4), (373, 46, 5),
                         (389, 34, 6), (394, 44, 5), (401, 33, 4), (416, 36, 7),
                         (426, 45, 6), (435, 33, 5), (448, 36, 5), (468, 33, 6)):
        draw.line((x, y, x, y + length), fill=c["night-4"])
        draw.line((x, y + 1, x, y + 2), fill=c["night-5"])
    for x in (314, 403, 460):
        draw.line((x, 45, x, 62), fill=c["skin-1"])
        draw.line((x - 2, 43, x + 2, 43), fill=c["amber-3"])
        draw.line((x - 1, 43, x + 1, 43), fill=c["amber-4"])
        for y, left, right in ((63, -9, 5), (65, -3, 8), (67, -6, 1)):
            draw.line((x + left, y, x + right, y), fill=c["amber-1"])
        draw.line((x - 2, 65, x + 3, 65), fill=c["amber-2"])
    for x in (337, 421):
        draw.line((x, 62, x + 19, 62), fill=c["night-0"])
        draw.line((x + 4, 58, x + 14, 58), fill=c["night-5"])
        draw.line((x + 1, 60, x + 5, 60), fill=c["night-4"])
        draw.line((x + 17, 61, x + 18, 61), fill=c["amber-1"])
    draw.line((291, 70, 382, 70), fill=c["campus-glass"])
    for left, right in ((57, 91), (204, 233)):
        draw.line((left + 1, 46, right - 1, 46), fill=c["amber-1"])
        draw.line((left, 45, right, 45), fill=c["amber-2"])
    # Thin joinery makes the far-right doors legible despite the compressed bay.
    draw.line((437, 99, 437, 136), fill=c["iron"])
    draw.line((439, 99, 452, 99), fill=c["old-copper"])
    draw.line((446, 102, 446, 136), fill=c["iron"])
    draw.line((443, 110, 443, 118), fill=c["skin-1"])
    draw.line((448, 110, 448, 118), fill=c["skin-1"])


GLYPHS = {
    "B": ("110", "101", "110", "101", "110"),
    "D": ("110", "101", "101", "101", "110"),
    "E": ("111", "100", "110", "100", "111"),
    "L": ("100", "100", "100", "100", "111"),
    "O": ("010", "101", "101", "101", "010"),
}


def letter(draw, message, position):
    x, y = position
    for glyph in message:
        for row, pixels in enumerate(GLYPHS.get(glyph, ())):
            for column, pixel in enumerate(pixels):
                if pixel == "1":
                    draw.point((x + column, y + row), fill=PALETTE["paper-shadow"])
        x += 5


def lights():
    light = Image.new("RGB", SIZE)
    draw = ImageDraw.Draw(light)

    # Glazing catch, exterior lamp heads and horizontal ripples in the car park.
    for left, right in ((292, 381), (385, 444), (448, 479)):
        draw.rectangle((left, 31, right, 69), fill=(3, 9, 15))
        draw.line((left, 69, right, 69), fill=(5, 18, 25))
    for x, y in ((314, 43), (403, 43), (460, 43)):
        draw.rectangle((x - 3, y - 2, x + 3, y + 3), fill=(27, 13, 3))
        draw.line((x - 2, y, x + 2, y), fill=(98, 56, 14))
        draw.line((x - 4, 64, x + 4, 64), fill=(36, 18, 7))
        draw.line((x - 2, 67, x + 5, 67), fill=(24, 12, 5))

    # Cool, broken lines just below the windows, on the carpet behind the hires.
    for x, y, width in ((292, 141, 40), (339, 143, 22), (370, 141, 31),
                        (307, 145, 24), (386, 145, 21)):
        draw.line((x, y, x + width, y), fill=(4, 10, 16))

    # Stepped amber falloff over each practical and its ceiling socket.
    for left, right in ((43, 85), (214, 258), (398, 438)):
        draw.rectangle((left - 3, 22, right + 3, 28), fill=(15, 7, 4))
        draw.rectangle((left, 23, right, 26), fill=(40, 19, 6))
        draw.line((left + 2, 24, right - 2, 24), fill=(94, 50, 15))
    for x in (53, 129, 202, 268):
        draw.polygon([(x - 4, 91), (x + 4, 91), (x + 7, 93), (x - 7, 93)],
                     fill=(18, 8, 3))
        draw.line((x - 2, 91, x + 2, 91), fill=(50, 26, 7))

    # The access vestibule ends in a small pool fixed to its threshold.
    draw.polygon([(433, 135), (460, 135), (470, 151), (427, 151)], fill=(17, 8, 3))
    draw.polygon([(436, 136), (458, 136), (463, 144), (433, 144)], fill=(34, 16, 4))
    draw.line((437, 139, 460, 139), fill=(54, 28, 9))
    return light


def foreground():
    image = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(image)
    c = PALETTE

    # Cropped bench corner and the overhanging leaves of a nearer planter.
    draw.polygon([(0, 246), (19, 246), (37, 257), (37, 269), (0, 269)],
                 fill=c["cat-0"])
    draw.polygon([(0, 247), (18, 247), (33, 256), (25, 259), (0, 258)],
                 fill=c["campus-shadow"])
    draw.line([(0, 247), (18, 247), (33, 256)], fill=c["dusk-2"])
    draw.line((0, 259, 24, 260), fill=c["mortar"])
    draw.polygon([(470, 245), (479, 238), (479, 269), (457, 269), (457, 253)],
                 fill=c["cat-0"])
    draw.polygon([(457, 253), (470, 245), (479, 243), (479, 250), (469, 255)],
                 fill=c["slate"])
    draw.line((469, 257, 469, 269), fill=c["night-1"])
    draw.polygon([(477, 250), (467, 232), (457, 226), (449, 227),
                  (459, 233), (468, 236), (476, 253)], fill=c["night-0"])
    draw.line([(452, 227), (463, 230), (469, 236)], fill=c["campus-glass"])
    draw.polygon([(476, 252), (474, 233), (479, 220), (479, 248)],
                 fill=c["night-1"])
    return image


def asset(path, frame=None):
    with Image.open(ASSETS / path) as file:
        sprite = file.convert("RGBA")
    return sprite if frame is None else sprite.crop((0, 0, *frame))


def save_preview(name, plate):
    plate.resize((SIZE[0] * 3, SIZE[1] * 3), Image.Resampling.NEAREST).save(HERE / name)


def previews(base, light, fg):
    room = ImageChops.screen(base, light).convert("RGBA")
    preview = room.copy()
    preview.alpha_composite(fg)
    save_preview("preview-3x.png", preview)

    composite = room.copy()
    for tier, positions, y in (("junior-dev", (92, 142), 190),
                               ("intern", (120, 170, 220), 226)):
        station = asset(f"tiers/{tier}/station.png")
        person = asset(f"tiers/{tier}/sheet.png", (32, 48))
        for x in positions:
            composite.alpha_composite(station, (x, y))
            composite.alpha_composite(person, (x, y - 8))
    composite.alpha_composite(asset("founder/desk.png"), (312, 186))
    composite.alpha_composite(asset("founder/sheet.png", (32, 48)), (324, 202))
    composite.alpha_composite(asset("founder/cat.png", (24, 16)), (345, 186))
    composite.alpha_composite(fg)
    with Image.open(ART / "stages/guides/stage-4.png") as guide:
        composite.alpha_composite(guide.convert("RGBA"))
    save_preview("composite-3x.png", composite)


def main():
    base = snap()
    paint(base)
    light, fg = lights(), foreground()
    previews(base, light, fg)
    for name, plate in (("4.png", base), ("4-light.png", light), ("4-fg.png", fg)):
        plate.save(ASSETS / "stages" / name, optimize=True)


if __name__ == "__main__":
    main()
