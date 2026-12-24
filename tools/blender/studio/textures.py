"""Small textures drawn with numpy, so the build needs no downloaded images.
Only the project screenshots come from the portfolio itself."""
import math

import bpy
import numpy as np

from . import config as C

rng = np.random.default_rng(7)


def rgb(hex_color):
    h = hex_color.lstrip("#")
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def linear(hex_color):
    c = rgb(hex_color)
    return tuple(np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


def noise(h, w, fy, fx, seed):
    """Smooth value noise, fy by fx cells, tiling on both axes."""
    g = np.random.default_rng(seed).random((fy, fx))
    y, x = np.arange(h) * fy / h, np.arange(w) * fx / w
    y0, x0 = y.astype(int), x.astype(int)
    ty, tx = y - y0, x - x0
    ty, tx = (ty * ty * (3 - 2 * ty))[:, None], (tx * tx * (3 - 2 * tx))[None]
    y1, x1 = (y0 + 1) % fy, (x0 + 1) % fx
    a, b = g[np.ix_(y0, x0)], g[np.ix_(y0, x1)]
    c, d = g[np.ix_(y1, x0)], g[np.ix_(y1, x1)]
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty


def save(name, pixels):
    """Top-down float RGB(A) array to a PNG and a packed Blender image."""
    h, w = pixels.shape[:2]
    if pixels.shape[2] == 3:
        pixels = np.dstack([pixels, np.ones((h, w))])
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(np.clip(pixels[::-1], 0, 1).astype(np.float32).ravel())
    C.TEXTURES.mkdir(parents=True, exist_ok=True)
    img.filepath_raw = str(C.TEXTURES / f"{name}.png")
    img.file_format = "PNG"
    img.save()
    img.pack()
    return img


class Sheet:
    """A tiny antialiased drawing surface with a hand-drawn wobble."""

    def __init__(self, w, h, color):
        self.w, self.h = w, h
        self.px = np.ones((h, w, 3)) * rgb(color)
        self.y, self.x = np.mgrid[0:h, 0:w].astype(float)

    def _mix(self, mask, color):
        self.px = self.px * (1 - mask[..., None]) + rgb(color) * mask[..., None]

    def line(self, points, color, width=3.0, wobble=1.2, closed=False):
        pts = [np.array(p, float) for p in points]
        if closed:
            pts.append(pts[0])
        fine = []
        for a, b in zip(pts, pts[1:]):
            n = max(2, int(np.hypot(*(b - a)) / 16))
            for k in range(n):
                fine.append(a + (b - a) * k / n + rng.normal(0, wobble, 2) * (0 < k))
        fine.append(pts[-1])
        dist = np.full((self.h, self.w), 1e9)
        for a, b in zip(fine, fine[1:]):
            ab = b - a
            t = np.clip(((self.x - a[0]) * ab[0] + (self.y - a[1]) * ab[1]) / max(ab @ ab, 1e-6), 0, 1)
            dist = np.minimum(dist, np.hypot(self.x - a[0] - t * ab[0], self.y - a[1] - t * ab[1]))
        self._mix(np.clip(width / 2 + 0.5 - dist, 0, 1) * 0.92, color)

    def circle(self, cx, cy, r, color, width=None, **kw):
        if width:
            pts = [(cx + r * math.cos(a), cy + r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 26)]
            self.line(pts, color, width, **kw)
        else:
            self._mix(np.clip(r + 0.5 - np.hypot(self.x - cx, self.y - cy), 0, 1), color)

    def bar(self, x, y, w, h, color, r=0, alpha=1.0):
        r = min(r, w / 2, h / 2)
        qx = np.abs(self.x - x - w / 2) - w / 2 + r
        qy = np.abs(self.y - y - h / 2) - h / 2 + r
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r
        self._mix(np.clip(0.5 - d, 0, 1) * alpha, color)


def oak():
    n = 512
    grain = noise(n, n, 90, 3, 1) * 0.5 + noise(n, n, 34, 2, 2) * 0.35 + noise(n, n, 180, 6, 3) * 0.15
    rings = 0.5 + 0.5 * np.sin((noise(n, n, 5, 2, 4) * 5 + np.arange(n)[:, None] / n * 14) * 2 * np.pi)
    tone = (grain - 0.5) * 0.10 + (rings - 0.5) * 0.035
    return save("oak", rgb(C.PALETTE["oak"])[None, None] * (1 + tone[..., None] * np.array([1.0, 1.15, 1.4])))


def cork():
    n = 512
    base = noise(n, n, 60, 60, 11) * 0.5 + noise(n, n, 140, 140, 12) * 0.5
    fleck = (noise(n, n, 110, 110, 13) > 0.80).astype(float) * 0.16
    return save("cork", rgb(C.PALETTE["cork"])[None, None] * (0.93 + base * 0.16 - fleck)[..., None])


def rug():
    """Muted blue bands with a small check, after a woven krama scarf."""
    width, depth = C.RUG["left"] - C.RUG["right"], C.RUG["back"] - C.RUG["front"]
    w = 1024
    h = round(w * depth / width)
    y, x = np.mgrid[0:h, 0:w].astype(float)
    # Distance in from the edge, in metres.
    d = np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / w * width
    pale, blue, deep, cream = (rgb(C.PALETTE[k]) for k in ("blue_pale", "blue", "blue_deep", "cream"))
    cell = 0.0268 * w / width
    check = ((x // cell + y // cell) % 2)[..., None]
    # A sparse row-and-diamond motif for the quiet middle.
    mx, my = (x / (cell * 5)) % 1 - 0.5, (y / (cell * 5)) % 1 - 0.5
    diamond = (np.abs(mx) + np.abs(my) < 0.13)[..., None] * 1.0
    field = pale * (1 - 0.55 * diamond) + blue * 0.55 * diamond
    px = np.ones((h, w, 3)) * blue
    border = cream * (1 - check) + (blue * 0.65 + cream * 0.35) * check
    for lo, hi, color in ((0.085, 0.10, cream), (0.10, 0.234, border), (0.234, 0.249, cream), (0.249, 0.40, blue),
                          (0.40, 0.418, deep), (0.418, 9, field)):
        px = np.where(((d >= lo) & (d < hi))[..., None], color, px)
    weave = 1 + 0.022 * np.sin(y * np.pi / 2) + (noise(h, w, 200, 260, 21)[..., None][..., 0] - 0.5) * 0.07
    soft = 1 + (noise(h, w, 6, 8, 22) - 0.5) * 0.05
    return save("rug", px * (weave * soft)[..., None])


def sketches():
    """Four pinned sheets, one per quarter: each is an idea from a real project."""
    ink, blue, warm, paper = "#3f4654", C.PALETTE["blue_deep"], C.PALETTE["terracotta"], C.PALETTE["paper"]
    n = 384
    # PhumiYerng: a stilt house between sugar palms.
    a = Sheet(n, n, paper)
    a.line([(110, 190), (192, 112), (274, 190)], ink, 5)
    a.line([(128, 186), (128, 250), (256, 250), (256, 186)], ink, 4.5)
    for px in (138, 174, 210, 246):
        a.line([(px, 252), (px, 312)], ink, 4)
    a.line([(176, 248), (176, 208), (208, 208), (208, 248)], warm, 4)
    a.line([(214, 312), (232, 252)], ink, 3)
    for px, top in ((66, 118), (322, 96)):
        a.line([(px, 312), (px + 4, top)], ink, 4)
        for ang in range(0, 360, 40):
            a.line([(px + 4, top), (px + 4 + 34 * math.cos(math.radians(ang)), top + 28 * math.sin(math.radians(ang)))],
                   C.PALETTE["leaf_dark"], 4)
    a.line([(30, 314), (354, 314)], ink, 4)
    a.line([(60, 342), (150, 342)], blue, 3)
    # An app wireframe.
    b = Sheet(n, n, C.PALETTE["blue_pale"])
    b.line(_round(120, 44, 144, 296, 20), ink, 5, closed=True)
    b.line(_round(138, 78, 108, 74, 8), blue, 4, closed=True)
    b.line([(140, 148), (172, 112), (196, 136), (216, 118), (244, 148)], blue, 3)
    for k, width in enumerate((108, 84, 96)):
        b.line([(140, 178 + k * 20), (140 + width, 178 + k * 20)], ink, 4)
    b.line(_round(140, 254, 48, 44, 8), warm, 4, closed=True)
    b.line(_round(198, 254, 48, 44, 8), warm, 4, closed=True)
    b.line([(290, 130), (332, 104)], ink, 3)
    b.line([(286, 118), (290, 130), (304, 130)], ink, 3)
    b.line([(300, 92), (356, 92)], blue, 3)
    # FrostGuard: a watchtower with its range drawn round it.
    c = Sheet(n, n, paper)
    c.line([(156, 300), (166, 170), (218, 170), (228, 300)], ink, 5)
    c.line([(146, 170), (146, 138), (164, 138), (164, 152), (184, 152), (184, 138), (202, 138), (202, 152), (220, 152),
            (220, 138), (238, 138), (238, 170), (146, 170)], ink, 4.5)
    c.line([(192, 138), (192, 84), (236, 98), (192, 112)], blue, 4.5)
    c.line([(182, 300), (182, 262), (202, 262), (202, 300)], warm, 4)
    for k in range(18):
        ang = k * 20
        p = [(192 + 150 * math.cos(math.radians(q)), 300 + 40 * math.sin(math.radians(q))) for q in (ang, ang + 11)]
        c.line(p, blue, 3)
    for px, py in ((76, 238), (100, 214), (308, 232)):
        for q in (0, 60, 120):
            dx, dy = 13 * math.cos(math.radians(q)), 13 * math.sin(math.radians(q))
            c.line([(px - dx, py - dy), (px + dx, py + dy)], blue, 2.6, wobble=0.4)
    # The skills constellation.
    d = Sheet(n, n, C.PALETTE["cream"])
    stars = [(92, 118), (170, 82), (236, 150), (318, 108), (142, 222), (232, 252), (312, 226), (108, 312), (250, 330)]
    for i, j in ((0, 1), (1, 2), (2, 3), (0, 4), (4, 5), (2, 5), (5, 6), (3, 6), (4, 7), (5, 8)):
        d.line([stars[i], stars[j]], ink, 2.6)
    for k, (px, py) in enumerate(stars):
        d.circle(px, py, 15 if k in (2, 5) else 10, blue if k % 3 else warm)
        d.circle(px, py, 19 if k in (2, 5) else 14, ink, width=2.6, wobble=0.5)
    return save("sketches", np.vstack([np.hstack([a.px, b.px]), np.hstack([c.px, d.px])]))


def _round(x, y, w, h, r):
    pts = []
    for cx, cy, start in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
        pts += [(cx + r * math.cos(math.radians(start + k * 30)), cy + r * math.sin(math.radians(start + k * 30))) for k in range(4)]
    return pts


def landscape():
    """The framed print: sugar palms over rice fields."""
    w, h = 512, 416
    s = Sheet(w, h, "#cfdbe6")
    s.circle(330, 150, 46, "#e9c7a4")
    s.y0 = None
    for base, amp, color, seed in ((250, 16, "#a9bccd", 1), (290, 10, "#9fb097", 2), (340, 8, "#82987b", 3)):
        ridge = base + amp * np.sin(np.arange(w) / w * (5 + seed) + seed * 2)
        s._mix(np.clip(s.y - ridge[None], 0, 1), color)
    for px, foot, top in ((120, 330, 150), (176, 318, 190), (408, 340, 170)):
        s.line([(px, foot), (px + 5, top)], "#4c5b52", 6, wobble=0.6)
        for ang in range(0, 360, 30):
            s.line([(px + 5, top), (px + 5 + 36 * math.cos(math.radians(ang)), top + 30 * math.sin(math.radians(ang)))],
                   "#4f6b52", 7, wobble=0.8)
    return save("landscape", s.px)


def code_screen():
    """Still version of the code screen. The site draws a live one in its place."""
    w, h = 1024, 640
    s = Sheet(w, h, "#23262f")
    s.bar(0, 0, 150, h, "#1d2028")
    s.bar(150, 0, w, 44, "#1d2028")
    s.bar(150, 0, 190, 44, "#23262f")
    s.bar(176, 17, 110, 10, "#c9d6e2", 5)
    for k in range(9):
        s.bar(26 + (k % 3 > 0) * 16, 74 + k * 34, 60 + (k * 37) % 44, 9, "#5b6473", 4)
    colors = ["#d9a679", "#8fb1d6", "#a9c39a", "#c9d6e2", "#c79bb0"]
    r = np.random.default_rng(5)
    for k in range(19):
        x, y = 214 + int([0, 1, 1, 2, 2, 1, 0][k % 7]) * 34, 74 + k * 29
        s.bar(170, y + 2, 16, 7, "#454c5a", 3)
        for _ in range(int(r.integers(1, 5))):
            width = int(r.integers(40, 170))
            if x + width > w - 60:
                break
            s.bar(x, y, width, 11, colors[int(r.integers(0, 5))], 5)
            x += width + 14
    return save("code-screen", s.px)


SCREENS = {
    "mlmupc-hrm": "mlmupc-hrm.jpg",
    "phumiyerng": "phumiyerng.jpg",
    "modula-pos": "modulapos.png",
    "melodia": "spotify-clone.png",
    "frostguard": "Frostguard.png",
}


def project_screens():
    """Screen-sized copies of the real project images, cropped to 16:10."""
    out = C.OUT_WEB / "screens"
    out.mkdir(parents=True, exist_ok=True)
    images = {}
    w, h = 768, 480
    for key, source in SCREENS.items():
        img = bpy.data.images.load(str(C.PHOTOS / source))
        sw, sh = img.size
        scale = max(w / sw, h / sh)
        img.scale(max(w, round(sw * scale)), max(h, round(sh * scale)))
        sw, sh = img.size
        px = np.empty(sw * sh * 4, np.float32)
        img.pixels.foreach_get(px)
        px = px.reshape(sh, sw, 4)
        x, y = (sw - w) // 2, sh - h
        px = px[y:y + h, x:x + w]
        bpy.data.images.remove(img)
        small = bpy.data.images.new(f"screen-{key}", w, h)
        small.pixels.foreach_set(px.ravel())
        small.filepath_raw = str(out / f"{key}.webp")
        small.file_format = "WEBP"
        small.save(quality=80)
        small.pack()
        images[key] = small
    return images


PHONE_CROP = (86, 444, 504, 1408)  # the app itself, inside the mockup's bezel


def phone_screen():
    """PhumiYerng's real home screen, cut from the portfolio's own screenshot."""
    img = bpy.data.images.load(str(C.PHOTOS / "phumiyerng/km-1.jpg"))
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    x0, y0, x1, y1 = PHONE_CROP
    px = px.reshape(h, w, 4)[::-1][y0:y1, x0:x1]
    bpy.data.images.remove(img)
    big = bpy.data.images.new("phone-crop", x1 - x0, y1 - y0)
    big.pixels.foreach_set(px[::-1].ravel())
    big.scale(220, 512)
    small = np.empty(220 * 512 * 4, np.float32)
    big.pixels.foreach_get(small)
    bpy.data.images.remove(big)
    return save("phone-screen", small.reshape(512, 220, 4)[::-1].astype(float))
