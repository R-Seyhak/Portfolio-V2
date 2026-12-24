"""Pinboard, books, plants, pencils, mug and the framed print."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import config as C
from . import materials as M
from . import textures as T
from .furniture import planar_uv
from .mesh import B, box, clone, empty, grid, lathe, link, rect, ring, rounded_outline, slab, tube

COLL = "Props"


def pinboard():
    cx, cy, w, h = 0.039, C.PINBOARD_Y, 1.144, 0.68
    root = empty("Pinboard", COLL, (cx, cy, C.WALL_Z))
    outer = rounded_outline(rect(w, h), 0.065, 8)
    inner = rounded_outline(rect(w - 0.07, h - 0.07), 0.036, 8)
    frame = ring("PinboardFrame", outer, inner, 0.040, M.textured("oak", None, 0.8), COLL, (0, 0, -0.042), bevel=0.007, parent=root)
    planar_uv(frame, 1.3, (0, 2))
    cork = slab("PinboardCork", rounded_outline(rect(w - 0.06, h - 0.06), 0.04, 6), 0.012, M.textured("cork", T.cork(), 0.95, 0.1), COLL,
                (0, 0, -0.022), axis="z", bevel=0, parent=root, smooth=False)
    planar_uv(cork, 1.5, (0, 2))
    paper = M.textured("sketches", T.sketches(), 0.92, 0.1, two_sided=True)
    #        x      y     size   tilt  quarter  pin colour
    notes = ((0.385, 0.085, 0.235, -4, 0, "pin"), (0.115, 0.045, 0.215, 5, 1, "blue_deep"),
             (-0.165, 0.110, 0.205, -3, 3, "terracotta"), (-0.405, -0.060, 0.235, 6, 2, "pin"))
    first_pin = None
    for i, (x, y, size, tilt, q, color) in enumerate(notes):
        z = -0.0245 - i * 0.0004
        _note(f"Note_{i + 1}", size, tilt, q, paper, root, (x, y, z), seed=i)
        a = math.radians(tilt)
        up = size / 2 - 0.022
        loc = (x - math.sin(a) * up, y + math.cos(a) * up, z - 0.001)
        pin = lathe(f"Pin_{i + 1}", [(0, 0.0), (0.0155, 0.0), (0.0165, 0.004), (0.011, 0.008), (0.0095, 0.020), (0.0165, 0.025), (0.0175, 0.029), (0.0155, 0.033), (0, 0.034)],
                    M.flat(color, 0.5), COLL, loc, 20, root)
        pin.rotation_euler = (math.radians(-90), 0, 0)  # points out of the wall, towards the room


def _note(name, size, tilt, quarter, mat, parent, loc, seed):
    """A sheet that lifts a little at its lower corners."""
    a = math.radians(tilt)
    n = 6
    u0, v0 = (quarter % 2) * 0.5, 0.5 - (quarter // 2) * 0.5
    rows = []
    for j in range(n + 1):
        row = []
        for i in range(n + 1):
            u, v = i / n, j / n
            x, y = (0.5 - u) * size, (v - 0.5) * size
            lift = 0.016 * (1 - v) ** 2.2 * (0.45 + 0.55 * abs(2 * (u if seed % 2 else 1 - u) - 0.4))
            row.append((x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a), -lift))
        rows.append(row)
    obj = grid(name, rows, mat, COLL, loc, parent=parent)
    for uv in obj.data.uv_layers["UVMap"].data:
        uv.uv = (u0 + 0.006 + uv.uv[0] * 0.488, v0 + 0.006 + uv.uv[1] * 0.488)
    obj.data.flip_normals() if obj.data.polygons[0].normal.y < 0 else None
    return obj


def books():
    root = empty("Books", COLL, (1.13, C.SHELF_Y + 0.040, C.WALL_Z - 0.105))
    pages = M.flat("paper", 0.95, 0, 0.1)
    x = 0.255
    specs = ((0.040, 0.262, 0.165, "blue_pale", 0), (0.052, 0.285, 0.172, "blue_deep", 0), (0.034, 0.245, 0.160, "cream", 0),
             (0.056, 0.272, 0.170, "terracotta", 0), (0.036, 0.236, 0.158, "sage", -7))
    for i, (t, h, d, color, tilt) in enumerate(specs, 1):
        book = empty(f"Book_{i}", COLL, (x - t / 2, 0, -0.004), parent=root)
        if tilt:
            book.rotation_euler = (0, math.radians(tilt), 0)
            book.location = B((x - t / 2 - 0.020, 0.003, -0.004))
        # A wrapped cover with a rounded spine facing the room.
        o = [(-t / 2, d / 2), (-t / 2, -d / 2 + 0.006), (0, -d / 2 - 0.004), (t / 2, -d / 2 + 0.006), (t / 2, d / 2),
             (t / 2 - 0.004, d / 2), (t / 2 - 0.004, -d / 2 + 0.010), (-t / 2 + 0.004, -d / 2 + 0.010), (-t / 2 + 0.004, d / 2)]
        r = [0.001, 0.006, 0.014, 0.006, 0.001, 0, 0, 0, 0]
        slab(f"Book_{i}_Cover", rounded_outline(o, r, 3), h, M.flat(color, 0.82), COLL, bevel=0.0015, segments=1, parent=book)
        box(f"Book_{i}_Pages", (t - 0.007, h - 0.012, d - 0.018), pages, COLL, (0, h / 2, 0.003), bevel=0, parent=book)
        x -= t + 0.002


def _leaf(name, length, width, droop, mat, rows=9, fold=0.22):
    """A blade that rises, then arcs over under its own weight."""
    line = []
    y = z = 0.0
    angle = math.radians(84)
    for j in range(rows + 1):
        t = j / rows
        half = width / 2 * (math.sin(math.pi * min(1.0, t * 0.88 + 0.10)) ** 0.75) * (1 - t ** 5)
        half = max(half, 0.0008)
        line.append([(-half, y + half * fold, z), (-half * 0.5, y + half * fold * 0.35, z), (0, y, z),
                     (half * 0.5, y + half * fold * 0.35, z), (half, y + half * fold, z)])
        step = length / rows
        angle -= droop / rows * (0.35 + 1.3 * t)
        y += step * math.sin(angle)
        z += step * math.cos(angle)
    return grid(name, line, mat, COLL, uv=False)


def plant():
    """The big floor plant, cropped by the right edge of the frame."""
    root = empty("Plant", COLL, (-1.215, 0, 0.60))
    f = -0.012
    lathe("PlantPot", [(0, f), (0.125, f), (0.140, f + 0.010), (0.180, 0.205), (0.186, 0.290), (0.198, 0.296), (0.204, 0.306), (0.204, 0.352),
                       (0.198, 0.362), (0.182, 0.362), (0.176, 0.352), (0.172, 0.318), (0, 0.318)], M.flat("ceramic", 0.6), COLL, seg=48, parent=root)
    lathe("PlantBand", [(0.1652, 0.112), (0.1672, 0.112), (0.1812, 0.206), (0.1846, 0.256), (0.182, 0.256)], M.flat("blue", 0.7), COLL, seg=48, parent=root)
    lathe("PlantSoil", [(0.176, 0.322), (0.12, 0.330), (0.05, 0.336), (0, 0.337)], M.flat("soil", 1.0, 0, 0.1), COLL, seg=24, parent=root)
    light, dark = M.flat("leaf", 0.62, two_sided=True), M.flat("leaf_dark", 0.62, two_sided=True)
    shapes = [_leaf("Leaf_A", 0.62, 0.150, 1.35, light), _leaf("Leaf_B", 0.52, 0.135, 1.75, dark), _leaf("Leaf_C", 0.70, 0.140, 0.85, light)]
    #         shape yaw  lean scale
    placed = ((0, 28, 22, 0.86), (1, 74, 34, 0.92), (2, 96, 4, 0.94), (0, 132, 26, 0.94), (1, 184, 26, 1.05), (0, 228, 20, 1.0),
              (1, 276, 30, 0.95), (2, 318, 6, 0.90), (1, 350, 36, 0.76))
    used = set()
    for i, (k, yaw, lean, scale) in enumerate(placed):
        leaf = shapes[k] if k not in used else clone(shapes[k], f"Leaf_{i}", COLL)
        used.add(k)
        r = 0.030
        leaf.parent = root
        leaf.location = B((r * math.sin(math.radians(yaw)), 0.322, r * math.cos(math.radians(yaw))))
        leaf.rotation_euler = (math.radians(lean), 0, math.radians(yaw))
        leaf.data = leaf.data.copy()
        leaf.data.transform(Matrix.Diagonal((scale, scale, scale, 1)))


def succulent():
    root = empty("ShelfPlant", COLL, (0.875, C.SHELF_Y + 0.040, C.WALL_Z - 0.115))
    lathe("ShelfPot", [(0, 0), (0.040, 0), (0.052, 0.010), (0.060, 0.045), (0.056, 0.082), (0.048, 0.092), (0.043, 0.090), (0.043, 0.080), (0, 0.080)],
          M.flat("ceramic", 0.55), COLL, seg=28, parent=root)
    leaf = _leaf("ShelfLeaf_0", 0.105, 0.034, 0.9, M.flat("leaf", 0.62, two_sided=True), rows=5, fold=0.45)
    for i, (yaw, lean) in enumerate(((0, 14), (72, 30), (144, 24), (216, 32), (288, 22), (36, 52), (180, 50), (250, 6))):
        obj = leaf if i == 0 else clone(leaf, f"ShelfLeaf_{i}", COLL)
        obj.parent = root
        obj.location = B((0, 0.080, 0))
        obj.rotation_euler = (math.radians(lean), 0, math.radians(yaw))


def pencils():
    root = empty("PencilHolder", COLL, (0.905, C.DESK_TOP, 0.50))
    lathe("PencilCup", [(0, 0), (0.040, 0), (0.043, 0.004), (0.043, 0.098), (0.041, 0.101), (0.038, 0.098), (0.038, 0.010), (0, 0.010)],
          M.flat("sage", 0.7), COLL, seg=28, parent=root)
    for i, (color, yaw, lean, length) in enumerate((("blue_deep", 40, 9, 0.165), ("terracotta", 160, 11, 0.150), ("oak_light", 275, 10, 0.158))):
        pencil = empty(f"Pencil_{i}", COLL, (0.012 * math.sin(math.radians(yaw)), 0.014, 0.012 * math.cos(math.radians(yaw))), parent=root)
        pencil.rotation_euler = (math.radians(lean), 0, math.radians(yaw))
        lathe(f"Pencil_{i}_Body", [(0, 0), (0.0068, 0), (0.0068, length)], M.flat(color, 0.6), COLL, seg=6, parent=pencil)
        lathe(f"Pencil_{i}_Wood", [(0.0068, length), (0.0022, length + 0.018)], M.flat("oak_light", 0.85), COLL, seg=6, parent=pencil)
        lathe(f"Pencil_{i}_Tip", [(0.0022, length + 0.018), (0, length + 0.024)], M.flat("graphite", 0.7), COLL, seg=6, parent=pencil)


def mug():
    root = empty("Mug", COLL, (0.53, C.DESK_TOP, 0.185), 40)
    lathe("MugBody", [(0, 0), (0.030, 0), (0.035, 0.004), (0.037, 0.020), (0.037, 0.078), (0.0355, 0.081), (0.033, 0.078), (0.033, 0.012), (0, 0.010)],
          M.flat("terracotta", 0.55), COLL, seg=32, parent=root)
    lathe("MugCoffee", [(0.033, 0.066), (0, 0.066)], M.flat("soil", 0.35), COLL, seg=24, parent=root)
    pts = [(0.035, 0.064, 0), (0.054, 0.062, 0), (0.062, 0.042, 0), (0.053, 0.022, 0), (0.034, 0.020, 0)]
    tube("MugHandle", pts, 0.0052, M.flat("terracotta", 0.55), COLL, parent=root, smooth_path=True)


def framed_print():
    w, h = 0.43, 0.348  # small and pale, so it stays in the background
    root = empty("FramedPrint", COLL, (-0.850 - w / 2, 1.170, C.WALL_Z))
    ring("PrintFrame", rounded_outline(rect(w, h), 0.045, 6), rounded_outline(rect(w - 0.060, h - 0.060), 0.022, 6), 0.034, M.flat("blue_pale", 0.95, 0, 0.1), COLL,
         (0, 0, -0.036), bevel=0.006, parent=root)
    art = slab("PrintArt", rounded_outline(rect(w - 0.052, h - 0.052), 0.022, 5), 0.008, M.textured("landscape", T.landscape(), 0.9, 0.1), COLL,
               (0, 0, -0.018), axis="z", bevel=0, parent=root, smooth=False)
    planar_uv(art, (-1 / w, 1 / h), (0, 2), (0.5, 0.5))


def build():
    pinboard()
    books()
    succulent()
    plant()
    pencils()
    mug()
    framed_print()
