"""Rebuild the Coworking Space plates and 3× previews with Pillow."""

import runpy
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent
ART = HERE.parents[1]
ASSETS = ART.parent / "frontend/src/assets"
SIZE = (480, 270)
SCALE = 3
SEAM = 163
WALL = (92, 97, 393, SEAM)
X_GUIDES = ((0, 0), (280, 85), (1347, 393), (1672, 480))
Y_GUIDES = ((0, 0), (135, 37), (334, 97), (561, SEAM), (941, 270))
COLORS = runpy.run_path(ART / "palette.py")["PALETTE"]
COLORS |= {
    "wall-mauve": "#3d374e",
    "smoked-bronze": "#59434b",
    "neon-pink": "#e77b87",
    "plastic-leaf": "#365450",
}
C = {name: tuple(bytes.fromhex(code[1:])) for name, code in COLORS.items()}


def flat_palette():
    """Use the shared palette at native resolution without error diffusion."""
    colors = list(C.values())
    palette = Image.new("P", (1, 1))
    palette.putpalette([channel for rgb in colors for channel in rgb] + list(colors[0]) * (256 - len(colors)))
    return palette


def snap(source):
    source = source.convert("RGB")
    image = Image.new("RGB", SIZE)
    for (src_l, left), (src_r, right) in zip(X_GUIDES, X_GUIDES[1:]):
        for (src_t, top), (src_b, bottom) in zip(Y_GUIDES, Y_GUIDES[1:]):
            patch = source.resize((right - left, bottom - top), Image.Resampling.BOX,
                                  box=(src_l, src_t, src_r, src_b))
            image.paste(patch, (left, top))
    # Remove tiny source flecks before quantizing. The individually painted
    # fixture, skyline and rain highlights get to keep their single pixels.
    palette = flat_palette()
    cleaned = image.filter(ImageFilter.MedianFilter(3))
    # Rain and lit offices in the transom use thin connected clusters already.
    transom = (86, 40, 391, 92)
    cleaned.paste(image.crop(transom), transom[:2])
    return cleaned.quantize(palette=palette, dither=Image.Dither.NONE).convert("RGB")


