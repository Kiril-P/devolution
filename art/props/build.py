"""Build the upgrade props: PNGs, props.json and previews.

    python3 art/props/build.py

Writes frontend/src/assets/props/*.png, props/faces/*.png, props/props.json
and art/props/previews/*. See art/props/README.md and CONTRACT.md.
"""
import json
import os

from PIL import Image, ImageChops

from common import OUT_DIR, PREVIEW_DIR, ROOT, PALETTE, rgb
import room
import desk
import overlays
import faces

ASSETS = os.path.join(ROOT, "frontend", "src", "assets")
NAVY = (0x0E, 0x13, 0x2B, 255)

# ---------------------------------------------------------------------------
# manifest
# ---------------------------------------------------------------------------
def manifest():
    d, o = desk.OFFSETS, overlays.OFFSETS
    sx, sy, sw, sh = room.TV_SCREEN
    return {
        "mech-keyboard": {"file": "mech-keyboard.png", "w": 25, "h": 8, "frames": 4, "ms": 200,
                          "anchor": "desk", "x": d["mech-keyboard"][0], "y": d["mech-keyboard"][1],
                          "layer": "under"},
        "second-monitor": {"file": "second-monitor.png", "w": 26, "h": 29, "frames": 3, "ms": 450,
                           "anchor": "desk", "x": d["second-monitor"][0], "y": d["second-monitor"][1],
                           "layer": "under"},
        "standing-desk": {"file": "standing-desk.png", "w": 72, "h": 21, "frames": 2, "ms": 1200,
                          "anchor": "desk", "x": d["standing-desk"][0], "y": d["standing-desk"][1],
                          "layer": "under"},
        "payroll-software": {"file": "payroll-software.png", "w": 20, "h": 24, "frames": 4, "ms": 160,
                             "anchor": "desk", "x": d["payroll-software"][0],
                             "y": d["payroll-software"][1], "layer": "under"},
        "slack-huddles": {"file": "slack-huddles.png", "w": 14, "h": 22, "frames": 2, "ms": 500,
                          "anchor": "tv", "x": o["slack-huddles"][0], "y": o["slack-huddles"][1]},
        "zoom-license": {"file": "zoom-license.png", "w": 18, "h": 21, "frames": 1,
                         "anchor": "tv", "x": o["zoom-license"][0], "y": o["zoom-license"][1]},
        "stack-overflow": {"file": "stack-overflow.png", "w": 9, "h": 9, "frames": 1,
                           "anchor": "station:junior-dev", "x": o["stack-overflow"][0],
                           "y": o["stack-overflow"][1]},
        "invoice-template": {"file": "invoice.png", "w": 20, "h": 24, "frames": 1,
                             "anchor": "room", "room": "invoice"},
        "ci-pipeline": {"file": "ci-lamp.png", "w": 12, "h": 24, "frames": 6, "ms": 700,
                        "anchor": "room", "room": "ci-lamp"},
        "hourly-rates": {"file": "neon.png", "w": 56, "h": 16, "frames": 4, "ms": 250,
                         "anchor": "room", "room": "neon"},
        "kubernetes": {"file": "rack.png", "w": 28, "h": 56, "frames": 4, "ms": 300,
                       "anchor": "room", "room": "rack"},
        "four-day-week": {"file": "calendar.png", "w": 20, "h": 24, "frames": 1,
                          "anchor": "room", "room": "calendar"},
        "tv": {"file": "tv.png", "w": 56, "h": 36, "frames": 1, "anchor": "room", "room": "tv",
               "screen": {"x": sx, "y": sy, "w": sw, "h": sh},
               "idle": {"file": "tv-idle.png", "frames": 4, "ms": 400}},
        "sparkle": {"file": "sparkle.png", "w": 16, "h": 16, "frames": 6, "ms": 70},
    }


