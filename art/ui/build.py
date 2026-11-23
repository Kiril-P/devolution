"""Render the DEVOLUTION pixel UI kit.

    python3 art/ui/build.py            # from the repo root

Writes PNGs to frontend/src/assets/ui/ (icons in ui/icons/), a 3x mock-up of
the game screen to art/ui/previews/kit.png (the basement scene with the HUD,
windows, cards, tooltip, banner and taskbar on top, all text set in the Devo
bitmap fonts from art/fonts/) and 6x close-ups to art/ui/previews/frames.png.
Also called by art/sprites/build.py. Needs only Pillow.
"""
import os
import sys

sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "sprites"))
sys.path.insert(0, os.path.join(os.path.dirname(HERE), "fonts"))

from PIL import Image  # noqa: E402

sys.path.insert(0, os.path.dirname(HERE))
from layout import founder  # noqa: E402

import icons  # noqa: E402
import kit  # noqa: E402
from bitmapfont import load as load_font  # noqa: E402
from pix import preview  # noqa: E402
from palette import rgb  # noqa: E402

BG = (0x05, 0x0A, 0x22, 255)  # night-0
ASSETS = os.path.join(ROOT, "frontend", "src", "assets")


def check_slices(name, canvas):
    """Every edge strip between the corners must be uniform along its stretch
    direction, or border-image would smear it."""
    t, r, b, l = kit.SLICES[name]
    W, H = canvas.w, canvas.h
    for y in range(H):
        if t <= y < H - b:
            continue
        row = [canvas.get(x, y) for x in range(l, W - r)]
        assert len(set(row)) == 1, f"{name}: top/bottom strip not uniform at y={y}"
    for x in range(W):
        if l <= x < W - r:
            continue
        col = [canvas.get(x, y) for y in range(t, H - b)]
        assert len(set(col)) == 1, f"{name}: side strip not uniform at x={x}"
    mid = {canvas.get(x, y) for x in range(l, W - r) for y in range(t, H - b)}
    assert len(mid) == 1, f"{name}: middle not flat"


def nine(im, slices, w, h):
    """Nearest-neighbour 9-slice stretch, like CSS border-image ... fill stretch."""
    t, r, b, l = slices
    W, H = im.size
    xs = [(0, l, l), (l, W - r, w - l - r), (W - r, W, r)]
    ys = [(0, t, t), (t, H - b, h - t - b), (H - b, H, b)]
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    oy = 0
    for y0, y1, th in ys:
        ox = 0
        for x0, x1, tw in xs:
            part = im.crop((x0, y0, x1, y1)).resize((tw, th), Image.NEAREST)
            out.alpha_composite(part, (ox, oy))
            ox += tw
        oy += th
    return out


# ---------------------------------------------------------------------------
# Game-screen mock-up (1x, 480x270 like the scene), shown at 3x
# ---------------------------------------------------------------------------
class Mock:
    def __init__(self, imgs, icon_imgs):
        self.imgs, self.icons = imgs, icon_imgs
        self.f = {n: load_font(n) for n in ("body", "label", "digits")}
        bg = os.path.join(ASSETS, "stages", "1.png")
        self.im = (Image.open(bg).convert("RGBA") if os.path.exists(bg)
                   else Image.new("RGBA", (480, 270), BG))

    def frame(self, name, x, y, w, h):
        self.im.alpha_composite(nine(self.imgs[name], kit.SLICES[name], w, h), (x, y))

    def put(self, img, x, y):
        self.im.alpha_composite(img, (x, y))

    def text(self, font, x, cap_top, s, col, tracking=0):
        """Draw with the top of the capitals at cap_top. Returns the end x."""
        f = self.f[font]
        return f.draw(self.im, x, cap_top - 1, s, rgb(col), tracking)

    def width(self, font, s, tracking=0):
        return self.f[font].width(s, tracking) - 1 - tracking


