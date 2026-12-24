"""Stage 1: plain boxes at the final positions, to settle the camera first."""
import math

import bpy

from . import config as C
from .mesh import box, rounded_outline, slab

DESK_OUTLINE = [(1.03, -0.06), (1.03, 0.93), (-0.84, 0.93), (-0.84, 0.34), (0.455, 0.34), (0.455, -0.06)]
DESK_RADII = [0.11, 0.05, 0.10, 0.12, 0.10, 0.11]


def build():
    def mat(name, value):
        m = bpy.data.materials.new(name)
        m.diffuse_color = (value, value, value, 1)
        m.use_nodes = True
        m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (value, value, value, 1)
        return m

    light, mid, dark = mat("GreyLight", 0.7), mat("GreyMid", 0.4), mat("GreyDark", 0.08)
    coll = "Greybox"
    slab("GB_Desk", rounded_outline(DESK_OUTLINE, DESK_RADII), C.DESK_THICK, light, coll,
         (0, C.DESK_TOP - C.DESK_THICK, 0))
    for x, z in ((0.93, 0.05), (0.56, 0.05), (-0.71, 0.45), (-0.71, 0.82)):
        box("GB_Leg", (0.055, 0.48, 0.055), mid, coll, (x, 0.24, z))
    for spec in (C.MONITOR_LEFT, C.MONITOR_RIGHT):
        (x, z), m = spec["center"], C.MONITOR
        box("GB_Monitor", (m["w"], m["h"], m["depth"]), dark, coll, (x, m["bottom"] + m["h"] / 2, z), spec["yaw"])
    box("GB_Pinboard", (1.144, 0.68, 0.035), mid, coll, (0.039, 1.592, C.WALL_Z - 0.02))
    box("GB_Shelf", (0.64, 0.045, 0.21), mid, coll, (1.11, 1.38, C.WALL_Z - 0.105))
    box("GB_Books", (0.26, 0.29, 0.16), light, coll, (1.24, 1.55, C.WALL_Z - 0.10))
    x, z = C.KEYBOARD["center"]
    box("GB_Keyboard", (C.KEYBOARD["w"], 0.018, C.KEYBOARD["d"]), light, coll, (x, C.DESK_TOP + 0.01, z))
    sx, _, sz = C.SEAT
    box("GB_Seat", (0.36, 0.045, 0.34), light, coll, (sx, 0.19, sz - 0.01))
    box("GB_ChairBack", (0.38, 0.42, 0.035), light, coll, (sx, 0.42, sz - 0.185))
    box("GB_ChairBase", (0.05, 0.17, 0.05), mid, coll, (sx, 0.085, sz))
    slab("GB_Rug", rounded_outline([(1.27, -1.38), (1.27, 0.33), (-1.02, 0.33), (-1.02, -1.38)], 0.10), 0.012, mid, coll)
    box("GB_Pot", (0.36, 0.40, 0.36), mid, coll, (-1.12, 0.20, 0.62))