def write_manifest(m):
    """Contract style: one entry per line, keys in a fixed order."""
    lines = []
    for k, v in m.items():
        lines.append(f'  {json.dumps(k)}: {json.dumps(v)}')
    text = "{\n" + ",\n".join(lines) + "\n}\n"
    with open(os.path.join(OUT_DIR, "props.json"), "w") as fh:
        fh.write(text)
    json.loads(text)


# ---------------------------------------------------------------------------
# checks
# ---------------------------------------------------------------------------
ALLOWED = {rgb(k) for k in PALETTE}


def check(name, im, entry=None):
    for p in im.getdata():
        if p[3] not in (0, 255):
            raise ValueError(f"{name}: partial alpha")
        if p[3] and p[:3] not in ALLOWED:
            raise ValueError(f"{name}: off-palette {p}")
    if entry:
        w = entry["w"] * entry.get("frames", 1)
        assert im.size == (w, entry["h"]), (name, im.size, w, entry["h"])


# ---------------------------------------------------------------------------
# preview helpers
# ---------------------------------------------------------------------------
def load(rel):
    return Image.open(os.path.join(ASSETS, rel)).convert("RGBA")


def frame(im, i, w):
    return im.crop((i * w, 0, (i + 1) * w, im.height))


def up(im, s):
    return im.resize((im.width * s, im.height * s), Image.NEAREST)


def save_gif(frames, ms, path, scale=4, bg=NAVY):
    out = []
    for f in frames:
        card = Image.new("RGBA", f.size, bg)
        card.alpha_composite(f)
        out.append(up(card, scale).convert("RGB").quantize(colors=255, method=Image.Quantize.MEDIANCUT,
                                                            dither=Image.Dither.NONE))
    durs = ms if isinstance(ms, list) else [ms] * len(out)
    out[0].save(path, save_all=True, append_images=out[1:], duration=durs, loop=0, disposal=1)


def desk_composite(props, m, founder_frame=0, prop_frame=0, cat_frame=0, steam_frame=0,
                   names=None, pad=(24, 12)):
    """Founder desk with the given desk props, in the scene's draw order:
    desk, 'under' props, founder, 'over' props, cat, steam."""
    names = names if names is not None else [k for k, v in m.items() if v.get("anchor") == "desk"]
    px, py = pad
    c = Image.new("RGBA", (80 + 2 * px, 64 + 2 * py), (0, 0, 0, 0))
    c.alpha_composite(load("founder/desk.png"), (px, py))

    def put(layer):
        for n in names:
            e = m[n]
            if e.get("layer", "under") != layer:
                continue
            im = props[e["file"]]
            fr = frame(im, prop_frame % e["frames"], e["w"])
            c.alpha_composite(fr, (px + e["x"], py + e["y"]))

    put("under")
    c.alpha_composite(frame(load("founder/sheet.png"), founder_frame, 32), (px + 12, py + 16))
    put("over")
    c.alpha_composite(frame(load("founder/cat.png"), cat_frame, 24), (px + 33, py + 0))
    c.alpha_composite(frame(load("fx/steam.png"), steam_frame, 8), (px + 55, py + 24))
    return c


