"""Modelling helpers. All inputs are in studio axes (see config.py)."""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

# Studio (Y up) to Blender (Z up). The glTF exporter applies the inverse.
TO_BLENDER = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def B(p):
    return Vector((p[0], -p[2], p[1]))


def collection(name):
    found = bpy.data.collections.get(name)
    if not found:
        found = bpy.data.collections.new(name)
        bpy.context.scene.collection.children.link(found)
    return found


def link(obj, coll, parent=None):
    collection(coll).objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def empty(name, coll, loc=(0, 0, 0), yaw=0.0, parent=None, size=0.05):
    obj = bpy.data.objects.new(name, None)
    obj.empty_display_size = size
    obj.location = B(loc)
    obj.rotation_euler = (0, 0, math.radians(yaw))
    return link(obj, coll, parent)


def rounded_outline(points, radii, steps=6):
    """Rounds each corner of a 2D polygon with its own radius."""
    n = len(points)
    radii = [radii] * n if isinstance(radii, (int, float)) else radii
    out = []
    for i in range(n):
        p = Vector(points[i])
        a = (Vector(points[i - 1]) - p)
        b = (Vector(points[(i + 1) % n]) - p)
        r = radii[i]
        if r <= 1e-5:
            out.append(tuple(p))
            continue
        a_len, b_len = a.length, b.length
        a.normalize()
        b.normalize()
        half = a.angle(b) / 2
        cut = min(r / math.tan(half), a_len * 0.499, b_len * 0.499)
        r = cut * math.tan(half)
        center = p + (a + b).normalized() * (r / math.sin(half))
        start = p + a * cut - center
        end = p + b * cut - center
        sweep = start.angle_signed(end)
        for k in range(steps + 1):
            ang = -sweep * k / steps
            c, s = math.cos(ang), math.sin(ang)
            out.append((center.x + start.x * c - start.y * s, center.y + start.x * s + start.y * c))
    return out


def rect(w, h, cx=0.0, cy=0.0):
    return [(cx - w / 2, cy - h / 2), (cx + w / 2, cy - h / 2), (cx + w / 2, cy + h / 2), (cx - w / 2, cy + h / 2)]


def _finish(name, bm, mat, coll, parent, loc, yaw, bevel, segments, smooth, limit=40):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = B(loc)
    obj.rotation_euler = (0, 0, math.radians(yaw))
    link(obj, coll, parent)
    if bevel:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(limit)
        mod.harden_normals = False
    if smooth:
        mesh.shade_smooth()
        if bevel:
            normals = obj.modifiers.new("Normals", "WEIGHTED_NORMAL")
            normals.keep_sharp = True
            normals.weight = 80
    return obj


