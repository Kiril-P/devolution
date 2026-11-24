"""Shared helpers for the upgrade props (art/props/CONTRACT.md).

Reuses the sprite canvas from art/sprites/pix.py (imported, never edited):
every pixel is a Night Shift palette name or None.
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.dirname(HERE)
ROOT = os.path.dirname(ART)
sys.path.insert(0, os.path.join(ART, "sprites"))
sys.path.insert(0, ART)

from pix import Canvas, hstrip, OUTLINE  # noqa: E402,F401
from palette import PALETTE, rgb  # noqa: E402,F401

OUT_DIR = os.path.join(ROOT, "frontend", "src", "assets", "props")
PREVIEW_DIR = os.path.join(HERE, "previews")

# ---------------------------------------------------------------------------
# 3x5 pixel font (capitals, digits, a few signs) for labels, digits, stamps.
# ---------------------------------------------------------------------------
FONT3 = {
    "A": ["###", "#.#", "###", "#.#", "#.#"],
    "B": ["##.", "#.#", "##.", "#.#", "##."],
    "C": ["###", "#..", "#..", "#..", "###"],
    "D": ["##.", "#.#", "#.#", "#.#", "##."],
    "E": ["###", "#..", "##.", "#..", "###"],
    "F": ["###", "#..", "##.", "#..", "#.."],
    "I": ["###", ".#.", ".#.", ".#.", "###"],
    "K": ["#.#", "#.#", "##.", "#.#", "#.#"],
    "L": ["#..", "#..", "#..", "#..", "###"],
    "N": ["##.", "#.#", "#.#", "#.#", "#.#"],
    "O": ["###", "#.#", "#.#", "#.#", "###"],
    "P": ["###", "#.#", "###", "#..", "#.."],
    "R": ["##.", "#.#", "##.", "#.#", "#.#"],
    "S": ["###", "#..", "###", "..#", "###"],
    "U": ["#.#", "#.#", "#.#", "#.#", "###"],
    "0": ["###", "#.#", "#.#", "#.#", "###"],
    "1": [".#.", "##.", ".#.", ".#.", "###"],
    "2": ["##.", "..#", ".#.", "#..", "###"],
    "3": ["##.", "..#", ".#.", "..#", "##."],
    "4": ["#.#", "#.#", "###", "..#", "..#"],
    "7": ["###", "..#", ".#.", ".#.", ".#."],
    "$": [".#.", "###", "##.", ".##", "###"],
    " ": ["...", "...", "...", "...", "..."],
}


def text3(c, x, y, s, col, gap=1):
    """Stamp a string in the 3x5 font; returns the x after the last glyph."""
    for ch in s:
        rows = FONT3[ch]
        c.stamp(x, y, rows, {"#": col})
        x += len(rows[0]) + gap
    return x

