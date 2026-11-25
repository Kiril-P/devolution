"""Layout guides for stage artists: what the game draws on top of each stage.

python3 art/stages/guides/build.py

Writes stage-N.png (480x270, transparent) and stage-N-3x.png from
frontend/src/scene/layout.json: orange = founder desk, cyan = station slots (with the
8 px of head room above), magenta = room-prop spots, yellow = the band the camera
always keeps in view, white = the safe margin. Keep magenta spots plain and the floor
under cyan and orange clear.
"""

import os
import sys

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(os.path.dirname(HERE)))
from layout import LAYOUT  # noqa: E402

DESK = LAYOUT["sizes"]["founderDesk"]
STATION = LAYOUT["sizes"]["station"]
HEAD = LAYOUT["sizes"]["character"]["h"] - STATION["h"]


def guide(n):
    im = Image.new("RGBA", (480, 270), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rectangle([40, 0, 439, 269], outline=(255, 255, 255, 60))
    d.rectangle([92, 0, 392, 269], outline=(255, 255, 0, 90))
    st = LAYOUT["stages"][str(n)]
    fx, fy = st["founder"]["x"], st["founder"]["y"]
    d.rectangle([fx, fy, fx + DESK["w"] - 1, fy + DESK["h"] - 1], outline=(255, 160, 0, 255))
    d.text((fx + 2, fy + 2), "founder", fill=(255, 160, 0, 255))
    for tier, p in st["stations"].items():
        for i in range(p["slots"]):
            x = p["x"] + i * p["dx"]
            d.rectangle([x, p["y"] - HEAD, x + STATION["w"] - 1, p["y"] + STATION["h"] - 1],
                        outline=(0, 255, 255, 255))
        d.text((p["x"] + 2, p["y"] - 6), tier, fill=(0, 255, 255, 255))
    for prop, s in LAYOUT["roomPropSpots"].get(str(n), {}).items():
        w, h = LAYOUT["roomPropSize"][prop]["w"], LAYOUT["roomPropSize"][prop]["h"]
        d.rectangle([s["x"], s["y"], s["x"] + w - 1, s["y"] + h - 1], outline=(255, 0, 255, 255))
        d.text((s["x"] + 1, s["y"] + 1), prop, fill=(255, 0, 255, 255))
    return im


if __name__ == "__main__":
    for n in sorted(LAYOUT["stages"], key=int):
        im = guide(int(n))
        im.save(os.path.join(HERE, f"stage-{n}.png"))
        im.resize((1440, 810), Image.NEAREST).save(os.path.join(HERE, f"stage-{n}-3x.png"))
        print(f"wrote stage-{n}.png")
