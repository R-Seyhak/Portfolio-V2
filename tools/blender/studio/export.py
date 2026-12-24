"""Writes the web GLBs. The avatar is never part of the environment file."""
import json
import re
import struct

import bpy
from mathutils import Vector
from mathutils.geometry import convex_hull_2d

from . import camera
from . import config as C
from .bake import SHADED

# Objects the site finds by name: pivots that move, surfaces it repaints, and anchors.
KEEP = ("Screen", "PhoneScreen", "LampBulb", "Shadow", "Key_", "Mug", "Rug")


def _merge_parts():
    """Joins still pieces that share a parent and a material, to save draw calls."""
    for obj in [o for o in bpy.data.objects if o.type == "EMPTY" and o.name.startswith(("Book_", "Pencil_"))]:
        for child in list(obj.children):
            world = child.matrix_world.copy()
            child.parent = obj.parent
            child.matrix_world = world
        bpy.data.objects.remove(obj)
    groups = {}
    for obj in bpy.data.objects:
        if obj.type != "MESH" or obj.name.startswith(KEEP) or obj.users_collection[0].name not in ("Furniture", "Electronics", "Props"):
            continue
        if obj.name.startswith(("Leaf_", "ShelfLeaf")) or len(obj.data.materials) == 1:
            groups.setdefault((obj.parent, obj.data.materials[0], "AO" in obj.data.uv_layers), []).append(obj)
    for (parent, _, _), objects in groups.items():
        if len(objects) < 2:
            continue
        for obj in objects:
            if obj.data.users > 1:
                obj.data = obj.data.copy()
            names = [u.name for u in obj.data.uv_layers]
            if "UVMap" not in names and any("UVMap" in o.data.uv_layers for o in objects):
                obj.data.uv_layers.new(name="UVMap")
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()


def _settle_uvs():
    """Pictures have no UV node, so they use whichever map is active for rendering."""
    for obj in bpy.data.objects:
        if obj.type != "MESH" or "AO" not in obj.data.uv_layers:
            continue
        layers = obj.data.uv_layers
        picture = layers.get("UVMap") or layers["AO"]
        layers.active = picture
        picture.active_render = True


def environment(path):
    _merge_parts()
    _settle_uvs()
    bpy.ops.object.select_all(action="DESELECT")
    for name in ("Furniture", "Electronics", "Props", "Shadows"):
        for obj in bpy.data.collections[name].objects:
            obj.select_set(True)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=False, export_skins=False, export_morph=False, export_cameras=False, export_lights=False,
        export_image_format="WEBP", export_image_quality=82, export_texcoords=True, export_normals=True,
        export_tangents=False, export_gpu_instances=False,
        export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
    )
    return summary(path)


def _pixels(obj, corners=False):
    """An object's vertices, or the corners of its box, in reference pixels."""
    if corners:
        points = [Vector(c) for c in obj.bound_box]
    else:
        solid = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
        points = [v.co.copy() for v in solid.to_mesh().vertices]
        solid.to_mesh_clear()
    for point in points:
        p = obj.matrix_world @ point
        yield camera.project((p.x, p.z, -p.y))[:2]


def _meshes(names):
    todo = [bpy.data.objects[n] for n in names]
    while todo:
        obj = todo.pop()
        todo += list(obj.children)
        if obj.type == "MESH" and not obj.name.startswith("Shadow"):
            yield obj


def _hull(points, slack=1.5):
    """Convex outline as whole pixels, without corners that stand out by less than `slack`."""
    points = [Vector(p) for p in points]
    ring = [points[i] for i in convex_hull_2d(points)]
    index = 0
    while len(ring) > 4 and index < len(ring):
        before, here, after = ring[index - 1], ring[index], ring[(index + 1) % len(ring)]
        along = after - before
        if abs(along.cross(here - before)) / max(along.length, 1e-6) < slack:
            ring.pop(index)
            index = max(index - 1, 0)
        else:
            index += 1
    return [[round(p.x), round(p.y)] for p in ring]


def _pose(clip, frame):
    """Puts the avatar and the chair where one moment of a clip has them."""
    action = bpy.data.actions[clip]
    for obj in bpy.data.objects:
        owner = "Avatar" if obj.type == "ARMATURE" else obj.name
        slot = next((s for s in action.slots if s.name_display == owner), None)
        if slot and obj.animation_data:
            obj.animation_data.action = action
            obj.animation_data.action_slot = slot
    bpy.context.scene.frame_set(int(action.frame_range[1]) if frame < 0 else frame)


