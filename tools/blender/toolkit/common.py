"""Helpers shared by the five objects."""
import math

import bmesh
import bpy
import numpy as np

from studio import materials as M
from studio.mesh import B, link, rect, rounded_outline

from . import config as C


def picture(name, path):
    image = bpy.data.images.load(str(path), check_existing=True)
    image.name = name
    image.pack()
    return image


def surface(name, points, uvs, mat, coll, loc=(0, 0, 0), parent=None):
    """A flat fan facing +Z, or lying face up when the points are (x, y, z)."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    verts = [bm.verts.new(B(p if len(p) == 3 else (*p, 0))) for p in points]
    face = bm.faces.new(verts)
    for loop, uv in zip(face.loops, uvs):
        loop[layer].uv = uv
    bm.normal_update()
    normal = face.normal
    if normal.y > 0.5 or normal.z < -0.5:  # must face the visitor, or up
        bmesh.ops.reverse_faces(bm, faces=[face])
    bmesh.ops.triangulate(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if mat:
        mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = B(loc)
    return link(obj, coll, parent)


def screen(name, w, h, r, mat, coll, loc, parent, steps=7):
    """A rounded picture surface facing the visitor, with upright 0..1 UVs."""
    points = rounded_outline(rect(w, h), r, steps)
    return surface(name, points, [(0.5 + x / w, 0.5 + y / h) for x, y in points], mat, coll, loc, parent)


def logo_uv(group, tool):
    """Where one logo sits in its category's sheet: left, bottom, width and height."""
    sheet = C.LOGOS[group]
    index = sheet["names"].index(tool)
    columns, rows = sheet["columns"], sheet["rows"]
    return (index % columns) / columns, 1 - (index // columns + 1) / rows, 1 / columns, 1 / rows


def logo_material(group):
    """The logos keep their own edges, so they sit on a surface without a plate behind them."""
    name = f"logos_{group}"
    if name not in M._made:
        mat = M.textured(name, picture(f"logos-{group}", C.TEXTURES / f"logos-{group}.png"), 0.75, 0.2)
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        tex = next(n for n in nodes if n.type == "TEX_IMAGE")
        links.new(tex.outputs["Alpha"], nodes["Principled BSDF"].inputs["Alpha"])
        mat.surface_render_method = "BLENDED"
    return M._made[name]


def logo(name, group, tool, size, coll, loc, parent, flat=False):
    """A square with one logo: upright on a front, or lying on a top."""
    left, bottom, width, height = logo_uv(group, tool)
    s = size / 2
    corners = ((-s, -s), (s, -s), (s, s), (-s, s))
    points = [(x, 0, -y) for x, y in corners] if flat else corners
    uvs = [(left + (x / size + 0.5) * width, bottom + (y / size + 0.5) * height) for x, y in corners]
    obj = surface(name, points, uvs, logo_material(group), coll, loc, parent)
    obj["tool"] = tool
    return obj


def crop(name, source, box, size):
    """Cuts (left, top, right, bottom) out of a portfolio picture and scales it."""
    img = bpy.data.images.load(str(source))
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    x0, y0, x1, y1 = box
    px = px.reshape(h, w, 4)[::-1][y0:y1, x0:x1][::-1]
    big = bpy.data.images.new(name, x1 - x0, y1 - y0)
    big.pixels.foreach_set(px.ravel())
    big.scale(*size)
    return big


def save_webp(image, path, quality=82):
    path.parent.mkdir(parents=True, exist_ok=True)
    image.filepath_raw, image.file_format = str(path), "WEBP"
    image.save(quality=quality)


def key(obj, frame, loc=None, turn=None):
    """Keys an object's place and its turn, in studio axes and degrees (pitch, yaw, roll)."""
    if loc is not None:
        obj.location = B(loc)
        obj.keyframe_insert("location", frame=frame)
    if turn is not None:
        pitch, yaw, roll = (math.radians(a) for a in turn)
        obj.rotation_mode = "XYZ"
        obj.rotation_euler = (pitch, -roll, yaw)
        obj.keyframe_insert("rotation_euler", frame=frame)


def members(coll, kinds=("MESH", "CURVE")):
    return [o for o in bpy.data.collections[coll].objects if o.type in kinds]
