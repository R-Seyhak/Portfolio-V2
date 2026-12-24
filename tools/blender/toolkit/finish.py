"""Contact shading, ground shadows, GLB export and checks."""
import json
import struct

import bpy
import numpy as np

from studio import bake
from studio.mesh import apply_modifiers, grid

from . import config as C
from .common import members

ATLAS = 512
# Thin things that lie on a surface. Left in, each would bake a dark patch of itself onto it.
FLAT = ("Logo", "Vent_", "Led_", "Rail_", "Mark_")


def freeze(coll):
    """Applies bevels, keeping one mesh for parts that share one. The saved .blend keeps them live."""
    shared = {}
    for obj in members(coll):
        if not obj.modifiers and obj.type != "CURVE":
            continue
        if obj.data.users > 1:
            shared.setdefault(obj.data, []).append(obj)
        else:
            apply_modifiers(obj)
    for objects in shared.values():
        first = apply_modifiers(objects[0])
        for other in objects[1:]:
            other.modifiers.clear()
            other.data = first.data


def _only(coll):
    """Leaves one object in the picture, so its neighbours in the file never shade it."""
    for obj in bpy.data.objects:
        if obj.type in ("MESH", "CURVE"):
            obj.hide_render = coll not in [c.name for c in obj.users_collection] or obj.name == "MonitorLayer"


def _reuse_uvs(objects):
    """Copies share their mesh, so they share their shading too: one of them is enough."""
    first = {}
    for obj in objects:
        first.setdefault(obj.data, obj)
    return list(first.values())


def shade(part, samples):
    parts = _reuse_uvs([o for o in members(part.NAME) if o.name.startswith(part.SHADED)])
    if not parts:
        return
    bake._cycles(samples)
    _only(part.NAME)
    for obj in members(part.NAME):
        obj.hide_render = obj.hide_render or any(word in obj.name for word in FLAT)
    bake.unwrap(parts)
    image = bpy.data.images.new(f"{part.NAME}-shading", ATLAS, ATLAS)
    bake._bake(parts, bake._ao_material(f"BakeAO_{part.NAME}", image, getattr(part, "REACH", 0.12), "AO"), True, "AO")
    px = bake._pixels(image)
    px[..., :3] = 0.22 + 0.78 * np.clip(px[..., :3], 0, 1)
    image.pixels.foreach_set(px.ravel())
    image.filepath_raw, image.file_format = str(C.TEXTURES / f"{part.NAME.lower()}-shading.png"), "PNG"
    image.save()
    image.pack()
    bake._attach(parts, image)
    for obj in members(part.NAME):  # the copies follow their first
        for slot in obj.material_slots:
            twin = bpy.data.materials.get(f"{slot.material.name}_shaded") if slot.material else None
            if twin and "AO" in obj.data.uv_layers:
                slot.material = twin


def shadow(part, samples):
    """A soft, transparent pool under the object, so it stands on the page without a floor."""
    spec = part.SHADOW
    (w, d), (cx, cz) = spec["size"], spec["center"]
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2
    y = -0.0012
    parent = bpy.data.objects[spec["parent"]] if spec.get("parent") else bpy.data.objects[part.NAME]
    bake._cycles(samples)
    _only(part.NAME)
    plane = grid(f"Shadow_{part.NAME}", [[(x0, y, z1), (x1, y, z1)], [(x0, y, z0), (x1, y, z0)]], None, part.NAME, parent=parent)
    size = (256, max(64, round(256 * d / w / 4) * 4))
    image = bpy.data.images.new(f"{part.NAME}-pool", *size)
    bake._bake([plane], bake._ao_material(f"BakePool_{part.NAME}", image, spec["reach"], "UVMap"), True, "UVMap")
    alpha = np.clip((1 - bake._pixels(image)[..., 0]) * spec.get("strength", 1.25) - 0.012, 0, 1)
    for _ in range(3):  # three small blurs, for a softer edge than the samples give
        for axis in (0, 1):
            alpha = (np.roll(alpha, 2, axis) + np.roll(alpha, 1, axis) + alpha + np.roll(alpha, -1, axis) + np.roll(alpha, -2, axis)) / 5
    h, w_ = alpha.shape
    fade = lambda n: np.clip(np.minimum(np.arange(n), np.arange(n)[::-1]) / (n * 0.16), 0, 1)
    ramp = np.minimum.outer(fade(h), fade(w_))
    alpha *= ramp * ramp * (3 - 2 * ramp)  # always gone before the plane's border
    out = bpy.data.images.new(f"Shadow_{part.NAME}", w_, h, alpha=True)
    px = np.ones((h, w_, 4), np.float32)
    px[..., 3] = alpha
    out.alpha_mode = "STRAIGHT"
    out.pixels.foreach_set(px.ravel())
    out.filepath_raw, out.file_format = str(C.TEXTURES / f"{part.NAME.lower()}-shadow.png"), "PNG"
    out.save()
    out.pack()
    plane.data.materials.append(bake._shadow_material(f"Shadow_{part.NAME}", out))
    plane.visible_shadow = False
    return plane


