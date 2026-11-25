"""Rebuild The Garage from source.png. Requires Pillow and NumPy."""

import argparse
from collections import Counter
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[2] / "frontend/src/assets"
SIZE = (480, 270)
WIDTH, HEIGHT = SIZE

# Register the wall/floor seam and leave the fridge right of the sprite lane.
X_GUIDES = ((0, 0), (352, 90), (1010, 294), (1295, 394), (1310, 397),
            (1430, 430), (1672, 480))
Y_GUIDES = ((0, 0), (665, 190), (941, 270))

GARAGE_COLORS = {
    "iron": (26, 27, 44),
    "mortar": (36, 39, 59),
    "slate": (47, 50, 73),
    "weathered-slate": (61, 63, 90),
    "washed-slate": (79, 79, 104),
    "dry-plaster": (134, 115, 125),
    "paper-shadow": (160, 132, 130),
    "old-copper": (101, 60, 56),
    "rain-shadow": (36, 75, 92),
    "rain-edge": (73, 142, 153),
}


def palette():
    core_colors = {}
    for line in (HERE.parents[1] / "palette.gpl").read_text().splitlines():
        fields = line.split()
        if len(fields) == 4 and all(field.isdecimal() for field in fields[:3]):
            core_colors[fields[3]] = tuple(map(int, fields[:3]))
    # The shared file may also contain stage-specific additions.
    return dict(list(core_colors.items())[:36]) | GARAGE_COLORS


def align_to_grid(source):
    """Sample each native pixel on its own 3×3 grid between alignment guides."""
    sampled = Image.new("RGB", (WIDTH * 3, HEIGHT * 3))
    for (left, x0), (right, x1) in zip(X_GUIDES, X_GUIDES[1:]):
        for (top, y0), (bottom, y1) in zip(Y_GUIDES, Y_GUIDES[1:]):
            block = source.resize(
                ((x1 - x0) * 3, (y1 - y0) * 3),
                Image.Resampling.BILINEAR,
                box=(left, top, right, bottom),
            )
            sampled.paste(block, (x0 * 3, y0 * 3))
    return sampled


def oklab(rgb):
    rgb = np.asarray(rgb, dtype=np.float32) / 255
    linear = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    rgb_to_lms = np.array([
        [0.4122214708, 0.5363325363, 0.0514459929],
        [0.2119034982, 0.6806995451, 0.1073969566],
        [0.0883024619, 0.2817188376, 0.6299787005],
    ], dtype=np.float32)
    lms_to_lab = np.array([
        [0.2104542553, 0.7936177850, -0.0040720468],
        [1.9779984951, -2.4285922050, 0.4505937099],
        [0.0259040371, 0.7827717662, -0.8086757660],
    ], dtype=np.float32)
    lms = np.einsum("...j,ij->...i", linear, rgb_to_lms)
    return np.einsum("...j,ij->...i", np.cbrt(lms), lms_to_lab)


def snap_samples(sampled, lab_colors):
    """Vote for real palette clusters with extra weight on the cell center."""
    pixels = np.asarray(sampled).reshape(-1, 3)
    indices = np.empty(len(pixels), dtype=np.uint8)
    for start in range(0, len(pixels), 16384):
        batch = slice(start, start + 16384)
        distances = oklab(pixels[batch])[:, None, :] - lab_colors[None, :, :]
        indices[batch] = np.argmin(np.sum(distances ** 2, axis=2), axis=1)
    cells = indices.reshape(HEIGHT, 3, WIDTH, 3).transpose(0, 2, 1, 3)
    weights = np.array([[1, 2, 1], [2, 4, 2], [1, 2, 1]], dtype=np.uint8)
    winners = np.zeros((HEIGHT, WIDTH), dtype=np.uint8)
    strongest = np.zeros_like(winners)
    for index in range(len(lab_colors)):
        votes = np.sum((cells == index) * weights, axis=(2, 3), dtype=np.uint8)
        better = (votes > strongest) | ((votes == strongest) & (cells[:, :, 1, 1] == index))
        strongest[better] = votes[better]
        winners[better] = index
    return winners


