"""Monitors, keyboard, mouse, phone, controller and lamp."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import config as C
from . import materials as M
from . import textures as T
from .mesh import B, box, clone, empty, lathe, link, rect, rounded_outline, slab, tube

COLL = "Electronics"


def screen_mesh(name, w, h, r, mat, parent, loc, steps=6):
    """A rounded picture surface facing -Z, with upright 0..1 UVs for the viewer."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    points = rounded_outline(rect(w, h), r, steps)
    center = bm.verts.new(B((0, 0, 0)))
    verts = [bm.verts.new(B((x, y, 0))) for x, y in points]
    for i in range(len(points)):
        j = (i + 1) % len(points)
        face = bm.faces.new((center, verts[j], verts[i]))
        for loop, (x, y) in zip(face.loops, ((0, 0), points[j], points[i])):
            loop[layer].uv = (0.5 - x / w, 0.5 + y / h)
    bm.normal_update()
    if bm.faces[:][0].normal.y < 0:  # must face -Z in the studio, +Y in Blender
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = B(loc)
    return link(obj, COLL, parent)


def monitor(name, spec, screen_name, mat):
    m = C.MONITOR
    (x, z), yaw = spec["center"], spec["yaw"]
    root = empty(name, COLL, (x, C.DESK_TOP, z), yaw)
    case, deep = M.flat("charcoal", 0.55), M.flat("charcoal_deep", 0.5)
    mid = m["bottom"] + m["h"] / 2 - C.DESK_TOP
    front, back = -m["depth"] / 2, m["depth"] / 2
    slab(f"{name}Case", rounded_outline(rect(m["w"], m["h"]), m["r"], 7), m["depth"], case, COLL, (0, mid, front), axis="z",
         bevel=0.009, segments=3, parent=root)
    slab(f"{name}Back", rounded_outline(rect(0.34, 0.24), 0.05, 5), 0.022, case, COLL, (0, mid - 0.02, back - 0.002), axis="z",
         bevel=0.01, segments=2, parent=root)
    b = m["bezel"]
    slab(f"{name}Glass", rounded_outline(rect(m["w"] - b * 1.5, m["h"] - b * 1.5), m["r"] - 0.012, 7), 0.002, deep, COLL,
         (0, mid, front - 0.0012), axis="z", bevel=0, parent=root)
    screen_mesh(screen_name, m["w"] - 2 * b, m["h"] - 2 * b, m["r"] - 0.022, mat, root, (0, mid, front - 0.0022))
    # Neck and foot
    neck = [(-0.045, 0), (0.045, 0), (0.036, mid - 0.02), (-0.036, mid - 0.02)]
    slab(f"{name}Neck", rounded_outline(neck, 0.006, 2), 0.022, case, COLL, (0, 0.008, back + 0.012), axis="z", bevel=0.004,
         segments=2, parent=root)
    foot = [(-0.125, -0.085), (0.125, -0.085), (0.105, 0.075), (-0.105, 0.075)]
    slab(f"{name}Foot", rounded_outline(foot, 0.022, 4), 0.011, case, COLL, (0, 0, back), bevel=0.004, segments=2, parent=root)
    return root


def keyboard():
    x, z = C.KEYBOARD["center"]
    w, d = C.KEYBOARD["w"], C.KEYBOARD["d"]
    mat = [(0.335, -0.095), (0.335, 0.108), (-0.395, 0.108), (-0.395, -0.095)]
    slab("DeskMat", rounded_outline([(px, z + pz) for px, pz in mat], 0.022, 5), 0.004, M.flat("blue_pale", 0.95, 0, 0.1), COLL,
         (0, C.DESK_TOP, 0), bevel=0.0015, segments=2)
    top = C.DESK_TOP + 0.004
    root = empty("Keyboard", COLL, (x, top, z))
    slab("KeyboardCase", rounded_outline(rect(w, d), 0.014, 4), 0.012, M.flat("blue", 0.7), COLL, bevel=0.004, segments=2, parent=root)
    pitch = 0.0272
    cap = _keycap(0.0232, M.flat("key", 0.7))
    rows = empty("Keycaps", COLL, parent=root)
    n = 0
    first = None
    for r in range(4):
        cols = 14 if r < 3 else 0
        for c in range(cols):
            n += 1
            loc = ((6.5 - c) * pitch, 0.0125, (1.5 - r) * pitch)
            if first is None:
                first = bpy.data.objects.new("Key_001", cap)
                first.location = B(loc)
                link(first, COLL, rows)
            else:
                clone(first, f"Key_{n:03d}", COLL, loc, parent=rows)
    zf = -1.5 * pitch
    for i, (cx, width, key) in enumerate(((6.0, 1.9, "blue_pale"), (3.9, 1.9, "blue_pale"), (0.0, 5.6, "key"), (-3.9, 1.9, "blue_pale"),
                                          (-6.0, 1.9, "terracotta"))):
        box(f"KeyWide_{i}", (pitch * width - 0.004, 0.0085, 0.0232), M.flat(key, 0.7), COLL, (cx * pitch, 0.0165, zf),
            bevel=0.0028, segments=2, parent=root)
    return root


