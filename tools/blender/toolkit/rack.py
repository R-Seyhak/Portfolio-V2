"""02 Backend. An open cabinet with five modules that slide into place, one after another."""
import bpy

from studio import materials as M
from studio.mesh import B, box, clone, empty, lathe, link, rect, ring, rounded_outline, slab

from . import config as C
from .common import key, logo

NAME = "ServerRack"
SHADED = ("RackShell", "RackBase", "RackFace")
REACH = 0.07
SHADOW = {"size": (0.74, 0.60), "center": (0, 0), "reach": 0.20, "parent": "RackTurn"}
KEEP = ("RackFace", "RackVent", "RackLed", "RackLogo", "RackRail")

# Top to bottom. The two pairs share a module: frameworks that run on Node.js, and C with C++.
MODULES = (("Node.js",), ("Express", "NestJS"), ("Python",), ("Java",), ("C++", "C"))
EXPECTED = tuple(f"RackSlide_{i + 1}" for i in range(len(MODULES))) + ("RackLed_1", "RackRail_1")

LEDS = 6
FACE_W, FACE_H, GAP = 0.408, 0.0835, 0.0085


def build():
    r = C.RACK
    shell, deep = M.flat("charcoal", 0.62, 0, 0.3), M.flat("charcoal_deep", 0.6)
    housing, shade = M.flat("housing", 0.68), M.flat("housing_shade", 0.7)
    vent, led = M.flat("vent", 0.7), M.flat("led", 0.45)
    root = empty(NAME, NAME)
    turn = empty("RackTurn", NAME, parent=root)
    w, d, h = r["w"], r["d"], r["h"]
    foot, wall = 0.018, 0.018
    # The shell is a rounded frame around the modules, with a back.
    outer = rounded_outline(rect(w, h, 0, foot + h / 2), 0.034, 7)
    inner = rounded_outline(rect(w - 2 * wall, h - 2 * wall, 0, foot + h / 2), 0.018, 7)
    ring("RackShell", outer, inner, d, shell, NAME, (0, 0, -d / 2), axis="z", bevel=0.005, segments=3, parent=turn)
    slab("RackShellBack", rounded_outline(rect(w - 0.02, h - 0.02, 0, foot + h / 2), 0.026, 6), 0.012, deep, NAME, (0, 0, -d / 2 + 0.006),
         axis="z", bevel=0, parent=turn)
    for i, (x, z) in enumerate(((-1, 1), (1, 1), (-1, -1), (1, -1))):
        lathe(f"RackBase_{i}", [(0, 0), (0.017, 0), (0.019, 0.003), (0.019, foot + 0.004), (0, foot + 0.004)], deep, NAME,
              (x * (w / 2 - 0.05), 0, z * (d / 2 - 0.045)), 20, turn)

    top = foot + h - wall - GAP - FACE_H / 2
    front = d / 2 - 0.004
    first = {}
    for i, tools in enumerate(MODULES):
        n = i + 1
        y = top - i * (FACE_H + GAP)
        module = empty(f"RackModule_{n}", NAME, (0, y, front), parent=turn)  # the clip moves this one
        slide = empty(f"RackSlide_{n}", NAME, parent=module)  # and the site moves this one
        slide["tools"] = "|".join(tools)
        if not first:
            first["face"] = slab("RackFace_1", rounded_outline(rect(FACE_W, FACE_H), 0.011, 5), 0.24, housing, NAME, (0, 0, -0.238), axis="z",
                                 bevel=0.0035, segments=3, parent=slide)
            first["grip"] = slab("RackVentGrip_1", rounded_outline(rect(0.006, 0.044), 0.003, 3), 0.007, shade, NAME, (-FACE_W / 2 + 0.014, 0, 0.001),
                                 axis="z", bevel=0.0015, segments=2, parent=slide)
        else:
            clone(first["face"], f"RackFace_{n}", NAME, (0, 0, -0.238), parent=slide)
            clone(first["grip"], f"RackVentGrip_{n}", NAME, (-FACE_W / 2 + 0.014, 0, 0.001), parent=slide)
        # Logos on the left, a field of vents in the middle, indicators on the right.
        for k, tool in enumerate(tools):
            logo(f"RackLogo_{n}_{k + 1}", "backend", tool, 0.047, NAME, (-0.146 + k * 0.066, 0, 0.0026), slide)
        begin = -0.146 + len(tools) * 0.066 - 0.018
        _vents(n, slide, begin, 0.104, vent)
        for k in range(LEDS):
            name, at = f"RackLed_{i * LEDS + k + 1}", (0.128 + k * 0.0118, 0.0, 0.0018)
            if "led" not in first:
                first["led"] = _stud(name, 0.0033, led, at, slide)
            else:
                clone(first["led"], name, NAME, at, parent=slide)
    # A column of small lights down the frame: requests travel along it to a module and back.
    steps = 22
    for k in range(steps):
        at = (-w / 2 + wall / 2, top + FACE_H / 2 - 0.006 - k * (h - 2 * wall - 0.02) / (steps - 1), d / 2 + 0.0002)
        if "rail" not in first:
            first["rail"] = _stud("RackRail_1", 0.0021, led, at, turn)
        else:
            clone(first["rail"], f"RackRail_{k + 1}", NAME, at, parent=turn)
    return root


def _stud(name, radius, mat, loc, parent):
    """A small round light, domed towards the visitor."""
    obj = lathe(name, [(radius, 0), (radius * 0.94, radius * 0.45), (radius * 0.55, radius * 0.8), (0, radius * 0.9)], mat, NAME, (0, 0, 0), 12)
    obj.data.transform(__import__("mathutils").Matrix.Rotation(1.5707963, 4, "X"))
    obj.location = B(loc)
    obj.parent = parent
    return obj


def _vents(n, parent, left, right, mat):
    """Short upright slots, joined into one mesh per module."""
    import bmesh
    bm = bmesh.new()
    count = int((right - left) / 0.0088)
    for i in range(count):
        x = left + (i + 0.5) * (right - left) / count
        for y in (-0.0165, 0.0165):
            points = rounded_outline(rect(0.0036, 0.0255, x, y), 0.0017, 3)
            bm.faces.new([bm.verts.new(B((px, py, 0.0024))) for px, py in points])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.normal_update()
    if bm.faces[:][0].normal.y > 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"RackVent_{n}")
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    return link(bpy.data.objects.new(f"RackVent_{n}", mesh), NAME, parent)


def animate():
    """Each module glides in from the front, a beat after the one above it."""
    turn = bpy.data.objects["RackTurn"]
    key(turn, 0, turn=(0, C.RACK["yaw"] + 14, 0))
    key(turn, C.CLIP, turn=(0, C.RACK["yaw"], 0))
    for i in range(len(MODULES)):
        module = bpy.data.objects[f"RackModule_{i + 1}"]
        rest = module.location.copy()
        x, y, z = rest.x, rest.z, -rest.y
        start = i * 3.6
        key(module, 0, loc=(x, y, z + 0.15))
        key(module, start, loc=(x, y, z + 0.15))
        key(module, start + 15, loc=(x, y, z))
        key(module, C.CLIP, loc=(x, y, z))