def clean_clusters(indices, lab_colors):
    """Rejoin flecks to their local surface without eroding diagonals or long rules."""
    labels = indices.ravel().tolist()
    visited = bytearray(len(labels))
    cleaned = labels.copy()
    offsets = ((-1, -1), (0, -1), (1, -1), (-1, 0),
               (1, 0), (-1, 1), (0, 1), (1, 1))
    for start, label in enumerate(labels):
        if visited[start]:
            continue
        component = [start]
        visited[start] = 1
        boundary = Counter()
        for point in component:
            y, x = divmod(point, WIDTH)
            for dx, dy in offsets:
                if not (0 <= x + dx < WIDTH and 0 <= y + dy < HEIGHT):
                    continue
                neighbor = point + dy * WIDTH + dx
                neighbor_label = labels[neighbor]
                if neighbor_label != label:
                    # Cardinal neighbors share an edge with the component.
                    boundary[neighbor_label] += 2 if dx == 0 or dy == 0 else 1
                elif not visited[neighbor]:
                    visited[neighbor] = 1
                    component.append(neighbor)
        if len(component) > 3 or not boundary:
            continue
        replacement, votes = boundary.most_common(1)[0]
        distance = np.linalg.norm(lab_colors[label] - lab_colors[replacement])
        dominates = votes >= sum(boundary.values()) * 0.58
        if len(component) == 1 or (dominates and distance < 0.062):
            for point in component:
                cleaned[point] = replacement
    return np.asarray(cleaned).reshape(HEIGHT, WIDTH)


def snap(source, colors):
    entries = np.array(list(colors.values()), dtype=np.uint8)
    lab_colors = oklab(entries)
    labels = snap_samples(align_to_grid(source), lab_colors)
    return Image.fromarray(entries[clean_clusters(labels, lab_colors)])


def lettering(draw, text, at, color):
    glyphs = {
        "A": ("010", "101", "111", "101", "101"),
        "C": ("011", "100", "100", "100", "011"),
        "E": ("111", "100", "110", "100", "111"),
        "G": ("011", "100", "101", "101", "011"),
        "H": ("101", "101", "111", "101", "101"),
        "M": ("101", "111", "111", "101", "101"),
        "O": ("010", "101", "101", "101", "010"),
        "R": ("110", "101", "110", "101", "101"),
        "T": ("111", "010", "010", "010", "010"),
    }
    x, y = at
    for letter in text:
        for row, pixels in enumerate(glyphs.get(letter, ())):
            for column, ink in enumerate(pixels):
                if ink == "1":
                    draw.point((x + column, y + row), fill=color)
        x += 4


