"""Align the stage plates and produce the in-game PNGs and 3× previews."""

import argparse
from collections import Counter
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

STAGES = Path(__file__).resolve().parent
ASSETS = STAGES.parents[1] / "frontend/src/assets/stages"
V2 = STAGES / "v2"
SIZE = (480, 270)

# Stage 2 retains its original registration so its stations stay aligned.
GARAGE_GUIDES = (
    ((0, 0), (1465, 441), (1672, 480)),
    ((0, 0), (313, 123), (674, 190), (941, 270)),
)

# Added hues cover the neutral masonry and warm textiles between the
# existing character palette's more saturated colors.
BASEMENT_COLORS = {
    "iron": (26, 27, 44),
    "mortar": (36, 39, 59),
    "slate": (47, 50, 73),
    "weathered-slate": (61, 63, 90),
    "washed-slate": (79, 79, 104),
    "concrete": (87, 79, 96),
    "plaster": (111, 97, 110),
    "dry-plaster": (134, 115, 125),
    "paper-shadow": (160, 132, 130),
    "rust-shadow": (65, 38, 43),
    "old-copper": (101, 60, 56),
    "worn-leather": (125, 79, 65),
}

BASEMENT_GUIDES = (
    ((0, 0), (1672, 480)),
    ((0, 0), (515, 138), (658, 178), (715, 197), (896, 254), (941, 270)),
)
WINDOW_BOX = (73, 65, 152, 98)
STRING_BULBS = (
    (102, 40), (120, 46), (145, 51), (173, 52), (198, 48),
    (224, 39), (262, 52), (282, 57), (317, 60), (352, 59),
    (377, 54), (394, 48), (406, 41),
)


def read_palette():
    colors = {}
    for line in (STAGES.parent / "palette.gpl").read_text().splitlines():
        fields = line.split()
        if len(fields) == 4 and all(field.isdecimal() for field in fields[:3]):
            colors[fields[3]] = tuple(map(int, fields[:3]))

    return colors


def align(image, x_guides, y_guides, scale=1):
    aligned = Image.new("RGB", tuple(dimension * scale for dimension in SIZE))
    for (x0, left), (x1, right) in zip(x_guides, x_guides[1:]):
        for (y0, top), (y1, bottom) in zip(y_guides, y_guides[1:]):
            tile = image.resize(
                ((right - left) * scale, (bottom - top) * scale),
                Image.Resampling.BOX,
                box=(x0, y0, x1, y1),
            )
            aligned.paste(tile, (left * scale, top * scale))
    return aligned


def snap(image, colors):
    palette = tuple(colors.values())

    @lru_cache(maxsize=None)
    def nearest(pixel):
        red, green, blue = pixel
        return min(
            palette,
            key=lambda color: (red - color[0]) ** 2
            + (green - color[1]) ** 2
            + (blue - color[2]) ** 2,
        )

    result = Image.new("RGB", image.size)
    result.putdata([nearest(pixel) for pixel in image.getdata()])
    return result


def snap_clusters(image, colors):
    """Vote on 3×3 palette samples instead of inventing an edge color."""
    palette = Image.new("P", (1, 1))
    entries = [channel for color in colors.values() for channel in color]
    palette.putpalette(entries + list(entries[:3]) * (256 - len(colors)))
    indexed = image.quantize(palette=palette, dither=Image.Dither.NONE)
    pixels = indexed.load()
    reduced = Image.new("P", SIZE)
    reduced.putpalette(palette.getpalette())
    result = reduced.load()
    for y in range(SIZE[1]):
        for x in range(SIZE[0]):
            samples = Counter(
                pixels[3 * x + dx, 3 * y + dy]
                for dy in range(3)
                for dx in range(3)
            )
            center = pixels[3 * x + 1, 3 * y + 1]
            result[x, y] = max(samples, key=lambda index: (samples[index], index == center))

    # Mend isolated flecks while preserving 1px rules and highlights on edges.
    clean = reduced.copy()
    target = clean.load()
    for y in range(1, SIZE[1] - 1):
        for x in range(1, SIZE[0] - 1):
            adjacent = Counter(
                result[x + dx, y + dy]
                for dy in (-1, 0, 1)
                for dx in (-1, 0, 1)
                if dx or dy
            )
            if result[x, y] not in adjacent:
                (neighbor, count), = adjacent.most_common(1)
                if count >= 6:
                    target[x, y] = neighbor
    return clean.convert("RGB")