def slab(name, outline, thick, mat, coll, loc=(0, 0, 0), yaw=0.0, axis="y", bevel=0.006,
         segments=3, parent=None, smooth=True):
    """Extrudes a 2D outline. axis 'y' lies flat (outline is x,z), axis 'z' faces the
    room like a wall panel (outline is x,y). The extrusion grows along +axis."""
    bm = bmesh.new()
    to3 = (lambda u, v, w: B((u, w, v))) if axis == "y" else (lambda u, v, w: B((u, v, w)))
    low = [bm.verts.new(to3(u, v, 0)) for u, v in outline]
    high = [bm.verts.new(to3(u, v, thick)) for u, v in outline]
    n = len(outline)
    bm.faces.new(low)
    bm.faces.new(list(reversed(high)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((low[j], low[i], high[i], high[j]))
    return _finish(name, bm, mat, coll, parent, loc, yaw, bevel, segments, smooth)


def ring(name, outer, inner, thick, mat, coll, loc=(0, 0, 0), yaw=0.0, axis="z", bevel=0.004,
         segments=3, parent=None):
    """A frame: `outer` minus `inner`, two outlines with the same number of points."""
    assert len(outer) == len(inner)
    bm = bmesh.new()
    to3 = (lambda u, v, w: B((u, w, v))) if axis == "y" else (lambda u, v, w: B((u, v, w)))
    loops = [[bm.verts.new(to3(u, v, w)) for u, v in line]
             for line, w in ((outer, 0), (outer, thick), (inner, thick), (inner, 0))]
    n = len(outer)
    for a in range(4):
        la, lb = loops[a], loops[(a + 1) % 4]
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((la[i], la[j], lb[j], lb[i]))
    return _finish(name, bm, mat, coll, parent, loc, yaw, bevel, segments, True)


def box(name, size, mat, coll, loc=(0, 0, 0), yaw=0.0, bevel=0.006, segments=3, parent=None):
    """A bevelled box centred on `loc`. `size` is (x, y, z) in studio axes."""
    bm = bmesh.new()
    pictured = mat and mat.use_nodes and any(n.type == "TEX_IMAGE" for n in mat.node_tree.nodes)
    if pictured:
        bm.loops.layers.uv.new("UVMap")
    bmesh.ops.create_cube(bm, size=1.0, calc_uvs=pictured)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((size[0], size[2], size[1], 1)), verts=bm.verts)
    return _finish(name, bm, mat, coll, parent, loc, yaw, bevel, segments, True)


def lathe(name, profile, mat, coll, loc=(0, 0, 0), seg=32, parent=None, bevel=0.0, segments=2):
    """Revolves (radius, height) pairs around the vertical axis. A radius of 0 closes the end."""
    bm = bmesh.new()
    rows = []
    for r, y in profile:
        if r <= 1e-6:
            rows.append([bm.verts.new((0, 0, y))])
        else:
            rows.append([bm.verts.new((r * math.cos(2 * math.pi * k / seg), r * math.sin(2 * math.pi * k / seg), y))
                         for k in range(seg)])
    for a, b in zip(rows, rows[1:]):
        for k in range(seg):
            m = (k + 1) % seg
            if len(a) == 1 and len(b) == 1:
                continue
            if len(a) == 1:
                bm.faces.new((a[0], b[k], b[m]))
            elif len(b) == 1:
                bm.faces.new((a[k], b[0], a[m]))
            else:
                bm.faces.new((a[k], b[k], b[m], a[m]))
    return _finish(name, bm, mat, coll, parent, loc, 0, bevel, segments, True, limit=35)


def tube(name, points, radius, mat, coll, loc=(0, 0, 0), parent=None, yaw=0.0, cyclic=False, res=3,
         smooth_path=False):
    """A round bar along a path, kept as an editable curve."""
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth = radius
    curve.bevel_resolution = res
    curve.use_fill_caps = True
    if smooth_path:
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points) - 1)
        for bp, p in zip(spline.bezier_points, points):
            bp.co = B(p)
            bp.handle_left_type = bp.handle_right_type = "AUTO"
        spline.resolution_u = 6
    else:
        spline = curve.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for sp, p in zip(spline.points, points):
            sp.co = (*B(p), 1)
    spline.use_cyclic_u = cyclic
    if mat:
        curve.materials.append(mat)
    obj = bpy.data.objects.new(name, curve)
    obj.location = B(loc)
    obj.rotation_euler = (0, 0, math.radians(yaw))
    return link(obj, coll, parent)


def grid(name, rows, mat, coll, loc=(0, 0, 0), yaw=0.0, parent=None, uv=True, solid=0.0):
    """A quad surface from rows of points, with a 0..1 UV map."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap") if uv else None
    verts = [[bm.verts.new(B(p)) for p in row] for row in rows]
    nv, nu = len(rows) - 1, len(rows[0]) - 1
    for j in range(nv):
        for i in range(nu):
            face = bm.faces.new((verts[j][i], verts[j][i + 1], verts[j + 1][i + 1], verts[j + 1][i]))
            if layer:
                for loop, (a, b) in zip(face.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                    loop[layer].uv = (a / nu, b / nv)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.shade_smooth()
    if mat:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = B(loc)
    obj.rotation_euler = (0, 0, math.radians(yaw))
    link(obj, coll, parent)
    if solid:
        mod = obj.modifiers.new("Solid", "SOLIDIFY")
        mod.thickness = solid
        mod.offset = 0
    return obj


def clone(source, name, coll, loc=(0, 0, 0), yaw=0.0, parent=None):
    """A linked copy that shares its mesh, so the exporter can instance it."""
    obj = bpy.data.objects.new(name, source.data)
    obj.location = B(loc)
    obj.rotation_euler = (0, 0, math.radians(yaw))
    for mod in source.modifiers:
        copy = obj.modifiers.new(mod.name, mod.type)
        for prop in mod.bl_rna.properties:
            if not prop.is_readonly:
                setattr(copy, prop.identifier, getattr(mod, prop.identifier))
    return link(obj, coll, parent)


def apply_modifiers(obj):
    """Replaces an object's mesh or curve with its evaluated mesh."""
    deps = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    if obj.type == "CURVE":
        coll = obj.users_collection[0]
        name, parent, world = obj.name, obj.parent, obj.matrix_basis.copy()
        children = list(obj.children)
        bpy.data.objects.remove(obj)
        mesh.name = name
        obj = bpy.data.objects.new(name, mesh)
        obj.parent = parent
        obj.matrix_basis = world
        coll.objects.link(obj)
        for child in children:
            child.parent = obj
        return obj
    obj.modifiers.clear()
    obj.data = mesh
    return obj