def _keycap(size, mat):
    bm = bmesh.new()
    loops = []
    for s, y in ((size, 0.0), (size, 0.004), (size * 0.80, 0.0088)):
        pts = rounded_outline(rect(s, s), 0.0038, 2)
        loops.append([bm.verts.new(B((x, y, z))) for x, z in pts])
    for a, b in zip(loops, loops[1:]):
        for i in range(len(a)):
            j = (i + 1) % len(a)
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Keycap")
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    mesh.set_sharp_from_angle(angle=math.radians(50))
    mesh.materials.append(mat)
    return mesh


def mouse():
    x, z = C.MOUSE
    root = empty("Mouse", COLL, (x, C.DESK_TOP + 0.004, z))
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=12, radius=1)
    for v in bm.verts:
        v.co.z = max(v.co.z, -0.02)
        v.co = Vector((v.co.x * 0.030, v.co.y * 0.048, v.co.z * (0.030 - 0.006 * v.co.y)))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    mesh = bpy.data.meshes.new("MouseBody")
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    mesh.materials.append(M.flat("ivory", 0.5))
    link(bpy.data.objects.new("MouseBody", mesh), COLL, root)
    box("MouseWheel", (0.006, 0.010, 0.014), M.flat("blue", 0.6), COLL, (0, 0.026, 0.024), bevel=0.002, segments=2, parent=root)


def phone():
    """Leans on a small oak stand, turned towards the visitor."""
    # Placed so the avatar's shoulder hides all of it during the greeting, not all but one edge.
    root = empty("Phone", COLL, (0.690, C.DESK_TOP, 0.160), 47)
    oak = M.textured("oak", None, 0.8)
    box("PhoneStand", (0.080, 0.018, 0.070), oak, COLL, (0, 0.009, 0), bevel=0.005, parent=root)
    tilt = empty("PhoneBody", COLL, (0, 0.016, -0.010), parent=root)
    tilt.rotation_euler = (math.radians(18), 0, 0)  # leans back
    slab("PhoneCase", rounded_outline(rect(0.078, 0.164, 0, 0.082), 0.014, 5), 0.009, M.flat("graphite", 0.45), COLL, (0, 0, 0),
         axis="z", bevel=0.003, segments=2, parent=tilt)
    screen_mesh("PhoneScreen", 0.071, 0.157, 0.011, M.screen("phone", T.phone_screen()), tilt, (0, 0.082, -0.0006), 4)