def repaint(base, colors):
    draw = ImageDraw.Draw(base)
    c = colors

    # Keep the roll-up shutter on the same native-wide horizontal grid.
    draw.rectangle((111, 119, 279, 187), fill=c["night-1"])
    for y in range(119, 186, 7):
        draw.rectangle((113, y, 277, min(y + 4, 186)), fill=c["night-3"])
        draw.line((114, y + 1, 276, y + 1), fill=c["night-2"])
        draw.line((115, y + 2, 275, y + 2), fill=c["slate"])
        draw.line((113, y + 5, 277, y + 5), fill=c["mortar"])
    for x, y, width in ((121, 134, 21), (231, 141, 36), (152, 155, 33),
                        (127, 169, 17), (201, 176, 24), (244, 183, 23)):
        draw.line((x, y, x + width, y), fill=c["weathered-slate"])
        draw.line((x + 3, y + 1, x + width - 4, y + 1), fill=c["mortar"])

    # Rain slit and reflections use hard horizontal facets. Light goes over these.
    draw.rectangle((112, 188, 278, 189), fill=c["rain-shadow"])
    for x, width in ((115, 30), (150, 56), (212, 31), (248, 24)):
        draw.line((x, 189, x + width, 189), fill=c["rain-edge"])
    for x, y, width in ((117, 194, 28), (149, 197, 23), (178, 194, 31),
                        (239, 196, 29), (162, 202, 14), (222, 206, 17)):
        draw.line((x, y, x + width, y), fill=c["rain-shadow"])
    for x, y, height in ((120, 100, 7), (139, 104, 8), (151, 98, 7),
                         (169, 102, 10), (194, 99, 8), (221, 100, 6),
                         (256, 101, 7), (273, 107, 7)):
        draw.line((x, y, x, y + height), fill=c["rain-shadow"])
        draw.line((x, y + 1, x, y + 3), fill=c["night-5"])

    # The dead N is readable from the unpowered glass. OPE is powered.
    draw.rounded_rectangle((308, 66, 373, 85), radius=2, fill=c["iron"], outline=c["old-copper"])
    draw.line((311, 84, 369, 84), fill=c["wine-1"])
    draw.line((310, 68, 369, 68), fill=c["wine-1"])
    for path in (
        [(318, 71), (314, 71), (312, 73), (312, 79), (314, 81), (318, 81), (320, 79), (320, 73), (318, 71)],
        [(325, 81), (325, 71), (331, 71), (334, 73), (334, 75), (332, 77), (325, 77)],
        [(347, 71), (340, 71), (340, 81), (347, 81)],
        [(341, 76), (346, 76)],
    ):
        draw.line(path, fill=c["red"], width=2)
    draw.line([(354, 81), (354, 71), (361, 81), (362, 81), (362, 71)], fill=c["dusk-2"])
    draw.line((357, 75, 358, 77), fill=c["iron"])

    # The founder is still the only box anyone bothered to fill in.
    draw.rounded_rectangle((308, 101, 382, 140), radius=3, fill=c["dry-plaster"])
    draw.line((312, 102, 377, 102), fill=c["paper-shadow"])
    draw.line((310, 139, 380, 139), fill=c["paper-shadow"])
    lettering(draw, "ORG CHART", (313, 105), c["wine-0"])
    draw.line((313, 111, 375, 111), fill=c["dusk-2"])
    draw.rectangle((338, 114, 353, 124), outline=c["dusk-1"])
    lettering(draw, "ME", (342, 117), c["wine-0"])
    draw.line((345, 125, 345, 131), fill=c["dusk-1"])
    draw.line((321, 128, 369, 128), fill=c["dusk-1"])
    for x in (321, 345, 369):
        draw.line((x, 128, x, 131), fill=c["dusk-1"])
        draw.rectangle((x - 5, 132, x + 5, 136), outline=c["dusk-2"])
    draw.rectangle((374, 134, 384, 144), fill=c["old-copper"])
    draw.rectangle((374, 133, 383, 141), fill=c["skin-1"])
    draw.line((376, 136, 381, 136), fill=c["old-copper"])
    draw.line((376, 138, 379, 138), fill=c["old-copper"])

    # Hardware and labels read independently of the snapped texture.
    draw.rectangle((443, 173, 464, 180), fill=c["skin-1"])
    lettering(draw, "MERCH", (445, 174), c["wine-0"])
    draw.line((398, 128, 427, 128), fill=c["dusk-2"])
    draw.line((398, 129, 427, 129), fill=c["paper-shadow"])
    draw.rounded_rectangle((402, 133, 405, 146), radius=1, fill=c["weathered-slate"])
    draw.line((402, 134, 402, 144), fill=c["beige-1"])
    draw.rectangle((409, 116, 415, 120), fill=c["amber-2"])
    draw.rectangle((411, 118, 418, 123), fill=c["skin-1"])
    draw.line((413, 120, 416, 120), fill=c["old-copper"])
    draw.rectangle((419, 153, 424, 157), fill=c["rain-shadow"])
    draw.line((419, 153, 421, 153), fill=c["rain-edge"])

    # The recessed drainage grate interrupts the rain track, just behind the desks.
    draw.polygon([(128, 202), (247, 202), (252, 206), (125, 206)], fill=c["mortar"])
    draw.line((127, 206, 250, 206), fill=c["weathered-slate"])
    for x in range(131, 248, 6):
        draw.line((x, 203, x + 2, 204), fill=c["rain-shadow"])

    # Low-contrast rubber under the stations keeps their feet on the shop floor.
    draw.polygon([(102, 223), (288, 223), (302, 239), (92, 239)], fill=c["mortar"])
    draw.polygon([(104, 224), (286, 224), (297, 237), (97, 237)], fill=c["slate"])
    draw.line((96, 238, 298, 238), fill=c["weathered-slate"])
    for y, left, right in ((229, 104, 290), (234, 100, 294)):
        draw.line((left, y, right, y), fill=c["night-3"])
    for x, y, width in ((104, 235, 9), (130, 226, 7), (172, 235, 6),
                        (213, 227, 6), (259, 226, 11), (283, 236, 8)):
        draw.line((x, y, x + width, y), fill=c["weathered-slate"])

    # Old tool marks and an oil spill under the bike's stand.
    draw.polygon([(46, 214), (55, 214), (59, 216), (66, 216), (69, 218),
                  (66, 220), (48, 220), (43, 219), (43, 216)], fill=c["mortar"])
    draw.line((46, 216, 54, 216), fill=c["night-3"])
    draw.line((57, 218, 64, 218), fill=c["night-3"])
    draw.polygon([(309, 231), (375, 231), (391, 234), (388, 237),
                  (314, 237), (303, 235)], fill=c["mortar"])

    # At idle the fixtures retain a subdued face. Their cores are on the light plate.
    draw.rounded_rectangle((139, 59, 247, 65), radius=2, fill=c["rain-shadow"])
    draw.rounded_rectangle((141, 60, 245, 64), radius=2, fill=c["cyan-1"])
    draw.line((144, 61, 242, 61), fill=c["rain-edge"])
    draw.line((144, 64, 242, 64), fill=c["rain-shadow"])
    for x in (139, 244):
        draw.rectangle((x, 60, x + 3, 64), fill=c["night-3"])
        draw.line((x, 60, x + 2, 60), fill=c["weathered-slate"])

    # Taped power feed across the floor, below the station feet.
    cable = [(443, 207), (430, 211), (423, 218), (414, 220), (405, 229),
             (395, 232), (381, 243), (374, 244), (343, 243), (330, 240), (312, 240)]
    draw.line([(x, y + 1) for x, y in cable], fill=c["night-1"], width=2)
    draw.line(cable, fill=c["beige-0"])
    for x, y in ((422, 218), (396, 231), (371, 244), (324, 240)):
        draw.polygon([(x - 2, y - 2), (x + 3, y - 3), (x + 4, y),
                      (x + 2, y + 2), (x - 2, y + 2)], fill=c["old-copper"])
        draw.line((x - 1, y - 1, x + 2, y - 2), fill=c["skin-1"])


