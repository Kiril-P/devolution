"""Build DEVOLUTION's 480×270 ambient strips and layered previews with Pillow."""

from collections import Counter
import json
from math import floor
from pathlib import Path
import runpy

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
STAGES = ROOT / "frontend/src/assets/stages"
OUT = STAGES / "ambient"
PREVIEWS = HERE / "previews"
SIZE = (480, 270)
P = runpy.run_path(str(ROOT / "art/palette.py"))
COLORS = {name: P["rgb"](name) for name in P["PALETTE"]}
PALETTE = set(COLORS.values())
ROOMS = ("Basement", "Garage", "Coworking", "Tech Campus", "Orbital HQ")


def ink(name, alpha=255):
    return (*COLORS[name], alpha)


def blank(size=SIZE):
    return Image.new("RGBA", size)


def plate(name):
    with Image.open(STAGES / f"{name}.png") as source:
        return source.convert("RGBA")


def reservations(stage):
    # Conservative bands around the guide boxes, with exact bounds for the
    # Garage's intern row, where the sill effect uses the 2 px station gaps.
    return {
        1: [(0, 108, 480, 270)],
        2: [(394, 86, 414, 110), (140, 124, 196, 160),
            (284, 146, 304, 170), (308, 172, 388, 236)]
        + [(x, 188, x + 48, 236) for x in (96, 146, 196, 246)],
        3: [(0, 100, 392, 270)],
        4: [(0, 94, 426, 270)],
        5: [(0, 92, 480, 270)],
    }[stage]