def _merge(coll, keep):
    """Joins still pieces that share a parent and a material, to save draw calls."""
    groups = {}
    for obj in members(coll, ("MESH",)):
        if obj.name.startswith(keep) or len(obj.data.materials) != 1 or obj.data.users > 1:
            continue
        groups.setdefault((obj.parent, obj.data.materials[0], "AO" in obj.data.uv_layers), []).append(obj)
    for objects in groups.values():
        if len(objects) < 2:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        bpy.ops.object.join()


def export(part, path):
    _merge(part.NAME, getattr(part, "KEEP", ()) + ("Shadow_", "MonitorScreen", "MonitorLayer"))
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 0, C.CLIP
    scene.frame_set(0)
    # The file holds the start of the action, with the object back on the origin.
    root = bpy.data.objects[part.NAME]
    place = root.location.copy()
    root.location = (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for obj in bpy.data.collections[part.NAME].objects:
        obj.hide_render = False
        obj.select_set(True)
        layers = obj.data.uv_layers if obj.type == "MESH" else None
        if layers and "UVMap" in layers:
            layers.active = layers["UVMap"]
            layers["UVMap"].active_render = True
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=True, export_animation_mode="SCENE", export_anim_scene_split_object=False, export_frame_range=True,
        export_force_sampling=True, export_optimize_animation_size=True, export_skins=False, export_morph=False,
        export_cameras=False, export_lights=False, export_image_format="WEBP", export_image_quality=86, export_texcoords=True,
        export_normals=True, export_tangents=False, export_extras=True, export_gpu_instances=False,
        export_meshopt_compression_enable=True, export_meshopt_extension="EXT_meshopt_compression",
    )
    root.location = place
    return check(part, path)


def check(part, path):
    """Reads the finished file back and reports what is really in it."""
    data = path.read_bytes()
    doc = json.loads(data[20:20 + struct.unpack("<I", data[12:16])[0]])
    names = {n.get("name", "") for n in doc["nodes"]}
    missing = [n for n in part.EXPECTED if n not in names] if hasattr(part, "EXPECTED") else []
    if missing:
        raise SystemExit(f"{path.name} lacks {', '.join(missing)}")
    prims = [p for n in doc["nodes"] if "mesh" in n for p in doc["meshes"][n["mesh"]]["primitives"]]
    clips = doc.get("animations", [])
    if len(clips) != 1:
        raise SystemExit(f"{path.name} has {len(clips)} clips instead of 1")
    moved = {doc["nodes"][c["target"]["node"]]["name"] for c in clips[0]["channels"]}
    return {
        "file": str(path.relative_to(C.ROOT)),
        "bytes": len(data),
        "triangles": sum(doc["accessors"][p["indices"]]["count"] // 3 for p in prims),
        "draw_calls": len(prims),
        "materials": len(doc.get("materials", [])),
        "images": len(doc.get("images", [])),
        "clip": {"moves": sorted(moved)},
        "tools": sorted({n["extras"]["tool"] for n in doc["nodes"] if "tool" in n.get("extras", {})}),
    }