def build_garage(colors):
    with Image.open(STAGES / "2-raw.png") as raw:
        aligned = align(raw.convert("RGB"), *GARAGE_GUIDES)
    # Median filtering keeps the legacy shutter treatment.
    final = snap(aligned.filter(ImageFilter.MedianFilter(3)), colors)
    draw = ImageDraw.Draw(final)
    for y in range(130, 188, 7):
        draw.line((280, y, 425, y), fill=colors["night-1"])
        draw.line((280, y + 1, 424, y + 1), fill=colors["night-3"])
    draw.line((0, 189, 440, 189), fill=colors["night-1"])
    streaks = ((67, 92, 8), (75, 103, 9), (84, 89, 6), (94, 97, 11),
               (102, 91, 8), (114, 92, 10), (128, 109, 6), (136, 89, 7),
               (145, 98, 9), (154, 90, 6))
    for x, y, length in streaks:
        draw.line((x, y, x, y + length - 1), fill=colors["night-5"])
    final.save(ASSETS / "2.png")
    final.resize((1440, 810), Image.Resampling.NEAREST).save(STAGES / "2-preview.png")


def grade_basement(image):
    """Cool the concrete and leave the textiles, brick and copper warm."""
    image = image.filter(ImageFilter.GaussianBlur(1.45))
    grade_out_bulb_halos(image)
    soft_floor = image.filter(ImageFilter.GaussianBlur(3.2)).load()
    pixels = image.load()
    for y in range(image.height):
        on_floor = y >= 180 * 3
        # Footprint of the rug, with the approach left as cooler concrete.
        spread = max(0, y / 3 - 196) * 0.58
        for x in range(image.width):
            red, green, blue = pixels[x, y]
            rug = 196 * 3 <= y <= 255 * 3 and 160 - spread <= x / 3 <= 310 + spread * 0.6
            food = 55 * 3 <= x <= 108 * 3 and y < 192 * 3
            if on_floor and not rug and not food:
                red, green, blue = soft_floor[x, y]
                # Settle the patch texture into one blue ramp, with a little
                # reflected warmth retained in the central floor.
                value = (red * 2 + green * 5 + blue) / 8
                pixels[x, y] = (
                    max(0, round(value - 1)),
                    min(255, round(value + 1)),
                    min(255, round(value + 17)),
                )
            else:
                neutral = min(1, max(0, (blue - red + 19) / 27))
                midtone = min(1, max(0, (143 - red) / 94), red / 19)
                strength = neutral * midtone
                pixels[x, y] = (
                    max(0, round(red - 12 * strength)),
                    max(0, round(green - 2 * strength)),
                    min(255, round(blue + 9 * strength)),
                )
    return image


def grade_out_bulb_halos(image):
    """Keep the bulbs, cooling the baked halos before adding new light."""
    pixels = image.load()
    for cx, cy in STRING_BULBS:
        for y in range(3 * (cy - 12), 3 * (cy + 13)):
            for x in range(3 * (cx - 12), 3 * (cx + 13)):
                radius = ((x / 3 - cx) ** 2 + (y / 3 - cy) ** 2) ** 0.5
                red, green, blue = pixels[x, y]
                if 2.5 < radius < 12 and red < 162 and red > blue:
                    fade = min(1, (radius - 2.5) / 2, (12 - radius) / 5)
                    warmth = (red - blue) * fade
                    pixels[x, y] = (
                        round(red - 0.75 * warmth),
                        round(green - 0.10 * warmth),
                        round(blue + 0.26 * warmth),
                    )