class Room:
    def __init__(self, stage):
        self.stage = stage
        self.base = plate(stage)
        self.light = plate(f"{stage}-light")
        self.foreground = plate(f"{stage}-fg")
        self.effects = []
        self.reserved = Image.new("L", SIZE)
        draw = ImageDraw.Draw(self.reserved)
        for x, y, right, bottom in reservations(stage):
            draw.rectangle((x, y, right - 1, bottom - 1), fill=255)

    def add(self, name, box, frames, ms, paint, *, layer="back", blend="normal",
            period=None, move=None):
        x, y, right, bottom = box
        w, h = right - x, bottom - y
        file = f"{self.stage}-{name}.png"
        entry = dict(file=file, x=x, y=y, w=w, h=h, frames=frames,
                     ms=ms, layer=layer, blend=blend)
        if period is not None:
            entry["period"] = period

        bounds = box
        if move is not None:
            dx, dy, duration = move
            entry["move"] = dict(dx=dx, dy=dy, duration=duration)
            bounds = (x + min(0, dx), y + min(0, dy),
                      right + max(0, dx), bottom + max(0, dy))
        left, top, end_x, end_y = bounds
        assert 0 <= left < end_x <= SIZE[0] and 0 <= top < end_y <= SIZE[1], file
        assert not self.reserved.crop(bounds).getbbox(), f"Guide clearance: {file}"
        assert period is None or period > (move[2] if move else frames * ms), file

        strip = blank((w * frames, h))
        cells = []
        for i in range(frames):
            canvas = blank()
            paint(canvas, i)
            cell = canvas.crop(box)
            strip.paste(cell, (i * w, 0))
            cells.append(cell)

        assert strip.getbbox(), file
        assert {pixel[:3] for pixel in strip.getdata() if pixel[3]} <= PALETTE, file
        target = OUT / file
        strip.save(target, optimize=True)
        assert target.stat().st_size < 40_000, target
        self.effects.append((entry, cells))

    def composite(self, time):
        frame = self.base.copy()
        if self.stage == 1:
            i = time // 180 % 4
            frame.alpha_composite(BASEMENT_RAIN.crop((i * 79, 0, (i + 1) * 79, 33)),
                                  (73, 65))
        for layer in ("back", "front"):
            if layer == "front":
                composite(frame, self.light, (0, 0), "screen")
                frame.alpha_composite(self.foreground)
            for entry, cells in self.effects:
                if entry["layer"] != layer:
                    continue
                t = time % entry["period"] if "period" in entry else time
                move = entry.get("move")
                x, y = entry["x"], entry["y"]
                if move:
                    duration = move["duration"]
                    if t >= duration:
                        continue
                    x += floor(move["dx"] * t / duration + 0.5)
                    y += floor(move["dy"] * t / duration + 0.5)
                elif "period" in entry and t >= entry["ms"] * len(cells):
                    continue
                cell = cells[t // entry["ms"] % len(cells)]
                composite(frame, cell, (x, y), entry["blend"])
        return frame.convert("RGB")


def composite(frame, sprite, position, blend):
    if blend == "normal":
        frame.alpha_composite(sprite, position)
        return
    x, y = position
    below = frame.crop((x, y, x + sprite.width, y + sprite.height)).convert("RGB")
    screened = ImageChops.screen(below, sprite.convert("RGB"))
    frame.paste(screened.convert("RGBA"), position, sprite.getchannel("A"))


def lamp(room, name, center, radii, levels, ms):
    x, y = center
    rx, ry = radii

    def paint(canvas, i):
        strength = levels[i]
        draw = ImageDraw.Draw(canvas)
        draw.ellipse((x - rx, y - ry, x + rx, y + ry),
                     fill=ink("amber-3", strength // 3))
        draw.ellipse((x - rx // 2, y - ry // 2, x + rx // 2, y + ry // 2),
                     fill=ink("amber-3", 2 * strength // 3))
        draw.line((x - 1, y, x + 1, y), fill=ink("amber-4", strength))

    room.add(name, (x - rx, y - ry, x + rx + 1, y + ry + 1),
             len(levels), ms, paint, layer="front", blend="screen")


def basement(room):
    def mouse(canvas, i):
        draw = ImageDraw.Draw(canvas)
        x, y = 213, 16
        lift = (0, 1, 1, 0)[i]
        draw.line([(x, y + 5 - i % 2), (x + 2, y + 4), (x + 4, y + 5 - lift)],
                  fill=ink("skin-1"))
        draw.polygon([(x + 3, y + 5), (x + 4, y + 3 - lift), (x + 7, y + 2 - lift),
                      (x + 9, y + 3), (x + 11, y + 3), (x + 12, y + 4),
                      (x + 10, y + 5), (x + 8, y + 6), (x + 4, y + 6)],
                     fill=ink("concrete"))
        draw.line((x + 5, y + 3 - lift, x + 7, y + 3 - lift), fill=ink("plaster"))
        draw.point((x + 9, y + 2), fill=ink("skin-1"))
        draw.point((x + 10, y + 4), fill=ink("night-0"))
        for foot in ((4, 8), (5, 9), (6, 10), (5, 8))[i]:
            draw.point((x + foot, y + 7), fill=ink("paper-shadow"))

    def drip(canvas, i):
        draw = ImageDraw.Draw(canvas)
        x = 85
        heights = (30, 30, 31, 33, 37, 42, 49, 57)
        if i < len(heights):
            y = heights[i]
            draw.point((x, y), fill=ink("rain-edge", 175))
            if i >= 2:
                draw.point((x, y - 1), fill=ink("night-5", 135))
        else:
            distance = i - 7
            draw.point([(x - distance, 61), (x + distance, 61)],
                       fill=ink("rain-edge", 130 if i == 8 else 75))

    room.add("mouse", (213, 16, 226, 24), 4, 90, mouse,
             period=30_000, move=(52, 0, 1750))
    room.add("pipe-drip", (82, 29, 89, 62), 10, 90, drip, period=7350)
    lamp(room, "bulb-left", (102, 39), (7, 5), (20, 30, 23, 38, 28, 12, 24), 330)
    lamp(room, "bulb-middle", (173, 51), (7, 5), (30, 16, 22, 34, 27, 25, 36, 28), 410)
    lamp(room, "bulb-right", (316, 60), (7, 5), (15, 24, 33, 25, 12, 29, 25), 470)


def rain(room, name, panes, starts, *, slant):
    """Clip the hand-placed trails to the inner glass of each pane."""
    frames = 18

    def paint(canvas, i):
        for pane, seeds in zip(panes, starts):
            left, top, right, bottom = pane
            w, h = right - left, bottom - top
            drops = blank((w, h))
            draw = ImageDraw.Draw(drops)
            travel = h + 16
            for x, phase, length in seeds:
                y = (phase + i * travel // frames) % travel - 4
                head = x - left - y * slant // 5
                draw.line((head + length * slant // 5, y - length, head, y),
                          fill=ink("night-5", 128))
                draw.point((head, y), fill=ink("rain-edge", 175))
            canvas.paste(drops, (left, top))

    box = (panes[0][0], min(p[1] for p in panes), panes[-1][2], max(p[3] for p in panes))
    room.add(name, box, frames, 100, paint)


def garage(room):
    panes = [(114, 96, 150, 117), (154, 96, 191, 117),
             (196, 96, 233, 117), (237, 96, 276, 117)]
    rain(room, "door-rain", panes, [
        [(118, 2, 4), (130, 16, 3), (145, 9, 5)],
        [(159, 6, 4), (170, 20, 2), (186, 12, 5)],
        [(202, 20, 4), (216, 3, 4), (227, 10, 3)],
        [(242, 9, 3), (256, 16, 5), (268, 1, 3)],
    ], slant=0)

    def spill(canvas, i):
        draw = ImageDraw.Draw(canvas)
        for x, phase in ((125, 1), (159, 3), (179, 0), (211, 5), (230, 2), (256, 4)):
            t = (i + phase) % 6
            if t < 3:
                draw.line((x - t, 187, x + t + 1, 187),
                          fill=ink("rain-edge", (50, 115, 67)[t]))
                if t == 0:
                    draw.point((x, 186), fill=ink("rain-shadow", 145))

    room.add("door-spill", (121, 186, 261, 188), 6, 130, spill, blend="screen")
    for x, label, phase in ((144, "left", 0), (194, "middle", 2), (244, "right", 4)):
        def ripple(canvas, i, x=x, phase=phase):
            t = (i + phase) % 6
            if t < 3:
                ImageDraw.Draw(canvas).line((x, 190, x + 1, 190),
                                            fill=ink("rain-edge", (65, 97, 40)[t]))

        room.add(f"door-ripple-{label}", (x, 190, x + 2, 191), 6, 130, ripple,
                 blend="screen")

    # Light just the dead tube, leaving its crack intact.
    neon = [(x, y) for y in range(71, 82) for x in range(354, 363)
            if room.base.getpixel((x, y))[:3] == COLORS["dusk-2"]]
    buzz = (None, "wine-3", None, "red", "red", "wine-3", "red", None, "wine-2")

    def sign(canvas, i):
        if buzz[i]:
            ImageDraw.Draw(canvas).point(neon, fill=ink(buzz[i]))

    room.add("open-n", (354, 71, 363, 82), len(buzz), 100, sign, period=6400)
    lamp(room, "basement-light", (46, 106), (14, 15),
         (23, 28, 45, 63, 40, 14, 27, 36, 55, 66, 47, 27), 270)


def coworking(room):
    windows = (
        ((132, 71, 133, 72), (289, 82, 291, 83)),
        ((160, 71, 162, 72), (360, 81, 362, 82)),
        ((196, 77, 197, 79), (355, 77, 357, 78)),
    )
    states = ((), (), (0,), (0,), (0,), (0, 2), (2,), (), (1,), (1,), (), ())

    def skyline(canvas, i):
        draw = ImageDraw.Draw(canvas)
        for group in states[i]:
            for pane in windows[group]:
                draw.rectangle(pane, fill=ink("night-3"))

    room.add("skyline", (132, 71, 363, 84), len(states), 740, skyline)
    panes = [(93, 45, 148, 89), (155, 45, 228, 89),
             (234, 45, 320, 89), (326, 45, 386, 89)]
    rain(room, "glass-rain", panes, [
        [(105, 9, 7), (122, 20, 6), (146, 37, 5)],
        [(169, 3, 8), (192, 17, 6), (222, 33, 7)],
        [(252, 15, 7), (272, 26, 9), (306, 0, 5), (314, 35, 6)],
        [(340, 4, 7), (361, 22, 6), (382, 36, 8)],
    ], slant=2)
    # Dim the actual cone of light in the occupied booth when the ballast buzzes.
    booth = (446, 86, 460, 99)
    dim_colors = {
        COLORS["skin-2"]: "amber-1",
        COLORS["amber-3"]: "amber-1",
        COLORS["amber-2"]: "old-copper",
        COLORS["amber-1"]: "amber-0",
    }
    dim_points = {}
    for y in range(booth[1], booth[3]):
        for x in range(booth[0], booth[2]):
            dim = dim_colors.get(room.base.getpixel((x, y))[:3])
            if dim:
                dim_points[x, y] = dim

    def booth_light(canvas, i):
        strength = {4: 113, 6: 150, 7: 201, 9: 84}.get(i)
        if strength:
            for (x, y), color in dim_points.items():
                canvas.putpixel((x, y), ink(color, strength))

    room.add("booth-light", booth, 27, 125, booth_light)


def campus(room):
    panes = [(292, 32, 381, 69), (385, 32, 444, 69), (448, 32, 479, 69)]

    def beam(pane):
        left, _, right, _ = pane

        def paint(canvas, i):
            x = 262 + i * 8
            y = 60 + i // 16
            strength = min(100, i * 28, (31 - i) * 28)
            patch = blank((right - left, 12))
            draw = ImageDraw.Draw(patch)
            u, v = x - left, y - 57
            draw.polygon([(u, v), (u + 31, v + 1), (u + 43, v + 5),
                          (u + 20, v + 5), (u, v + 1)], fill=ink("amber-3", strength // 2))
            draw.polygon([(u + 1, v), (u + 20, v + 1), (u + 27, v + 3),
                          (u + 12, v + 3)], fill=ink("amber-4", 3 * strength // 4))
            draw.line((u + 13, v + 6, u + 28, v + 6), fill=ink("amber-3", strength // 2))
            draw.line((u, v, u + 1, v), fill=ink("ivory", 2 * strength))
            draw.point((u - 4, v + 1), fill=ink("amber-4", 3 * strength // 2))
            canvas.paste(patch, (left, 57))

        return paint

    for name, pane in zip(("left", "middle", "right"), panes):
        room.add(f"headlights-{name}", (pane[0], 57, pane[2], 69),
                 32, 75, beam(pane), blend="screen", period=20_000)
    rain(room, "car-park-rain", panes, [
        [(295, 20, 5), (311, 2, 4), (329, 12, 4), (346, 27, 5), (366, 4, 6), (375, 30, 4)],
        [(391, 14, 5), (405, 26, 4), (424, 7, 5), (438, 32, 4)],
        [(452, 4, 5), (461, 27, 4), (472, 13, 5)],
    ], slant=0)

    def badge(canvas, i):
        draw = ImageDraw.Draw(canvas)
        screen, led = (
            ("cyan-3", "cyan-2"), ("cyan-3", "cyan-3"), ("cyan-2", "cyan-2"),
            ("cyan-2", "cyan-1"), ("cyan-1", "night-4"),
            ("cyan-1", "night-4"), ("cyan-2", "cyan-1"),
        )[i]
        draw.line((274, 57, 275, 57), fill=ink(screen))
        draw.point((274, 61), fill=ink(led))

    room.add("badge-led", (274, 57, 276, 62), 7, 320, badge)


def orbital(room):
    city_colors = {COLORS[name] for name in ("skin-2", "amber-3", "amber-4", "red")}

    def cities(region):
        x0, y0, x1, y1 = region
        points = {(x, y): room.base.getpixel((x, y))[:3]
                  for y in range(y0, y1) for x in range(x0, x1)
                  if room.base.getpixel((x, y))[:3] in city_colors}
        assert points
        clean = {}
        for x, y in points:
            # Extend nearby land/ocean facets across the vacated city pixel.
            neighbors = Counter(
                room.base.getpixel((xx, yy))[:3]
                for yy in range(y - 2, y + 3) for xx in range(x - 2, x + 3)
                if room.base.getpixel((xx, yy))[:3] not in city_colors
            )
            clean[x, y] = (*neighbors.most_common(1)[0][0], 255)

        def paint(canvas, i):
            for point, color in clean.items():
                canvas.putpixel(point, color)
            glow = {}
            for phase in (i, i - 20, i + 20):
                alpha = min(255, 64 * (phase + 3), 64 * (21 - phase))
                if alpha <= 0:
                    continue
                for (x, y), color in points.items():
                    point = (x + phase // 2, y)
                    if alpha > glow.get(point, (0, 0, 0, 0))[3]:
                        glow[point] = (*color, alpha)
            for point, color in glow.items():
                if point in clean and color[3] < 255:
                    color = ink("skin-2" if color[3] >= 160 else "dusk-2")
                canvas.putpixel(point, color)

        return paint

    for name, area in (("west", (128, 53, 185, 67)), ("east", (272, 44, 312, 62))):
        x, y, right, bottom = area
        room.add(f"earth-cities-{name}", (x - 1, y, right + 10, bottom),
                 20, 720, cities(area))

    warm_rim = {COLORS[name] for name in ("orbital-dawn", "amber-4", "beige-3")}
    rim = [(x, y) for y in range(29, 37) for x in range(318, 396)
           if room.base.getpixel((x, y))[:3] in warm_rim]

    def sunrise(canvas, i):
        center = 306 + i * 6
        draw = ImageDraw.Draw(canvas)
        for x, y in rim:
            distance = abs(x - center)
            if distance < 13:
                draw.point((x, y), fill=ink("ivory" if distance < 3 else "orbital-dawn",
                                             min(142, (13 - distance) * 12)))

    room.add("sunrise-rim", (318, 29, 396, 37), 20, 100, sunrise,
             blend="screen", period=180_000)

    def indicators(canvas, i):
        draw = ImageDraw.Draw(canvas)
        if i in (1, 2, 3, 8):
            draw.line((457, 74, 461, 74), fill=ink("neon-pink", 160))
            draw.line((457, 75, 458, 75), fill=ink("red", 105))
        if i in (5, 6, 7, 8, 9):
            draw.line((471, 74, 473, 74), fill=ink("cyan-2", 145))
        if i in (0, 1, 10):
            draw.line((447, 74, 449, 74), fill=ink("amber-4", 95))

    room.add("hull-indicators", (447, 74, 474, 76), 12, 310, indicators, blend="screen")


# Close-ups capture the states of each effect, including the occasional events.
DETAILS = {
    1: [((80, 17, 109, 63), (0, 460, 740)),
        ((211, 12, 281, 43), (160, 820, 1460)), ((311, 54, 326, 67), (0, 940, 1880))],
    2: [((26, 83, 67, 125), (0, 810, 1350)),
        ((109, 94, 278, 118), (0, 400, 800)),
        ((309, 68, 372, 84), (0, 340, 760)), ((119, 185, 263, 194), (0, 260, 520))],
    3: [((120, 60, 224, 89), (0, 1480, 4230)),
        ((268, 55, 378, 89), (0, 2200, 6000)), ((434, 74, 470, 106), (0, 880, 1180))],
    4: [((291, 40, 479, 69), (350, 1060, 1875)),
        ((267, 51, 283, 67), (320, 960, 1600))],
    5: [((122, 43, 199, 70), (0, 4600, 7500)),
        ((270, 40, 326, 65), (0, 4600, 7500)),
        ((316, 27, 397, 40), (0, 900, 1470)), ((443, 68, 476, 84), (0, 640, 1600))],
}


def previews(room):
    stage = room.stage
    prefix = PREVIEWS / f"stage-{stage}"
    samples = [0, 720, 1440, 2880, 4320, 6480]
    palette_sample = Image.new("RGB", (SIZE[0], SIZE[1] * len(samples)))
    for i, time in enumerate(samples):
        palette_sample.paste(room.composite(time), (0, i * SIZE[1]))
    palette = palette_sample.quantize(colors=256, dither=Image.Dither.NONE)
    frames = []
    for time in range(0, 7680, 80):
        frame = room.composite(time).quantize(palette=palette, dither=Image.Dither.NONE)
        frames.append(frame.resize((1440, 810), Image.Resampling.NEAREST))
    frames[0].save(prefix.with_suffix(".gif"), save_all=True, append_images=frames[1:],
                   duration=80, loop=0, optimize=True)
    del frames

    gutter = 12
    width = 24 + 3 * SIZE[0] + 2 * gutter
    detail_rows = DETAILS[stage]
    height = 342 + sum(38 + 2 * (b - y) for (_, y, _, b), _ in detail_rows)
    sheet = Image.new("RGB", (width, height), COLORS["night-1"])
    draw = ImageDraw.Draw(sheet)
    draw.text((12, 12), f"{stage} / {ROOMS[stage - 1]}", fill=COLORS["ivory"])
    for column, time in enumerate((0, 800, 1600)):
        left = 12 + column * (SIZE[0] + gutter)
        draw.text((left, 33), f"{time} ms", fill=COLORS["beige-2"])
        sheet.paste(room.composite(time), (left, 52))
    row = 336
    for box, times in detail_rows:
        x, y, _, bottom = box
        for column, time in enumerate(times):
            left = 12 + column * (SIZE[0] + gutter)
            draw.text((left, row), f"({x}, {y}) / {time} ms", fill=COLORS["beige-2"])
            crop = room.composite(time).crop(box)
            sheet.paste(crop.resize((crop.width * 2, crop.height * 2),
                                    Image.Resampling.NEAREST), (left, row + 18))
        row += 38 + 2 * (bottom - y)
    sheet.save(prefix.with_name(f"{prefix.name}-frames.png"), optimize=True)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for stage, build in enumerate((basement, garage, coworking, campus, orbital), start=1):
        room = Room(stage)
        build(room)
        manifest[str(stage)] = [entry for entry, _ in room.effects]
        previews(room)
    (OUT / "ambient.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


BASEMENT_RAIN = plate("1-window-rain")

if __name__ == "__main__":
    main()