def lights(colors):
    """Build four local light sources on their own transparent plate."""
    layer = Image.new("RGBA", SIZE)
    yy, xx = np.ogrid[:HEIGHT, :WIDTH]
    bayer = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]])
    threshold = bayer[yy % 4, xx % 4]

    def halo(color, center, extent, radius, peak):
        nonlocal layer
        dx = np.maximum(np.abs(xx - center[0]) - extent, 0) / radius[0]
        dy = (yy - center[1]) / radius[1]
        distance = np.sqrt(dx ** 2 + dy ** 2)
        strength = peak * np.maximum(0, 1 - distance) ** 1.55
        step = 8
        lower = np.floor(strength / step)
        higher = (strength / step - lower) * 16 > threshold
        alpha = ((lower + higher) * step).astype(np.uint8)
        glow = Image.new("RGBA", SIZE, color)
        glow.putalpha(Image.fromarray(alpha))
        layer = Image.alpha_composite(layer, glow)

    halo(colors["cyan-2"], (194, 66), 36, (31, 22), 72)
    halo(colors["red"], (328, 75), 14, (22, 17), 64)
    halo(colors["amber-3"], (46, 108), 0, (27, 29), 88)
    halo(colors["amber-3"], (450, 78), 1, (27, 31), 99)
    halo(colors["cyan-2"], (195, 189), 68, (21, 15), 62)

    fixtures = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(fixtures)
    draw.rounded_rectangle((143, 60, 245, 64), radius=2, fill=(*colors["cyan-3"], 155))
    draw.line((145, 62, 243, 62), fill=(*colors["ivory"], 194))
    for x0, y0, x1, y1 in ((42, 103, 49, 107), (446, 74, 455, 78)):
        draw.rectangle((x0, y0, x1, y1), fill=(*colors["amber-4"], 135))
    for x, width in ((116, 25), (151, 54), (213, 30), (247, 28)):
        draw.line((x, 189, x + width, 189), fill=(*colors["cyan-3"], 160))
    # Overwrite the halo at each tube or bulb pixel so its RGB stays on palette.
    occupied = fixtures.getchannel("A").point(lambda alpha: 255 if alpha else 0)
    layer.paste(fixtures, mask=occupied)
    return layer