def redraw_whiteboard(draw, colors):
    draw.polygon(
        [(183, 79), (269, 79), (269, 117), (266, 119), (181, 119), (181, 81)],
        fill=colors["dry-plaster"],
    )
    draw.line((182, 82, 182, 116), fill=colors["plaster"])
    draw.line((184, 118, 266, 118), fill=colors["plaster"])
    draw.line((187, 80, 258, 80), fill=colors["paper-shadow"])
    ink = colors["concrete"]
    draw.fontmode = "1"
    draw.text((190, 80), "LAUNCH PLAN", fill=colors["wine-0"])
    draw.line((190, 91, 256, 91), fill=colors["old-copper"])
    # Tiny charts and the founder's first attempt at a deploy diagram.
    draw.line([(190, 96), (190, 110), (211, 110)], fill=ink)
    for left, top in ((193, 105), (198, 102), (203, 98)):
        draw.rectangle((left, top, left + 2, 109), fill=ink)
    draw.line([(213, 103), (219, 103), (217, 101)], fill=ink)
    draw.point((217, 105), fill=ink)
    draw.rectangle((222, 99, 232, 106), outline=ink)
    draw.line([(232, 102), (238, 102), (238, 97), (243, 97)], fill=ink)
    draw.line([(238, 102), (238, 108), (243, 108)], fill=ink)
    draw.rectangle((243, 94, 253, 100), outline=ink)
    draw.rectangle((243, 105, 255, 111), outline=ink)
    draw.line([(247, 108), (249, 110), (254, 105)], fill=colors["wine-1"])
    for x, y, fill in ((182, 77, "skin-1"), (264, 99, "skin-1"),
                       (229, 115, "worn-leather")):
        draw.rectangle((x + 1, y + 1, x + 8, y + 8), fill=ink)
        draw.rectangle((x, y, x + 7, y + 7), fill=colors[fill])
        draw.line((x + 1, y + 2, x + 5, y + 2), fill=ink)
        draw.line((x + 1, y + 4, x + 4, y + 4), fill=ink)


def finish_basement_v2(image, colors):
    draw = ImageDraw.Draw(image)
    # A few deliberate hard edges where the source loses the finest details.
    draw.line((73, 101, 151, 101), fill=colors["night-4"])
    draw.line((73, 102, 151, 102), fill=colors["night-1"])
    draw.line((94, 67, 94, 96), fill=colors["weathered-slate"])
    draw.line((94, 70, 94, 82), fill=colors["night-5"])
    for x, y, length in ((76, 68, 8), (81, 85, 4), (89, 70, 10), (99, 74, 6),
                         (104, 87, 7), (112, 66, 5), (118, 80, 8), (123, 69, 7),
                         (130, 88, 6), (141, 77, 9), (147, 67, 5)):
        draw.line((x, y, x, y + length - 1), fill=colors["night-5"])
        draw.point((x, y + length - 1), fill=colors["washed-slate"])
    redraw_whiteboard(draw, colors)

    # Router face at the high work shelf and tiny status lamps.
    draw.rectangle((219, 134, 242, 137), fill=colors["iron"])
    draw.line((221, 135, 228, 135), fill=colors["night-4"])
    draw.point((235, 135), fill=colors["cyan-2"])
    draw.point((239, 135), fill=colors["amber-3"])

    # Copper catches on the washer controls, shelf spines and stove pipes.
    draw.arc((18, 137, 44, 166), 129, 264, fill=colors["skin-1"])
    draw.arc((19, 139, 42, 164), 301, 73, fill=colors["concrete"])
    draw.line((14, 130, 24, 130), fill=colors["plaster"])
    draw.line((39, 128, 49, 128), fill=colors["old-copper"])
    draw.point((46, 131), fill=colors["cyan-1"])
    for x, y, length in ((344, 103, 8), (350, 103, 9), (353, 104, 7),
                         (345, 123, 8), (348, 124, 7), (358, 146, 7)):
        draw.line((x, y, x, y + length), fill=colors["plaster"])
        draw.line((x, y + 2, x + 1, y + 2), fill=colors["worn-leather"])
    for x, y in ((78, 23), (151, 23), (303, 23), (414, 22)):
        draw.line((x, y, x, y + 6), fill=colors["plaster"])
        draw.point((x, y + 2), fill=colors["old-copper"])

    # Cardboard seams pull the cartons out of the wash of floor color.
    draw.line([(57, 171), (71, 174), (91, 171)], fill=colors["worn-leather"])
    draw.line([(56, 178), (72, 182), (91, 180)], fill=colors["rust-shadow"])
    draw.line([(56, 184), (72, 188), (91, 186)], fill=colors["rust-shadow"])
    draw.line([(67, 168), (75, 167), (80, 169), (74, 172), (67, 170), (67, 168)],
              fill=colors["old-copper"])

    # A few pale scuffs and paired crack edges on the open concrete.
    for crack in (
        [(48, 183), (45, 191), (33, 194), (30, 200), (15, 204)],
        [(51, 237), (63, 237), (72, 245), (89, 245), (105, 261)],
        [(388, 179), (395, 185), (415, 191), (420, 198), (444, 203),
         (448, 212), (465, 215), (472, 222)],
    ):
        draw.line([(x, y + 1) for x, y in crack], fill=colors["weathered-slate"])
        draw.line(crack, fill=colors["mortar"])
    for x, y, width in ((112, 193, 8), (118, 198, 22), (111, 200, 5),
                        (130, 205, 14), (115, 208, 11), (124, 214, 4)):
        draw.line((x, y, x + width, y), fill=colors["night-4"])

    # Contact shadows beneath the chair, two desk legs, and cat cushion.
    # These thin shapes sit in the weave and ground the independent sprites.
    for box in ((203, 234, 213, 237), (218, 233, 244, 236),
                (255, 234, 265, 237), (263, 235, 281, 237)):
        draw.ellipse(box, fill=colors["wine-0"])