def controller():
    root = empty("Controller", COLL, (-0.615, C.DESK_TOP, 0.505), 24)
    body = M.flat("blue_deep", 0.62)
    # Half of the top view, mirrored: shoulders, waist and a rounded grip.
    half = [(0, 0.036), (0.044, 0.038), (0.074, 0.026), (0.088, -0.008), (0.090, -0.046), (0.074, -0.060), (0.056, -0.046), (0.038, -0.020), (0, -0.016)]
    outline = half + [(-x, y) for x, y in reversed(half[1:-1])]
    outline = rounded_outline(outline[::-1], 0.012, 3)
    slab("ControllerBody", outline, 0.030, body, COLL, (0, 0.002, 0), bevel=0.012, segments=4, parent=root)
    dark, cream = M.flat("graphite", 0.6), M.flat("cream", 0.6)
    for i, (x, z) in enumerate(((0.050, 0.012), (-0.024, -0.004))):
        lathe(f"ControllerStick_{i}", [(0.0, 0.028), (0.006, 0.028), (0.006, 0.037), (0.0105, 0.038), (0.0105, 0.042), (0.007, 0.043), (0, 0.0415)],
              dark, COLL, (x, 0, z), 16, root)
    box("ControllerPadA", (0.022, 0.006, 0.0075), dark, COLL, (0.024, 0.033, -0.004), bevel=0.0015, segments=1, parent=root)
    box("ControllerPadB", (0.0075, 0.006, 0.022), dark, COLL, (0.024, 0.033, -0.004), bevel=0.0015, segments=1, parent=root)
    first = None
    for i, (dx, dz) in enumerate(((0.0115, 0), (-0.0115, 0), (0, 0.0115), (0, -0.0115))):
        loc = (-0.055 + dx, 0.030, 0.012 + dz)
        if first is None:
            first = lathe("ControllerButton_0", [(0, 0), (0.0052, 0), (0.0052, 0.005), (0.004, 0.0062), (0, 0.0062)], cream, COLL, loc, 12, root)
        else:
            clone(first, f"ControllerButton_{i}", COLL, loc, parent=root)


def _between(name, a, b, radius, mat, parent, seg=14):
    """A straight round bar between two points."""
    a, b = Vector(a), Vector(b)
    obj = lathe(name, [(0, 0), (radius, 0), (radius, (b - a).length), (0, (b - a).length)], mat, COLL, seg=seg, parent=parent)
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(B(b) - B(a))
    obj.location = B(a)
    return obj


def lamp():
    """Every joint is its own pivot: LampLower, LampUpper and LampHead."""
    root = empty("Lamp", COLL, (-0.735, C.DESK_TOP, 0.70))
    shade, steel = M.flat("terracotta", 0.6), M.flat("ivory_shade", 0.5)
    lathe("LampBase", [(0, 0), (0.066, 0), (0.068, 0.004), (0.066, 0.014), (0.058, 0.019), (0.012, 0.022), (0.010, 0.040), (0, 0.040)],
          shade, COLL, seg=32, parent=root)
    lower = empty("LampLower", COLL, (0, 0.036, 0), parent=root)
    elbow = (-0.105, 0.225, 0.045)
    _between("LampLowerArm", (0, 0, 0), elbow, 0.0065, steel, lower)
    upper = empty("LampUpper", COLL, elbow, parent=lower)
    wrist = (0.105, 0.195, -0.150)
    _between("LampUpperArm", (0, 0, 0), wrist, 0.0065, steel, upper)
    for name, parent in (("LampJointA", lower), ("LampJointB", upper)):
        ball = lathe(name, [(0, -0.013), (0.009, -0.009), (0.013, 0), (0.009, 0.009), (0, 0.013)], shade, COLL, seg=16, parent=parent)
        ball.data.shade_smooth()
    head = empty("LampHead", COLL, wrist, parent=upper)
    head.rotation_mode = "QUATERNION"
    aim = Vector((0.42, -1.0, -0.25)).normalized()  # shines down over the keyboard side of the desk
    head.rotation_quaternion = Vector((0, 0, -1)).rotation_difference(B(aim))
    lathe("LampShade", [(0.0, 0.032), (0.016, 0.032), (0.022, 0.024), (0.026, 0.004), (0.058, -0.052), (0.066, -0.070), (0.063, -0.070),
                        (0.055, -0.052), (0.023, 0.000), (0, 0.004)], M.flat("terracotta", 0.6), COLL, seg=32, parent=head)
    bulb = lathe("LampBulb", [(0, -0.056), (0.012, -0.053), (0.020, -0.042), (0.021, -0.032), (0.014, -0.016), (0.010, -0.004), (0, -0.002)],
                 M.glow("bulb", "cream", 0.6), COLL, seg=20, parent=head)
    empty("Anchor_LampLight", COLL, (0, -0.045, 0), parent=head)
    empty("Anchor_LampTarget", COLL, (0, -0.55, 0), parent=head)
    return bulb


def build(screens, code):
    monitor("MonitorLeft", C.MONITOR_LEFT, "ScreenLeft", M.screen("screen_left", screens["phumiyerng"]))
    monitor("MonitorRight", C.MONITOR_RIGHT, "ScreenRight", M.screen("screen_right", code))
    keyboard()
    mouse()
    phone()
    controller()
    lamp()