def kit_preview(imgs, icon_imgs):
    m = Mock(imgs, icon_imgs)
    I = icon_imgs

    # scene props with their contact shadows (shadow first, then the sprite)
    desk = os.path.join(ASSETS, "founder", "desk.png")
    if os.path.exists(desk):
        m.put(imgs["shadow-desk"], 200 + 6, 172 + 64 - 4)
        m.put(imgs["shadow-person"], 200 + 58, 172 + 64 - 3)   # under the pouf
        m.put(Image.open(desk).convert("RGBA"), 200, 172)
    station = os.path.join(ASSETS, "tiers", "intern", "station.png")
    if os.path.exists(station):
        m.put(imgs["shadow-desk"], 76 + 25 - 28, 196 + 40 - 4)
        m.put(Image.open(station).convert("RGBA"), 76, 196)

    # --- HUD ---------------------------------------------------------------
    hx, hy, hw, hh = 4, 3, 472, 26
    m.frame("hud", hx, hy, hw, hh)
    m.text("label", hx + 9, hy + 9, "DEVOLUTION", "amber-3", tracking=1)
    x = hx + 74
    for icon, value, col, ww in (("loc", "2.4K", "cyan-3", 48), ("cash", "$1,285", "amber-4", 62)):
        m.put(I[icon], x, hy + 5)
        m.frame("hud-well", x + 14, hy + 4, ww, 14)
        m.text("digits", x + 14 + 4, hy + 4 + 3, value, col)
        x += 14 + ww + 10
    m.put(I["rate"], x, hy + 5)
    x = m.text("body", x + 15, hy + 7, "+1.5 LoC/s", "cyan-3") + 6
    m.text("body", x, hy + 7, "+$0.75/s", "teal")
    for i, ic in enumerate(("stats", "settings")):
        m.put(I[ic], hx + hw - 2 - 5 - 14 * (2 - i) - 2, hy + 5)

    # --- PERMIT.TXT window -------------------------------------------------
    wx, wy, ww, wh = 6, 34, 152, 136
    m.frame("window-active", wx, wy, ww, wh)
    m.text("label", wx + 6, wy + 4, "PERMIT.TXT", "amber-4")
    m.put(imgs["window-lights"], wx + ww - 10 - 13, wy + 4)
    bx0, by0 = wx + 7, wy + 17
    m.text("label", bx0, by0, "CONSTRUCTION PERMIT", "amber-3", 1)
    m.text("label", bx0, by0 + 8, "THE GARAGE", "amber-3", 1)
    y = by0 + 18
    for line in ("Knock through the wall.", "Smells like oil and ambition.",
                 "Gives a desk to: Unpaid Intern."):
        m.text("body", bx0, y, line, "beige-3" if line[0] != "G" else "beige-1")
        y += 12
    # BUILD button
    lbl = "BUILD $500"
    btw = m.width("label", lbl, 1) + 12
    m.frame("button", bx0, y + 1, btw, 16)
    m.text("label", bx0 + 6, y + 1 + 5, lbl, "amber-0", 1)
    # stage path
    py = wy + wh - 7 - 2 - 4 - 16 - 2
    states = ("done", "active", "todo", "todo", "todo")
    for i, st in enumerate(states):
        px = bx0 + 2 + i * 27
        if i:
            col = "cyan-2" if states[i - 1] == "done" and st != "todo" else "night-4"
            for xx in range(px - 11, px):
                m.im.putpixel((xx, py + 8), rgb(col) + (255,))
                m.im.putpixel((xx, py + 9), rgb("night-0") + (255,))
        name = "stage-pip" if st == "todo" else f"stage-pip-{st}"
        m.put(imgs[name], px, py)
        m.put(I[f"stage-{i + 1}"], px + 2, py + 2)
    # tooltip over the active pip
    tip = "The Garage · $500"
    tw = m.width("body", tip) + 10
    tx, ty = bx0 + 2 + 27 + 8 - tw // 2 + 14, py - 18
    m.frame("tooltip", tx, ty, tw, 15)
    m.put(imgs["tooltip-tail"], bx0 + 2 + 27 + 6, ty + 15 - 2)
    m.text("body", tx + 5, ty + 4, tip, "ivory")

    # --- ROSTER.EXE window -------------------------------------------------
    rx, ry, rw, rh = 316, 34, 160, 144
    m.frame("window-active", rx, ry, rw, rh)
    m.text("label", rx + 6, ry + 4, "ROSTER.EXE", "amber-4")
    m.put(imgs["window-lights"], rx + rw - 10 - 13, ry + 4)
    cx, cw = rx + 6, rw - 6 - 9
    cards = (("card", "intern", "Unpaid Intern", "×3", "1.5 LoC/s"),
             ("card-hover", "junior-dev", "Junior Dev", "×1", "6 LoC/s"),
             ("card-locked", "senior-10x", "Senior 10x Dev", "", ""))
    cy = ry + 17
    for frame, portrait, name, n, rate in cards:
        h = 40
        m.frame(frame, cx, cy, cw, h)
        locked = frame == "card-locked"
        pp = os.path.join(ASSETS, "portraits", f"{portrait}.png")
        if os.path.exists(pp):
            p = Image.open(pp).convert("RGBA")
            if locked:  # silhouette: everything night-1
                px_ = p.load()
                for yy in range(p.height):
                    for xx in range(p.width):
                        if px_[xx, yy][3]:
                            px_[xx, yy] = rgb("cat-1") + (255,)
            m.frame("panel", cx + 4, cy + 3, 34, 34)
            m.put(p, cx + 5, cy + 4)
        tx0 = cx + 42
        if locked:
            m.text("body", tx0, cy + 6, name, "beige-1")
            m.put(I["lock"], tx0 - 1, cy + 18)
            m.text("label", tx0 + 13, cy + 22, "AT THE GARAGE", "dusk-3")
        else:
            e = m.text("body", tx0, cy + 5, name, "ivory")
            m.text("body", e + 3, cy + 5, n, "amber-3")
            m.text("body", tx0, cy + 17, rate, "cyan-3")
            # hire + lay off
            lbl = "HIRE $23"
            btw = m.width("label", lbl, 1) + 12
            m.frame("button", cx + cw - 5 - btw, cy + 20, btw, 16)
            m.text("label", cx + cw - 5 - btw + 6, cy + 25, lbl, "amber-0", 1)
            if frame == "card":
                lbl = "LAY OFF"
                sw = m.width("label", lbl) + 10
                m.frame("button-small", tx0, cy + 25, sw, 12)
                m.text("label", tx0 + 5, cy + 28, lbl, "ivory")
            else:
                sw = m.width("label", "REMOTE") + 6
                m.frame("badge-remote", tx0, cy + 27, sw, 9)
                m.text("label", tx0 + 3, cy + 29, "REMOTE", "amber-4")
        cy += h + 3

    # --- alarm banner (between the two windows) ------------------------------
    bx, by, bw, bh = 166, 36, 146, 30
    m.frame("banner-quiet", bx, by, bw, bh)
    m.text("label", bx + 240 - bx - m.width("label", "PAYROLL BOUNCED", 1) // 2, by + 7,
           "PAYROLL BOUNCED", "amber-4", 1)
    sub = "The team went quiet."
    m.text("body", 240 - m.width("body", sub) // 2, by + 15, sub, "ivory")

    # --- WRITE CODE key ------------------------------------------------------
    kx, ky = 132, 221
    m.frame("button-code", kx, ky, 70, 31)
    m.text("body", kx + 9, ky + 6, "Write code", "night-0")
    m.text("label", kx + 9, ky + 16, "SPACE", "cyan-0", 1)

    # --- taskbar -------------------------------------------------------------
    ty = 270 - 17
    m.frame("taskbar", 0, ty, 480, 17)
    x = 4
    for name, st in (("DEVOLUTION", "active"), ("ROSTER.EXE", "normal"),
                     ("UPGRADES.EXE", "hover"), ("STATS.TXT", "normal")):
        w = m.width("label", name, 1) + 12
        frame = "taskbar-button" if st == "normal" else f"taskbar-button-{st}"
        m.frame(frame, x, ty + 3, w, 13)
        dy = 1 if st == "active" else 0
        col = {"active": "amber-4", "hover": "ivory", "normal": "beige-2"}[st]
        m.text("label", x + 6, ty + 3 + 4 + dy, name, col, 1)
        x += w + 2
    clock = "The Basement  17:08"
    cw2 = m.width("body", clock) + 10
    m.frame("hud-well", 480 - 4 - cw2, ty + 3, cw2, 13)
    m.text("body", 480 - 4 - cw2 + 5, ty + 3 + 3, clock, "beige-2")
    return m.im.resize((m.im.width * 3, m.im.height * 3), Image.NEAREST)


FRAMES = ("window", "window-active", "panel", "button", "button-hover", "button-pressed",
          "button-disabled", "button-code", "button-code-hover", "button-code-pressed",
          "tab", "tab-active", "badge-supervised", "badge-remote", "badge-quiet",
          "cursor", "cursor-hand", None,
          "hud", "hud-well", "card", "card-hover", "card-locked", "tooltip", "tooltip-tail",
          "taskbar", "taskbar-button", "taskbar-button-hover", "taskbar-button-active",
          "button-small", "button-small-hover", "button-small-pressed", None,
          "banner-quiet", "banner-hazard", "stage-pip", "stage-pip-active", "stage-pip-done",
          "shadow-desk", "shadow-person")


def frames_sheet(imgs):
    rows, cur = [], []
    for k in FRAMES:
        if k is None:
            rows.append(cur)
            cur = []
        else:
            cur.append(imgs[k])
    rows.append(cur)
    W = max(sum(i.width + 2 for i in r) for r in rows)
    H = sum(max(i.height for i in r) + 3 for r in rows)
    sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    y = 0
    for r in rows:
        x = 0
        for i in r:
            sheet.alpha_composite(i, (x, y))
            x += i.width + 2
        y += max(i.height for i in r) + 3
    return preview(sheet, 6, rgb("night-2") + (255,))


# ---------------------------------------------------------------------------
# Scene bubble, milestone banner and sound icons: close-ups, a mock-up and a
# stage-1 composite with the walking / sitting cat (new files, so kit.png and
# frames.png stay as they were)
# ---------------------------------------------------------------------------
LABEL_INK = "night-1"


def bubble_image(imgs, s, font):
    """A finished scene bubble for Label text s: 9-slice body + tail. Returns
    (image, tail tip x, tail tip y) with the tip relative to the image."""
    tw = font.width(s)                      # includes the trailing 1px gap
    w, h = 3 + 1 + tw + 1 + 3, 14           # padding 0 1px, line-height 8
    im = Image.new("RGBA", (w, h + 3), (0, 0, 0, 0))
    im.alpha_composite(nine(imgs["bubble"], kit.SLICES["bubble"], w, h), (0, 0))
    im.alpha_composite(imgs["bubble-tail"], (4, h - 1))
    font.draw(im, 4, 3, s, rgb(LABEL_INK))
    return im, 4, h + 2


def scene_frames_sheet(imgs, icon_imgs):
    names = ("bubble", "bubble-tail", "banner-milestone")
    row = [imgs[n] for n in names] + [icon_imgs["sound"], icon_imgs["sound-off"]]
    W = sum(i.width + 2 for i in row)
    H = max(i.height for i in row)
    sheet = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    x = 0
    for i in row:
        sheet.alpha_composite(i, (x, 0))
        x += i.width + 2
    return preview(sheet, 6, rgb("night-2") + (255,))


def scene_mock(imgs, icon_imgs):
    """2x scene-scale mock: bubbles of a few lengths, the milestone banner next
    to the alarm banner, and the sound toggle in the HUD corner."""
    lab, body = load_font("label"), load_font("body")
    im = Image.new("RGBA", (240, 100), rgb("night-3") + (255,))
    for y in range(52, 100):
        for x in range(240):
            im.putpixel((x, y), rgb("weathered-slate") + (255,))
    x = 6
    for s in ("YOU'RE ON MUTE", "MRRP", "SHIPPED IT"):
        b, _, _ = bubble_image(imgs, s, lab)
        im.alpha_composite(b, (x, 6))
        x += b.width + 6
    for i, (name, title, col, sub) in enumerate((
            ("banner-milestone", "FIRST HIRE", "amber-4", "Someone to blame."),
            ("banner-quiet", "PAYROLL BOUNCED", "amber-4", "The team went quiet."))):
        bx, by, bw, bh = 6 + i * 116, 60, 110, 30
        im.alpha_composite(nine(imgs[name], kit.SLICES[name], bw, bh), (bx, by))
        cx = bx + (bw - 2) // 2
        lab.draw(im, cx - (lab.width(title, 1) - 1) // 2, by + 6, title, rgb(col), 1)
        body.draw(im, cx - (body.width(sub) - 1) // 2, by + 14, sub, rgb("ivory"))
    for i, n in enumerate(("sound", "sound-off")):
        im.alpha_composite(icon_imgs[n], (200 + i * 16, 30))
    return im.resize((im.width * 4, im.height * 4), Image.NEAREST)


def stage1_life(imgs, frame_cat_walk=0, cat_x=300, sit_frame=0):
    """Stage 1 at 1x with the founder desk, the cat sitting on the CRT, a cat
    walking on the rug (with its contact shadow) and the cat telling the
    founder he's on mute. Light layers as in styles.css."""
    from PIL import ImageChops

    def load(rel):
        return Image.open(os.path.join(ASSETS, rel)).convert("RGBA")

    base = load("stages/1.png")
    light = load("stages/1-light.png")
    glow = Image.composite(light.convert("RGB"), Image.new("RGB", light.size, (0, 0, 0)),
                           light.getchannel("A"))
    sc = ImageChops.screen(base.convert("RGB"), glow).convert("RGBA")
    dx, dy = founder(1)                                    # layout.json, stage 1
    sc.alpha_composite(imgs["shadow-desk"], (dx + 6, dy + 60))
    sc.alpha_composite(load("founder/desk.png"), (dx, dy))
    sc.alpha_composite(load("founder/sheet.png").crop((64, 0, 96, 48)), (dx + 12, dy + 16))
    sc.alpha_composite(load("fx/steam.png").crop((0, 0, 8, 12)), (dx + 55, dy + 24))
    sit = load("founder/cat-sit.png").crop((sit_frame * 24, 0, sit_frame * 24 + 24, 16))
    sc.alpha_composite(sit, (dx + 33, dy))                 # same spot as the sleeping cat
    feet = 246                                             # floor row under the paws
    walk = load("founder/cat-walk.png").crop((frame_cat_walk * 24, 0,
                                              frame_cat_walk * 24 + 24, 16))
    sc.alpha_composite(imgs["shadow-person"], (cat_x, feet - 1))
    sc.alpha_composite(walk, (cat_x, feet - 15))
    over = ImageChops.screen(sc.convert("RGB"), glow).convert("RGBA")
    sc = Image.blend(sc, over, 0.35)
    sc.alpha_composite(load("stages/1-fg.png"))
    b, tx, ty = bubble_image(imgs, "YOU'RE ON MUTE", load_font("label"))
    sc.alpha_composite(b, (dx + 33 + 14 - tx, dy + 0 - ty))   # tip above the cat's ear
    return sc


def save_scene_gif(imgs, path):
    frames = []
    for t in range(36):
        im = stage1_life(imgs, t % 6, 250 + t * 2, (0, 0, 0, 1, 1, 0, 0, 0, 2, 0, 0, 3)[t % 12])
        im = im.crop((160, 140, 400, 262))
        frames.append(im.resize((im.width * 3, im.height * 3), Image.NEAREST).convert("RGB")
                      .quantize(colors=255, method=Image.Quantize.MEDIANCUT,
                                dither=Image.Dither.NONE))
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=110, loop=0,
                   disposal=1)


def main():
    out_imgs = {}
    for rel, canvas in kit.render().items():
        name = os.path.basename(rel)[:-4]
        if name in kit.SLICES:
            check_slices(name, canvas)
        im = canvas.image()
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        im.save(path)
        out_imgs[name] = im
        print(f"wrote {rel} ({im.width}x{im.height})")
    icon_imgs = {}
    for name, canvas in icons.render().items():
        im = canvas.image()
        rel = f"frontend/src/assets/ui/icons/{name}.png"
        path = os.path.join(ROOT, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        im.save(path)
        icon_imgs[name] = im
    print(f"wrote {len(icon_imgs)} icons to frontend/src/assets/ui/icons/")
    prev = os.path.join(HERE, "previews")
    os.makedirs(prev, exist_ok=True)
    kit_preview(out_imgs, icon_imgs).save(os.path.join(prev, "kit.png"))
    frames_sheet(out_imgs).save(os.path.join(prev, "frames.png"))
    print("previews: art/ui/previews/kit.png (3x game-screen mock), frames.png (6x)")
    scene_frames_sheet(out_imgs, icon_imgs).save(os.path.join(prev, "frames-scene.png"))
    scene_mock(out_imgs, icon_imgs).save(os.path.join(prev, "scene-mock-4x.png"))
    if os.path.exists(os.path.join(ASSETS, "founder", "cat-walk.png")):
        st = stage1_life(out_imgs)
        st.resize((st.width * 3, st.height * 3), Image.NEAREST).save(
            os.path.join(prev, "stage-1-cat-3x.png"))
        save_scene_gif(out_imgs, os.path.join(prev, "stage-1-cat-3x.gif"))
    print("previews: frames-scene.png (6x), scene-mock-4x.png, stage-1-cat-3x.png/.gif")


if __name__ == "__main__":
    main()