LETTERS = {
    "A": ("01110", "10001", "10001", "11111", "10001", "10001", "10001"),
    "B": ("11110", "10001", "10001", "11110", "10001", "10001", "11110"),
    "C": ("01110", "10001", "10000", "10000", "10000", "10001", "01110"),
    "D": ("11110", "10001", "10001", "10001", "10001", "10001", "11110"),
    "E": ("11111", "10000", "10000", "11110", "10000", "10000", "11111"),
    "L": ("10000", "10000", "10000", "10000", "10000", "10000", "11111"),
    "O": ("01110", "10001", "10001", "10001", "10001", "10001", "01110"),
    "R": ("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
    "T": ("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
    " ": ("00000",) * 7,
}


def lettering(draw, text, x, y, color, spacing=2):
    for char in text:
        for row, pattern in enumerate(LETTERS[char]):
            for column, pixel in enumerate(pattern):
                if pixel == "1":
                    draw.point((x + column, y + row), fill=color)
        x += 5 + spacing


def paint_wall(draw):
    left, top, right, bottom = WALL
    draw.rectangle((left, top, right - 1, bottom - 1), fill=C["wall-mauve"])
    draw.rectangle((left, top, right - 1, top + 1), fill=C["mortar"])
    draw.line((left, top + 2, right - 1, top + 2), fill=C["slate"])
    draw.line((98, 103, 98, 154), fill=C["slate"])
    for x in (129, 204, 235):
        draw.line((x, 105, x, 154), fill=C["slate"])
    for x0, x1, y in ((102, 123, 148), (146, 191, 149), (208, 228, 147), (112, 127, 145)):
        draw.line((x0, y, x1, y), fill=C["concrete"])
        draw.line((x0 - 2, y + 1, x1 - 4, y + 1), fill=C["slate"])

    # Acoustic slats behind the neon, and flush concrete behind the game props.
    draw.rectangle((243, 101, 392, 155), fill=C["cat-2"])
    draw.rectangle((246, 103, 391, 154), fill=C["rust-shadow"])
    for x in range(248, 391, 8):
        draw.line((x, 105, x, 153), fill=C["smoked-bronze"])
        draw.line((x + 3, 105, x + 3, 153), fill=C["cat-1"])
    draw.line((246, 103, 391, 103), fill=C["concrete"])

    draw.rectangle((267, 117, 365, 139), fill=C["cat-1"])
    draw.rectangle((265, 115, 363, 136), fill=C["wine-0"], outline=C["old-copper"])
    draw.line((270, 117, 358, 117), fill=C["smoked-bronze"])
    for x in (269, 359):
        for y in (119, 132):
            draw.point((x, y), fill=C["skin-1"])
    lettering(draw, "COLLABORATE", 277, 123, C["wine-2"])
    lettering(draw, "COLLABORATE", 277, 122, C["neon-pink"])
    draw.line((363, 131, 370, 131), fill=C["cat-1"])
    draw.line((370, 131, 370, 152), fill=C["cat-1"])

    draw.rectangle((left, 156, right - 1, SEAM - 1), fill=C["iron"])
    draw.line((left, 156, right - 1, 156), fill=C["dusk-2"])
    draw.line((left, 160, right - 1, 160), fill=C["mortar"])


def paint_floor(draw):
    # Break up the edges of the source reflections with restrained sharp facets.
    for x, y, w, color in (
        (108, 169, 16, "night-4"), (200, 171, 34, "slate"),
        (106, 187, 15, "night-4"), (192, 184, 20, "night-4"),
        (259, 176, 21, "smoked-bronze"), (278, 184, 56, "smoked-bronze"),
        (299, 195, 23, "dusk-2"), (345, 192, 13, "smoked-bronze"),
        (312, 226, 26, "slate"), (349, 233, 33, "wall-mauve"),
        (44, 243, 24, "wall-mauve"), (248, 250, 37, "slate"),
        (408, 187, 13, "smoked-bronze"), (443, 208, 14, "smoked-bronze"),
    ):
        draw.polygon([(x, y), (x + w, y), (x + w + 2, y + 1), (x - 2, y + 1)], fill=C[color])
    for x0, x1 in ((85, 26), (236, 236), (393, 454)):
        draw.line((x0, SEAM + 4, x1, 269), fill=C["mortar"])
    for y in (189, 231):
        draw.line((0, y, 479, y), fill=C["mortar"])
    for x, y, width in ((60, 201, 8), (403, 216, 16), (307, 250, 10), (73, 257, 14)):
        draw.line((x, y, x + width, y), fill=C["weathered-slate"])


def paint_fixtures(draw):
    # A few longer drips survive the bright skyline under the dark mullions.
    for x, y, h in ((95, 48, 9), (132, 67, 7), (159, 51, 9), (182, 75, 9),
                    (222, 58, 14), (253, 72, 5), (271, 51, 8), (309, 75, 9),
                    (329, 52, 6), (359, 74, 7), (380, 48, 10)):
        draw.line((x, y, x - 3, y + h), fill=C["night-5"])
        draw.line((x, y, x - 1, y + 3), fill=C["rain-edge"])
    draw.line((93, 93, 388, 93), fill=C["night-1"])
    draw.line((105, 94, 174, 94), fill=C["rain-shadow"])
    draw.line((245, 94, 301, 94), fill=C["rain-shadow"])
    draw.line((337, 94, 375, 94), fill=C["night-4"])

    # Refit the brass pulls and their drip tray, all left of the camera lane.
    for x in (39, 51):
        draw.line((x, 108, x, 128), fill=C["amber-2"], width=2)
        draw.rectangle((x - 1, 106, x + 1, 112), fill=C["old-copper"])
        draw.line((x, 107, x, 110), fill=C["amber-4"])
        draw.line((x + 1, 116, x + 4, 116), fill=C["amber-3"])
        draw.point((x + 4, 117), fill=C["amber-2"])
    draw.line((32, 131, 57, 131), fill=C["amber-2"])
    draw.line((32, 132, 57, 132), fill=C["iron"])

    draw.line((27, 135, 81, 135), fill=C["old-copper"])
    for x in (45, 49):
        draw.line((x, 142, x, 149), fill=C["amber-0"], width=2)
        draw.line((x, 142, x, 146), fill=C["skin-1"])

    # Booth hardware and separate ready / occupied LEDs stay crisp in shadow.
    for x, handle_x, color in ((414, 402, "teal"), (451, 439, "red")):
        draw.rectangle((x - 4, 77, x + 4, 80), fill=C["cat-0"])
        draw.line((x - 2, 78, x + 2, 78), fill=C[color])
        draw.line((x - 1, 79, x + 1, 79), fill=C[color])
        draw.line((handle_x - 2, 118, handle_x, 118), fill=C["amber-3"])
        draw.line((handle_x, 119, handle_x, 132), fill=C["amber-2"])
        draw.line((handle_x - 2, 133, handle_x, 133), fill=C["amber-0"])

    # Plastic stems and leaf ribs share the same moulded silhouettes. Both
    # pots have a little exposed stock sticker still stuck to the glazed face.
    for x, side in ((14, 1), (473, -1)):
        draw.line((x, 143, x + side * 2, 126), fill=C["plastic-leaf"], width=2)
        for points in (
            [(0, 142), (4, 133), (13, 130), (16, 131), (10, 136), (4, 138)],
            [(2, 134), (-5, 130), (-11, 122), (-14, 121), (-11, 128), (-6, 133)],
            [(2, 131), (1, 121), (5, 116), (10, 115), (8, 122), (4, 127)],
        ):
            leaf = [(x + side * dx, y) for dx, y in points]
            draw.polygon(leaf, fill=C["plastic-leaf"])
            draw.line(leaf[:3], fill=C["beige-0"])
        draw.rectangle((x - 4, 141, x + 5, 142), fill=C["cat-2"])
        draw.rectangle((x - 3, 145, x, 149), fill=C["beige-1"])
        draw.line((x - 3, 147, x, 147), fill=C["beige-0"])


def lights():
    # The light texture uses alpha to modulate each palette hue for screen blend.
    # Opaque black outside the pools is the neutral screen-blend color.
    plate = Image.new("RGBA", SIZE, (0, 0, 0, 255))
    draw = ImageDraw.Draw(plate)
    for x, y, color, rings in (
        (146, 33, "amber-3", ((29, 9, 12), (22, 6, 20), (14, 3, 34))),
        (344, 33, "amber-3", ((29, 9, 12), (22, 6, 20), (14, 3, 34))),
        (54, 67, "amber-2", ((15, 17, 14), (12, 13, 26), (9, 9, 43))),
        (415, 90, "amber-2", ((13, 22, 11), (10, 17, 23), (8, 9, 38))),
        (453, 90, "amber-2", ((13, 22, 11), (10, 17, 23), (8, 9, 38))),
        (117, 174, "cyan-1", ((24, 9, 11), (19, 6, 20), (12, 4, 30))),
        (206, 178, "cyan-1", ((33, 13, 11), (23, 8, 21), (12, 4, 29))),
        (312, 186, "neon-pink", ((67, 16, 7), (47, 12, 11), (29, 6, 15))),
    ):
        for rx, ry, alpha in rings:
            draw.ellipse((x - rx, y - ry, x + rx, y + ry), fill=(*C[color], alpha))
    for x0, x1 in ((122, 176), (188, 231), (249, 315), (324, 380)):
        draw.rectangle((x0 - 3, 88, x1 + 2, 92), fill=(*C["cyan-2"], 9))
        draw.line((x0, 91, x1, 91), fill=(*C["cyan-2"], 17))
    draw.rounded_rectangle((267, 118, 361, 134), radius=3, fill=(*C["neon-pink"], 26))
    lettering(draw, "COLLABORATE", 277, 122, (*C["ivory"], 110))
    return plate


def foreground():
    plate = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(plate)
    draw.polygon([(0, 212), (6, 215), (6, 242), (28, 254), (28, 269), (0, 269)],
                 fill=C["cat-0"])
    draw.polygon([(0, 219), (4, 220), (4, 244), (24, 256), (24, 269), (0, 269)],
                 fill=C["cat-1"])
    draw.line([(0, 246), (24, 257), (24, 269)], fill=C["slate"])
    draw.line((0, 261, 14, 269), fill=C["cat-2"])
    draw.polygon([(456, 269), (455, 250), (473, 246), (479, 248), (479, 269)], fill=C["cat-0"])
    draw.line([(456, 251), (475, 248), (479, 250)], fill=C["smoked-bronze"])
    draw.line([(475, 248), (471, 230), (469, 215)], fill=C["cat-0"], width=3)
    for points in (
        [(472, 236), (459, 233), (451, 227), (460, 226), (467, 230)],
        [(471, 228), (472, 217), (479, 210), (479, 221)],
        [(469, 220), (459, 214), (454, 206), (463, 208), (468, 213)],
        [(475, 244), (477, 232), (479, 228), (479, 241)],
    ):
        draw.polygon(points, fill=C["cat-0"])
        draw.line(points[:2], fill=C["plastic-leaf"])
    return plate


def open_rgba(path):
    with Image.open(path) as image:
        return image.convert("RGBA")


def first_frame(path, width):
    sheet = open_rgba(path)
    return sheet.crop((0, 0, width, sheet.height))


def save_previews(base, light, frame):
    lit = Image.composite(ImageChops.screen(base, light.convert("RGB")), base, light.getchannel("A"))
    preview = lit.convert("RGBA")
    preview.alpha_composite(frame)
    composite = lit.convert("RGBA")
    shadow = open_rgba(ASSETS / "ui/shadow-desk.png")
    for name, left, top in (("junior-dev", 96, 176), ("intern", 110, 216)):
        folder = ASSETS / "tiers" / name
        station = open_rgba(folder / "station.png")
        character = first_frame(folder / "sheet.png", 32)
        for x in range(left, left + 150, 50):
            composite.alpha_composite(shadow, (x - 4, top + 36))
            composite.alpha_composite(station, (x, top))
            composite.alpha_composite(character, (x, top - 8))
    founder = ASSETS / "founder"
    composite.alpha_composite(shadow, (322, 228))
    composite.alpha_composite(open_rgba(founder / "desk.png"), (308, 168))
    composite.alpha_composite(first_frame(founder / "sheet.png", 32), (320, 184))
    composite.alpha_composite(first_frame(founder / "cat.png", 24), (341, 168))
    composite.alpha_composite(frame)
    composite.alpha_composite(open_rgba(ART / "stages/guides/stage-3.png"))
    for name, plate in (("preview-3x.png", preview), ("composite-3x.png", composite)):
        plate.resize(tuple(length * SCALE for length in SIZE), Image.Resampling.NEAREST).save(HERE / name)


def main():
    with Image.open(HERE / "source.png") as source:
        base = snap(source)
    draw = ImageDraw.Draw(base)
    paint_floor(draw)
    paint_wall(draw)
    paint_fixtures(draw)
    light = lights()
    frame = foreground()
    for name, plate in (("3.png", base), ("3-light.png", light), ("3-fg.png", frame)):
        plate.save(ASSETS / "stages" / name)
    save_previews(base, light, frame)


if __name__ == "__main__":
    main()