def basement_light():
    # Elliptical falloffs with deliberately different shapes for glass,
    # a down-facing shade, and reflected light along the floor.
    warm = (240, 151, 73)
    cool = (77, 173, 229)
    crt = (55, 202, 185)
    lights = [
        (112, 83, 68, 39, 0.13, cool),
        (114, 105, 61, 31, 0.08, cool),
        (129, 205, 61, 23, 0.11, cool),
        (134, 206, 23, 14, 0.058, warm),
        (221, 169, 52, 33, 0.14, warm),
        (219, 193, 42, 37, 0.19, warm),
        (218, 218, 59, 41, 0.23, warm),
        (217, 239, 61, 18, 0.15, warm),
        (256, 176, 46, 28, 0.08, crt),
        (243, 198, 36, 31, 0.19, crt),
        (257, 210, 47, 35, 0.09, crt),
        (261, 232, 52, 16, 0.10, crt),
    ]
    for x, y in STRING_BULBS:
        lights.append((x, y + 4, 16, 20, 0.19, warm))

    # Accumulate how much each light screens each RGB channel. Store as a
    # single RGBA plate with alpha stepped on the native pixel grid.
    image = Image.new("RGBA", SIZE)
    field = [[1.0, 1.0, 1.0] for _ in range(SIZE[0] * SIZE[1])]
    for cx, cy, rx, ry, strength, hue in lights:
        for y in range(max(cy - ry, 0), min(cy + ry + 1, SIZE[1])):
            for x in range(max(cx - rx, 0), min(cx + rx + 1, SIZE[0])):
                distance = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
                if distance < 1:
                    amount = strength * (1 - distance) ** 2
                    channels = field[y * SIZE[0] + x]
                    for i, value in enumerate(hue):
                        channels[i] *= 1 - amount * value / 255
    pixels = []
    for point in field:
        energy = [1 - channel for channel in point]
        peak = max(energy)
        alpha = min(255, 4 * round(peak * 255 / 4))
        if not alpha:
            pixels.append((0, 0, 0, 0))
        else:
            pixels.append((*[round(255 * amount / peak) for amount in energy], alpha))
    image.putdata(pixels)
    return image


def basement_rain(colors):
    left, top, right, bottom = WINDOW_BOX
    width, height = right - left, bottom - top
    strip = Image.new("RGBA", (width * 4, height))
    streaks = (
        (3, 1, 5), (7, 12, 4), (13, 22, 7), (17, 5, 5),
        (24, 14, 5), (29, 1, 6), (33, 23, 4), (39, 7, 7),
        (45, 20, 5), (50, 2, 3), (55, 18, 6), (59, 5, 5),
        (65, 16, 5), (70, 25, 6), (75, 4, 7),
    )
    rain_color = colors["night-5"]
    for index in range(4):
        pane = Image.new("RGBA", (width, height))
        draw = ImageDraw.Draw(pane)
        for x, phase, length in streaks:
            y = (phase + 10 * index) % 40 - length
            draw.line((x, y, x, y + length - 2), fill=(*rain_color, 135))
            draw.point((x - 1, y + length - 1), fill=(*colors["cyan-3"], 80))
        strip.alpha_composite(pane, (index * width, 0))
    return strip