def tv_with_tiles(props, tiers, grain=True, speaking=None, overlays_on=(), idle=False):
    m = manifest()
    tv = props["tv.png"].copy()
    sx, sy, sw, sh = room.TV_SCREEN
    c = Image.new("RGBA", (56 + 24, 36 + 24), (0, 0, 0, 0))
    ox, oy = 12, 18
    c.alpha_composite(tv, (ox, oy))
    if idle:
        c.alpha_composite(frame(props["tv-idle.png"], 0, sw), (ox + sx, oy + sy))
    for i, t in enumerate(tiers[:8]):
        tx = ox + sx + 1 + (i % 4) * 11
        ty = oy + sy + 1 + (i // 4) * 11
        c.alpha_composite(props[f"faces/{t}.png"], (tx, ty))
        if grain:
            c.alpha_composite(props["faces/grain.png"], (tx, ty))
        if speaking == i:
            for k in range(-1, 11):
                for x, y in ((tx + k, ty - 1), (tx + k, ty + 10), (tx - 1, ty + k), (tx + 10, ty + k)):
                    c.putpixel((x, y), rgb("teal") + (255,))
    for n in overlays_on:
        e = m[n]
        c.alpha_composite(frame(props[e["file"]], 0, e["w"]), (ox + e["x"], oy + e["y"]))
    return c


# ---------------------------------------------------------------------------
# main
# ---------------------------------------------------------------------------
def main():
    os.makedirs(os.path.join(OUT_DIR, "faces", "large"), exist_ok=True)
    os.makedirs(PREVIEW_DIR, exist_ok=True)
    canvases = {}
    for mod in (room, desk, overlays, faces):
        canvases.update(mod.render())
    props = {k: v.image() for k, v in canvases.items()}
    m = manifest()
    by_file = {e["file"]: e for e in m.values()}
    for name, im in props.items():
        entry = by_file.get(name)
        if name == "tv-idle.png":
            entry = {"w": room.TV_SCREEN[2], "h": room.TV_SCREEN[3], "frames": 4}
        if name.startswith("faces/"):
            entry = {"w": 10, "h": 10, "frames": 1}
        if name.startswith("faces/large/"):
            entry = {"w": faces.LARGE, "h": faces.LARGE, "frames": 1}
            assert all(p[3] == 255 for p in im.getdata()), f"{name}: not opaque"
        check(name, im, entry)
        im.save(os.path.join(OUT_DIR, name))
    write_manifest(m)
    previews(props, m)
    print(f"wrote {len(props)} PNGs + props.json to {os.path.relpath(OUT_DIR, ROOT)}")


def previews(props, m):
    P = lambda n: os.path.join(PREVIEW_DIR, n)  # noqa: E731

    # ---- 6x sheet of every prop (all frames) and every face ----------------
    order = ["tv.png", "tv-idle.png", "invoice.png", "calendar.png", "neon.png", "ci-lamp.png",
             "rack.png", "mech-keyboard.png", "second-monitor.png", "standing-desk.png",
             "payroll-software.png", "slack-huddles.png", "zoom-license.png",
             "stack-overflow.png", "sparkle.png"]
    face_names = [f"faces/{t}.png" for t in faces.TIERS] + ["faces/grain.png"]
    gap = 3
    rows, row, rw = [], [], 0
    for n in order:
        im = props[n]
        if rw + im.width > 150 and row:
            rows.append(row)
            row, rw = [], 0
        row.append(im)
        rw += im.width + gap
    rows.append(row)
    rows.append([props[n] for n in face_names])
    W = max(sum(i.width + gap for i in r) for r in rows) + gap
    H = sum(max(i.height for i in r) + gap for r in rows) + gap
    sheet = Image.new("RGBA", (W, H), NAVY)
    y = gap
    for r in rows:
        x = gap
        for im in r:
            sheet.alpha_composite(im, (x, y))
            x += im.width + gap
        y += max(i.height for i in r) + gap
    up(sheet, 6).save(P("sheet-6x.png"))

    # ---- desk with every desk prop, 4x ------------------------------------
    bg = Image.new("RGBA", (128, 88), NAVY)
    before = bg.copy()
    before.alpha_composite(desk_composite(props, m, names=[]))
    after = bg.copy()
    after.alpha_composite(desk_composite(props, m))
    both = Image.new("RGBA", (128 * 2 + 4, 88), NAVY)
    both.alpha_composite(before, (0, 0))
    both.alpha_composite(after, (132, 0))
    up(both, 4).save(P("desk-4x.png"))
    # animated: typing founder, every desk prop running
    frs, durs = [], []
    for i in range(24):
        f = bg.copy()
        f.alpha_composite(desk_composite(props, m, founder_frame=2 + i % 4, prop_frame=i,
                                         cat_frame=i // 6 % 2, steam_frame=i % 6))
        frs.append(f)
        durs.append(160)
    save_gif(frs, durs, P("desk-4x.gif"))

    # ---- TV close-ups: idle, 8 tiles grainy, 8 tiles crisp + overlays ------
    tv_rows = [
        tv_with_tiles(props, [], idle=True),
        tv_with_tiles(props, faces.TIERS[:8], grain=True),
        tv_with_tiles(props, faces.TIERS[3:11], grain=False, speaking=2,
                      overlays_on=("slack-huddles", "zoom-license")),
    ]
    tvs = Image.new("RGBA", (sum(t.width for t in tv_rows) + 8, tv_rows[0].height), NAVY)
    x = 0
    for t in tv_rows:
        tvs.alpha_composite(t, (x, 0))
        x += t.width + 4
    up(tvs, 6).save(P("tv-6x.png"))

    # ---- junior-dev station before / after the Stack Overflow tab, 6x -------
    e = m["stack-overflow"]
    st = Image.new("RGBA", (2 * 52 + 4, 52), NAVY)
    for i in range(2):
        x = 2 + i * 54
        st.alpha_composite(load("tiers/junior-dev/station.png"), (x, 10))
        st.alpha_composite(frame(load("tiers/junior-dev/sheet.png"), 0, 32), (x, 2))
        if i:
            st.alpha_composite(props[e["file"]], (x + e["x"], 10 + e["y"]))
    up(st, 6).save(P("station-6x.png"))

    # ---- everything at 1x and 2x, to judge readability at real size ----------
    real = Image.new("RGBA", (300, 90), NAVY)
    real.alpha_composite(tv_with_tiles(props, faces.TIERS[:8], grain=False,
                                       overlays_on=("slack-huddles", "zoom-license")), (0, 0))
    x = 84
    for n in ("invoice.png", "calendar.png", "ci-lamp.png"):
        im = frame(props[n], 0, m[[k for k, v in m.items() if v["file"] == n][0]]["w"])
        real.alpha_composite(im, (x, 10))
        x += im.width + 6
    real.alpha_composite(frame(props["neon.png"], 0, 56), (84, 40))
    real.alpha_composite(frame(props["rack.png"], 0, 28), (150, 20))
    real.alpha_composite(desk_composite(props, m, founder_frame=3), (180, -4))
    real.save(P("real-1x.png"))
    up(real, 2).save(P("real-2x.png"))

    # ---- stage composites at 3x --------------------------------------------
    layout = {
        1: dict(founder=(200, 172), tv=(284, 128), invoice=(158, 108), stations=[],
                tiles=["intern", "intern", "intern"], grain=True, tvov=(),
                desk=["mech-keyboard"]),
        2: dict(founder=(308, 172), tv=(140, 124), invoice=(394, 86),
                stations=[("intern", 96 + 50 * i, 196) for i in range(3)],
                tiles=["junior-dev", "junior-dev", "junior-dev", "junior-dev", "junior-dev"],
                grain=True, tvov=("slack-huddles",), speaking=1,
                desk=["mech-keyboard", "second-monitor"]),
    }
    for n, L in layout.items():
        base = load(f"stages/{n}.png")
        light = load(f"stages/{n}-light.png")
        fg = load(f"stages/{n}-fg.png")
        # stage light: screen blend under the props (styles.css .scene__light)
        glow = Image.composite(light.convert("RGB"), Image.new("RGB", light.size, (0, 0, 0)),
                               light.getchannel("A"))
        sc = ImageChops.screen(base.convert("RGB"), glow).convert("RGBA")
        # room props
        sc.alpha_composite(props["invoice.png"], L["invoice"])
        tvx, tvy = L["tv"]
        sc.alpha_composite(props["tv.png"], (tvx, tvy))
        sx, sy, sw, sh = room.TV_SCREEN
        for i, t in enumerate(L["tiles"]):
            tx = tvx + sx + 1 + (i % 4) * 11
            ty = tvy + sy + 1 + (i // 4) * 11
            sc.alpha_composite(props[f"faces/{t}.png"], (tx, ty))
            if L["grain"]:
                sc.alpha_composite(props["faces/grain.png"], (tx, ty))
            if L.get("speaking") == i:
                for k in range(-1, 11):
                    for x, y in ((tx + k, ty - 1), (tx + k, ty + 10), (tx - 1, ty + k),
                                 (tx + 10, ty + k)):
                        sc.putpixel((x, y), rgb("teal") + (255,))
        for ov in L["tvov"]:
            e = m[ov]
            sc.alpha_composite(frame(props[e["file"]], 0, e["w"]), (tvx + e["x"], tvy + e["y"]))
        # stations
        for tier, x, y in L["stations"]:
            sc.alpha_composite(load(f"tiers/{tier}/station.png"), (x, y))
            sc.alpha_composite(frame(load(f"tiers/{tier}/sheet.png"), 2, 32), (x, y - 8))
        # founder desk
        fx, fy = L["founder"]
        sc.alpha_composite(desk_composite(props, m, founder_frame=3, names=L["desk"], pad=(24, 12)),
                           (fx - 24, fy - 12))
        # and again over everything at 35 % (.scene__light--over)
        over = ImageChops.screen(sc.convert("RGB"), glow).convert("RGBA")
        sc = Image.blend(sc, over, 0.35)
        sc.alpha_composite(fg)
        # sparkle on the newest thing (the invoice)
        ix, iy = L["invoice"]
        sc.alpha_composite(frame(props["sparkle.png"], 2, 16), (ix + 12, iy - 4))
        up(sc, 3).save(P(f"stage-{n}-3x.png"))

    # ---- animated GIFs ------------------------------------------------------
    for key, e in m.items():
        if e.get("frames", 1) < 2:
            continue
        im = props[e["file"]]
        frs = []
        for i in range(e["frames"]):
            fr = frame(im, i, e["w"])
            card = Image.new("RGBA", (fr.width + 4, fr.height + 4), NAVY)
            card.alpha_composite(fr, (2, 2))
            frs.append(card)
        save_gif(frs, e["ms"], P(f"{e['file'][:-4]}.gif"))
    idle = props["tv-idle.png"]
    sw = room.TV_SCREEN[2]
    frs = []
    for i in range(4):
        t = props["tv.png"].copy()
        t.alpha_composite(frame(idle, i, sw), room.TV_SCREEN[:2])
        frs.append(t)
    save_gif(frs, 400, P("tv-idle.gif"))
    large_faces_preview(props)


def large_faces_preview(props):
    """faces-large-6x.png: all 21x21 faces next to their 10x10 versions, and the
    TV with one and with two large tiles (screen + (1, 1) and + (23, 1)).
    faces-large-1x.png / -2x.png: the same at real size."""
    P = lambda n: os.path.join(PREVIEW_DIR, n)  # noqa: E731
    sx, sy, sw, sh = room.TV_SCREEN
    n = len(faces.TIERS)
    sheet = Image.new("RGBA", (n * 24 + 3, 24 + 13 + 40), NAVY)
    for i, t in enumerate(faces.TIERS):
        sheet.alpha_composite(props[f"faces/large/{t}.png"], (3 + i * 24, 3))
        sheet.alpha_composite(props[f"faces/{t}.png"], (3 + i * 24 + 5, 27))
    for k, pair in enumerate((["intern"], ["junior-dev", "senior-10x"],
                              ["mike", "alien"], ["ai-copilot", "singularity"])):
        tv = props["tv.png"].copy()
        for j, t in enumerate(pair):
            ox = 12 if len(pair) == 1 else 1 + j * 22    # one face: centred
            tv.alpha_composite(props[f"faces/large/{t}.png"], (sx + ox, sy + 1))
        sheet.alpha_composite(tv, (3 + k * 60, 39))
    up(sheet, 6).save(P("faces-large-6x.png"))
    sheet.save(P("faces-large-1x.png"))
    up(sheet, 2).save(P("faces-large-2x.png"))


if __name__ == "__main__":
    main()
