"""Desk, chair, shelf and rug."""
import math

import bmesh
import bpy

from . import config as C
from . import materials as M
from . import textures as T
from .greybox import DESK_OUTLINE, DESK_RADII
from .mesh import B, box, clone, empty, grid, lathe, link, rounded_outline, slab

COLL = "Furniture"
FLOOR = -0.012  # the rug's top is y = 0, where the avatar's soles rest


def planar_uv(obj, scale=1.0, axes=(0, 1), offset=(0, 0)):
    """Maps a texture straight down two of the mesh's Blender axes."""
    mesh = obj.data
    layer = mesh.uv_layers.get("UVMap") or mesh.uv_layers.new(name="UVMap")
    sx, sy = scale if isinstance(scale, tuple) else (scale, scale)
    for loop in mesh.loops:
        co = mesh.vertices[loop.vertex_index].co
        layer.data[loop.index].uv = (co[axes[0]] * sx + offset[0], co[axes[1]] * sy + offset[1])


def desk():
    root = empty("Desk", COLL)
    top = slab("DeskTop", rounded_outline(DESK_OUTLINE, DESK_RADII, 9), C.DESK_THICK, M.flat("ivory", 0.62), COLL,
               (0, C.DESK_TOP - C.DESK_THICK, 0), bevel=0.014, segments=4, parent=root)
    oak = M.textured("oak", T.oak(), 0.8)
    height = C.DESK_TOP - C.DESK_THICK
    leg = lathe("DeskLeg_1", [(0, FLOOR), (0.021, FLOOR), (0.0225, FLOOR + 0.004), (0.036, height - 0.02), (0.036, height), (0, height)],
                oak, COLL, (0.93, 0, 0.06), seg=20, parent=root)
    planar_uv(leg, (2.0, 2.0), (2, 0))
    for i, (x, z) in enumerate(((0.565, 0.055), (-0.70, 0.455), (-0.70, 0.83), (0.93, 0.83)), 2):
        clone(leg, f"DeskLeg_{i}", COLL, (x, 0, z), parent=root)
    return top


def shelf():
    root = empty("Shelf", COLL)
    outline = [(0.80, C.WALL_Z), (1.43, C.WALL_Z), (1.43, C.WALL_Z - 0.215), (0.80, C.WALL_Z - 0.215)]
    board = slab("ShelfBoard", rounded_outline(outline, [0, 0, 0.05, 0.05]), 0.04, M.textured("oak", None, 0.8), COLL,
                 (0, C.SHELF_Y, 0), bevel=0.006, parent=root)
    planar_uv(board, 1.6)


def rug():
    left, right, back, front = (C.RUG[k] for k in ("left", "right", "back", "front"))
    w, d = left - right, back - front
    outline = rounded_outline([(left, front), (left, back), (right, back), (right, front)], 0.10, 8)
    obj = slab("Rug", outline, 0.012, M.textured("rug", T.rug(), 0.96, 0.1), COLL, (0, FLOOR, 0), bevel=0.005, segments=2)
    # Blender X is studio X, Blender Y is minus studio Z.
    planar_uv(obj, (1 / w, 1 / d), (0, 1), (-right / w, back / d))


def _shell():
    """One continuous seat and backrest, bent from a flat sheet."""
    path = [(0.150, 0.166), (0.135, 0.178), (0.10, 0.184), (0.02, 0.182), (-0.06, 0.180), (-0.110, 0.184), (-0.142, 0.200),
            (-0.160, 0.232), (-0.168, 0.29), (-0.174, 0.37), (-0.180, 0.45), (-0.185, 0.53), (-0.188, 0.585), (-0.189, 0.607)]
    n = 14
    rows = []
    for j, (z, y) in enumerate(path):
        back = max(0.0, (j - 6) / 7)
        half = 0.182 + 0.006 * back
        end = min(j, len(path) - 1 - j)
        half -= (0.030, 0.007, 0.0)[min(end, 2)]
        row = []
        for i in range(n + 1):
            u = i / n * 2 - 1
            # Slightly dished, so it reads as a shell and not a board.
            wrap = 0.020 * abs(u) ** 2.4
            row.append((u * half, y + (wrap * 0.7 if back == 0 else 0), z + (wrap * 0.9 if back else 0)))
        rows.append(row)
    return rows