def basement_foreground(colors):
    image = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(image)

    # Cropped basement stair treads and a rail, mostly in silhouette.
    draw.polygon(
        [(0, 228), (13, 228), (13, 236), (28, 236), (28, 247),
         (44, 247), (44, 258), (60, 258), (60, 269), (0, 269)],
        fill=colors["cat-0"],
    )
    for y, x, next_x in ((228, 0, 13), (236, 5, 28), (247, 13, 44), (258, 23, 60)):
        draw.line((x, y, next_x, y), fill=colors["mortar"], width=2)
        draw.line((x, y + 2, next_x, y + 2), fill=colors["iron"])
    for x, y in ((12, 214), (36, 231), (64, 253)):
        draw.rectangle((x, y, x + 4, 269), fill=colors["cat-0"])
        draw.line((x + 4, y, x + 4, 269), fill=colors["iron"])
    draw.polygon(
        [(0, 201), (73, 251), (73, 258), (0, 208)],
        fill=colors["cat-0"],
    )
    draw.line((0, 201, 73, 251), fill=colors["dusk-2"], width=2)
    draw.line((0, 203, 73, 253), fill=colors["iron"])
    draw.line((22, 216, 42, 230), fill=colors["old-copper"])
    draw.line((4, 204, 16, 212), fill=colors["washed-slate"])
    draw.point((36, 230), fill=colors["worn-leather"])

    # A shipping crate breaks the opposite edge in front of the back wall.
    draw.polygon(
        [(414, 250), (431, 236), (479, 233), (479, 269), (414, 269)],
        fill=colors["cat-0"],
    )
    draw.polygon(
        [(416, 251), (432, 238), (479, 235), (479, 244), (444, 256)],
        fill=colors["rust-shadow"],
    )
    draw.polygon([(416, 253), (444, 258), (444, 269), (416, 269)], fill=colors["iron"])
    draw.polygon([(447, 257), (479, 246), (479, 269), (447, 269)], fill=colors["wine-0"])
    draw.line((432, 238, 468, 236), fill=colors["old-copper"])
    draw.line((420, 249, 442, 253), fill=colors["concrete"])
    draw.line((446, 256, 479, 245), fill=colors["old-copper"])
    draw.line((451, 257, 451, 269), fill=colors["cat-0"], width=2)
    draw.line((475, 249, 475, 269), fill=colors["cat-0"], width=3)
    draw.line((422, 255, 422, 269), fill=colors["cat-0"], width=2)
    draw.line((458, 263, 469, 259), fill=colors["rust-shadow"])
    for x, y in ((457, 259), (465, 256)):
        draw.line((x, y, x, y + 7), fill=colors["cat-0"])
        draw.line([(x - 2, y + 3), (x, y), (x + 2, y + 2)], fill=colors["cat-0"])
    draw.point((452, 258), fill=colors["weathered-slate"])
    draw.point((475, 250), fill=colors["weathered-slate"])
    return image


def build_basement(colors, output):
    colors = {**colors, **BASEMENT_COLORS}
    with Image.open(V2 / "1-raw.png") as raw:
        aligned = align(raw.convert("RGB"), *BASEMENT_GUIDES, scale=3)
    base = snap_clusters(grade_basement(aligned), colors)
    finish_basement_v2(base, colors)
    light = basement_light()
    foreground = basement_foreground(colors)
    rain = basement_rain(colors)
    for name, layer in (("1", base), ("1-light", light), ("1-fg", foreground),
                        ("1-window-rain", rain)):
        layer.save(output / f"{name}.png", optimize=True)

    left, top, right, bottom = WINDOW_BOX
    composite = base.convert("RGBA")
    composite.alpha_composite(rain.crop((0, 0, right - left, bottom - top)), (left, top))
    unlit = composite.convert("RGB")
    lit = ImageChops.screen(unlit, light.convert("RGB"))
    composite = Image.composite(lit, unlit, light.getchannel("A")).convert("RGBA")
    with Image.open(ASSETS.parent / "founder/desk.png") as desk:
        composite.alpha_composite(desk.convert("RGBA"), (200, 172))
    with Image.open(ASSETS.parent / "founder/sheet.png") as sheet:
        composite.alpha_composite(sheet.convert("RGBA").crop((0, 0, 32, 48)), (212, 188))
    composite.alpha_composite(foreground)
    for name, layer in (("1-ambient", base), ("1-light", light), ("1-fg", foreground),
                        ("1-composite", composite), ("1-window-rain", rain)):
        layer.resize((layer.width * 3, layer.height * 3), Image.Resampling.NEAREST).save(
            V2 / f"{name}-3x.png", optimize=True
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage", choices=("1", "2"), help="Build just one stage.")
    args = parser.parse_args()
    colors = read_palette()
    ASSETS.mkdir(parents=True, exist_ok=True)
    if args.stage in (None, "1"):
        build_basement(colors, ASSETS)
    if args.stage in (None, "2"):
        build_garage(colors)


if __name__ == "__main__":
    main()