def _head(obj):
    """The part of the avatar that the head bone carries: face, hair and glasses."""
    group = obj.vertex_groups.get("Head")
    if not group:
        return []
    carried = [any(g.group == group.index and g.weight > 0.5 for g in v.groups) for v in obj.data.vertices]
    points = list(_pixels(obj))
    return [p for p, keep in zip(points, carried) if keep] if len(points) == len(carried) else []


def _rug_bands():
    """The patterned border of the rug, one strip per side. Its quiet middle can carry text."""
    left, right, back, front = (C.RUG[k] for k in ("left", "right", "back", "front"))
    band = 0.418
    strips = {
        "rugLeft": ((left, back), (left - band, back), (left, front), (left - band, front)),
        "rugBack": ((left, back), (right, back), (left, back - band), (right, back - band)),
        "rugRight": ((right, back), (right + band, back), (right, front), (right + band, front)),
    }
    return {name: _hull([camera.project((x, 0, z))[:2] for x, z in corners]) for name, corners in strips.items()}


def layout(path):
    """Where each prop sits in the reference frame, in pixels, with the camera beside it.
    The site places its links, its labels and its camera from this one file."""
    def bounds(names):
        points = [p for obj in _meshes(names) for p in _pixels(obj, corners=True)]
        xs, ys = zip(*points)
        return [round(v) for v in (min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys))]

    def outline(names):
        return _hull([p for obj in _meshes(names) for p in _pixels(obj)])

    body = [o for o in bpy.data.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]

    def people(suffix):
        return {
            f"chair{suffix}": outline(["Chair"]),
            f"avatar{suffix}": _hull([p for obj in body for p in _pixels(obj)]),
            f"head{suffix}": _hull([p for obj in body for p in _head(obj)]),
        }

    parts = {
        "screenLeft": ["MonitorLeft"], "screenRight": ["MonitorRight"], "books": ["Shelf", "Books", "ShelfPlant"], "pinboard": ["Pinboard"],
        "phone": ["Phone"], "controller": ["Controller"], "lamp": ["Lamp"], "desk": ["Desk"], "chair": ["Chair"],
    }
    things = {
        **{name: objects for name, objects in parts.items() if name not in ("desk", "chair")},
        "mug": ["Mug"], "pencils": ["PencilHolder"], "plant": ["Plant"], "print": ["FramedPrint"], "deskTop": ["DeskTop"], "rug": ["Rug"],
    }
    legs = sorted(o.name for o in bpy.data.objects["Desk"].children if o.name.startswith("DeskLeg"))
    things.update({f"deskLeg{i}": [name] for i, name in enumerate(legs, 1)})
    _pose("SeatedTyping", 0)
    boxes = {name: bounds(objects) for name, objects in parts.items()}
    outlines = {name: outline(objects) for name, objects in things.items()}
    outlines.update(_rug_bands())
    outlines.update(people(""))
    # Up and over by the visitor, with the chair left where it rolled to.
    _pose("WalkForward", -1)
    outlines.update(people("Away"))
    _pose("SeatedTyping", 0)

    data = {
        "frame": list(C.CAMERA["frame"]),
        "camera": {"fov": C.CAMERA["vfov_deg"], "position": list(C.CAMERA["position"]), "target": [round(v, 4) for v in camera.target()]},
        "fallback": {"spread": list(C.FALLBACK_SPREAD)},
        "parts": boxes,
        "outlines": outlines,
    }
    text = json.dumps(data, indent=2)
    # Points and boxes on one line each.
    text = re.sub(r"\[[\s\d.,-]+\]", lambda m: "[" + ", ".join(m.group()[1:-1].split(",")).replace("\n", "").replace("  ", "").strip() + "]", text)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text + "\n")
    return data


def summary(path):
    data = path.read_bytes()
    size = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20:20 + size])
    tris = 0
    uses = {}
    for node in doc["nodes"]:
        if "mesh" in node:
            uses[node["mesh"]] = uses.get(node["mesh"], 0) + 1
    calls = 0
    for index, mesh in enumerate(doc.get("meshes", [])):
        for prim in mesh["primitives"]:
            calls += uses.get(index, 0)
            tris += doc["accessors"][prim["indices"]]["count"] // 3 * uses.get(index, 0)
    return {
        "file": path.name, "bytes": len(data), "nodes": len(doc["nodes"]), "meshes": len(doc.get("meshes", [])),
        "draw_calls": calls, "triangles": tris, "materials": len(doc.get("materials", [])),
        "textures": len(doc.get("textures", [])), "animations": len(doc.get("animations", [])),
        "extensions": doc.get("extensionsUsed", []),
    }