def chair():
    """`Chair` rolls over the floor and `ChairSwivel` turns on the column."""
    root = empty("Chair", COLL, C.SEAT, size=0.2)
    swivel = empty("ChairSwivel", COLL, (0, 0, 0), parent=root, size=0.15)
    ivory, steel, dark = M.flat("ivory", 0.62), M.flat("steel", 0.42, 0.55, 0.5), M.flat("charcoal", 0.6)

    shell = grid("ChairShell", _shell(), ivory, COLL, parent=swivel, uv=False, solid=0.02)
    shell.modifiers["Solid"].offset = -1
    bevel = shell.modifiers.new("Bevel", "BEVEL")
    bevel.width, bevel.segments, bevel.limit_method, bevel.angle_limit = 0.008, 3, "ANGLE", math.radians(60)

    cushion = [(0.158, -0.135), (0.158, 0.135), (-0.158, 0.135), (-0.158, -0.135)]
    slab("ChairCushion", rounded_outline(cushion, 0.05, 6), 0.026, M.flat("blue", 0.95, 0, 0.15), COLL, (0, 0.196, 0),
         bevel=0.011, segments=4, parent=swivel)
    lathe("ChairColumn", [(0, 0.05), (0.017, 0.05), (0.017, 0.115), (0.024, 0.115), (0.024, 0.150), (0.060, 0.158), (0.060, 0.166), (0, 0.166)],
          steel, COLL, seg=20, parent=swivel)

    base = empty("ChairBase", COLL, parent=root)
    lathe("ChairHub", [(0, 0.040), (0.032, 0.040), (0.034, 0.066), (0.020, 0.074), (0, 0.074)], steel, COLL, seg=20, parent=base)
    arm = _star_arm(steel, base)
    wheel = _caster(dark, base)
    for k in range(5):
        yaw = 4 + k * 72  # leaves room for both feet, seated and rising
        s, c = math.sin(math.radians(yaw)), math.cos(math.radians(yaw))
        if k == 0:
            arm.rotation_euler = (0, 0, math.radians(yaw))
            wheel.location, wheel.rotation_euler = B((s * 0.168, 0, c * 0.168)), (0, 0, math.radians(yaw + 25))
        else:
            clone(arm, f"ChairArm_{k + 1}", COLL, yaw=yaw, parent=base)
            clone(wheel, f"ChairCaster_{k + 1}", COLL, (s * 0.168, 0, c * 0.168), yaw + 25 + k * 40, base)
    return root


def _star_arm(mat, parent):
    bm = bmesh.new()
    sections = ((0.022, 0.017, 0.044, 0.068), (0.168, 0.011, 0.044, 0.058), (0.182, 0.008, 0.045, 0.056))
    loops = [[bm.verts.new(B(p)) for p in ((-hw, y0, z), (hw, y0, z), (hw, y1, z), (-hw, y1, z))] for z, hw, y0, y1 in sections]
    for a, b in zip(loops, loops[1:]):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("ChairArm")
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new("ChairArm_1", mesh)
    mod = obj.modifiers.new("Bevel", "BEVEL")
    mod.width, mod.segments = 0.004, 2
    return link(obj, COLL, parent)


def _caster(mat, parent):
    """Twin wheels under a small hood, as one mesh."""
    bm = bmesh.new()
    seg, r = 16, 0.021
    for side in (-0.0095, 0.0095):
        rings = []
        for x, rr in ((-0.0065, r * 0.82), (-0.0045, r), (0.0045, r), (0.0065, r * 0.82)):
            rings.append([bm.verts.new(B((side + x, r + rr * math.cos(2 * math.pi * k / seg), rr * math.sin(2 * math.pi * k / seg)))) for k in range(seg)])
        for a, b in zip(rings, rings[1:]):
            for k in range(seg):
                m = (k + 1) % seg
                bm.faces.new((a[k], a[m], b[m], b[k]))
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("ChairCaster")
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    mesh.materials.append(mat)
    mesh.set_sharp_from_angle(angle=math.radians(40))
    return link(bpy.data.objects.new("ChairCaster_1", mesh), COLL, parent)


def build():
    desk()
    shelf()
    rug()
    chair()
