"""The scene layout shared with the game: frontend/src/scene/layout.json.

Art scripts read positions from here instead of copying numbers, so a station or prop
moved in the game moves in every preview and guide too.
"""

import json
import os

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                    "frontend", "src", "scene", "layout.json")

with open(PATH) as f:
    LAYOUT = json.load(f)


def stage(n):
    """{"founder": {x, y}, "stations": {tier: {x, y, slots, dx}}} for stage n."""
    return LAYOUT["stages"][str(n)]


def founder(n):
    f = stage(n)["founder"]
    return f["x"], f["y"]


def slot(n, tier, i=0):
    """Top-left of the i-th station of `tier` in stage n."""
    p = stage(n)["stations"][tier]
    return p["x"] + i * p["dx"], p["y"]
