"""Night Shift palette: the only place colours are defined.

Run python3 art/palette_export.py after any change; it writes art/palette.gpl and
frontend/src/theme/palette.css from this file.
"""

PALETTE = {
    "night-0": "#050a22",
    "night-1": "#0e132b",
    "night-2": "#192641",
    "night-3": "#202b44",
    "night-4": "#33426e",
    "night-5": "#4f5f8f",
    "dusk-0": "#24244e",
    "dusk-1": "#30254b",
    "dusk-2": "#524969",
    "dusk-3": "#5d5a73",
    "amber-0": "#5a2e1e",
    "amber-1": "#8a4a2a",
    "amber-2": "#c77a3a",
    "amber-3": "#f0a94a",
    "amber-4": "#ffd98a",
    "cyan-0": "#0c3b46",
    "cyan-1": "#1b6f7a",
    "cyan-2": "#3fb8b0",
    "cyan-3": "#7fe8e0",
    "beige-0": "#5c6364",
    "beige-1": "#99928b",
    "beige-2": "#cac3bc",
    "beige-3": "#e9d2bc",
    "wine-0": "#341d25",
    "wine-1": "#51212a",
    "wine-2": "#8a2f3c",
    "wine-3": "#c4505a",
    "skin-0": "#824e3a",
    "skin-1": "#917364",
    "skin-2": "#d89f73",
    "cat-0": "#100b17",
    "cat-1": "#1e1826",
    "cat-2": "#2a2839",
    "ivory": "#f3ead8",
    "teal": "#4fc3a1",
    "red": "#e0564a",
    # Basement v2 additions (art/stages/v2/palette-additions.md)
    "iron": "#1a1b2c",
    "mortar": "#24273b",
    "slate": "#2f3249",
    "weathered-slate": "#3d3f5a",
    "washed-slate": "#4f4f68",
    "concrete": "#574f60",
    "plaster": "#6f616e",
    "dry-plaster": "#86737d",
    "paper-shadow": "#a08482",
    "rust-shadow": "#41262b",
    "old-copper": "#653c38",
    "worn-leather": "#7d4f41",
    # Garage v2 additions (art/stages/v2-garage/palette-additions.md)
    "rain-shadow": "#244b5c",
    "rain-edge": "#498e99",
    # Coworking v2 additions (art/stages/v2-coworking/palette-additions.md)
    "wall-mauve": "#3d374e",
    "smoked-bronze": "#59434b",
    "neon-pink": "#e77b87",
    "plastic-leaf": "#365450",
    # Campus v2 additions (art/stages/v2-campus/palette-additions.md)
    "campus-shadow": "#383244",
    "campus-felt": "#39384e",
    "campus-glass": "#2b3958",
    "campus-coral": "#a2454f",
    # Orbital v2 additions (art/stages/v2-orbital/palette-additions.md)
    "orbital-ocean": "#101c39",
    "orbital-blue": "#2b527c",
    "orbital-rim": "#648fb1",
    "orbital-dawn": "#ffb57c",
}


def rgb(name):
    h = PALETTE[name]
    return tuple(int(h[i : i + 2], 16) for i in (1, 3, 5))
