"""Writes the web GLBs. The avatar is never part of the environment file."""
import json
import struct

import bpy
from mathutils import Vector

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


def layout(path):
    """Where each prop sits in the reference frame, in pixels, with the camera beside it.
    The site places its links and its camera from this one file."""
    def bounds(names):
        xs, ys = [], []
        todo = [bpy.data.objects[n] for n in names]
        while todo:
            obj = todo.pop()
            todo += list(obj.children)
            if obj.type == "MESH" and not obj.name.startswith("Shadow"):
                for corner in obj.bound_box:
                    p = obj.matrix_world @ Vector(corner)
                    x, y, _ = camera.project((p.x, p.z, -p.y))
                    xs.append(x)
                    ys.append(y)
        return [round(v) for v in (min(xs), min(ys), max(xs) - min(xs), max(ys) - min(ys))]

    parts = {
        "screenLeft": ["MonitorLeft"], "screenRight": ["MonitorRight"], "books": ["Shelf", "Books", "ShelfPlant"], "pinboard": ["Pinboard"],
        "phone": ["Phone"], "controller": ["Controller"], "lamp": ["Lamp"], "desk": ["Desk"], "chair": ["Chair"],
    }
    data = {
        "frame": list(C.CAMERA["frame"]),
        "camera": {"fov": C.CAMERA["vfov_deg"], "position": list(C.CAMERA["position"]), "target": [round(v, 4) for v in camera.target()]},
        "fallback": {"spread": list(C.FALLBACK_SPREAD)},
        "parts": {name: bounds(objects) for name, objects in parts.items()},
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n")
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