def foreground(colors):
    """Frame the floor with a jack handle and a cropped crate."""
    image = Image.new("RGBA", SIZE)
    draw = ImageDraw.Draw(image)
    c = colors
    draw.polygon([(0, 254), (13, 254), (19, 259), (29, 259), (35, 263),
                  (38, 269), (0, 269)], fill=c["cat-0"])
    draw.polygon([(0, 256), (12, 256), (19, 261), (29, 261), (33, 264),
                  (18, 264), (13, 262), (0, 262)], fill=c["night-2"])
    draw.line([(2, 243), (12, 258), (16, 260)], fill=c["cat-0"], width=5)
    draw.line([(3, 244), (12, 257)], fill=c["mortar"], width=2)
    draw.rounded_rectangle((0, 240, 7, 244), radius=1, fill=c["cat-1"])
    draw.line((0, 240, 4, 240), fill=c["slate"])
    draw.rectangle((21, 257, 28, 260), fill=c["cat-1"])
    draw.line((21, 257, 28, 257), fill=c["slate"])
    draw.line((1, 264, 11, 264), fill=c["old-copper"])
    draw.polygon([(437, 262), (457, 249), (479, 245), (479, 269), (437, 269)], fill=c["cat-0"])
    draw.polygon([(439, 261), (458, 251), (479, 247), (479, 256), (459, 262)],
                 fill=c["wine-0"])
    draw.polygon([(459, 263), (479, 258), (479, 269), (459, 269)], fill=c["cat-1"])
    draw.line([(440, 261), (458, 263), (479, 256)], fill=c["old-copper"])
    draw.line([(447, 258), (462, 259), (478, 254)], fill=c["cat-1"])
    draw.line((455, 264, 455, 269), fill=c["wine-0"])
    return image


def previews(base, light, frame):
    # Screen the RGB, then composite by the light's original alpha, matching CSS.
    screen = ImageChops.screen(base, light.convert("RGB"))
    composite = Image.composite(screen, base, light.getchannel("A")).convert("RGBA")
    with Image.open(ASSETS / "tiers/intern/station.png") as station:
        for x in (96, 146, 196, 246):
            composite.alpha_composite(station.convert("RGBA"), (x, 196))
    with Image.open(ASSETS / "founder/desk.png") as desk:
        composite.alpha_composite(desk.convert("RGBA"), (308, 172))
    composite.alpha_composite(frame)
    for filename, plate in (("preview-3x.png", base), ("composite-3x.png", composite)):
        plate.resize((WIDTH * 3, HEIGHT * 3), Image.Resampling.NEAREST).save(HERE / filename)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview-only", action="store_true")
    args = parser.parse_args()
    colors = palette()
    with Image.open(HERE / "source.png") as source:
        base = snap(source.convert("RGB"), colors)
    repaint(base, colors)
    light = lights(colors)
    frame = foreground(colors)
    previews(base, light, frame)
    if not args.preview_only:
        for name, plate in (("2", base), ("2-light", light), ("2-fg", frame)):
            plate.save(ASSETS / "stages" / f"{name}.png")


if __name__ == "__main__":
    main()
