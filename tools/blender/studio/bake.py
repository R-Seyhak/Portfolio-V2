"""Bakes contact shading only: how much each surface is hidden by its neighbours.

No light is baked. The site can switch between day and night because key, fill and
lamp stay live, while these maps only soften corners and ground the objects.
"""
import bpy
import numpy as np

from . import config as C
from .mesh import apply_modifiers, grid

ATLAS = 1536
SHADED = ("DeskTop", "DeskLeg_", "ShelfBoard", "Rug", "PinboardCork", "PinboardFrame", "PrintFrame", "PrintArt", "DeskMat",
          "MonitorLeftCase", "MonitorLeftNeck", "MonitorLeftFoot", "MonitorRightCase", "MonitorRightNeck", "MonitorRightFoot",
          "PlantPot", "PlantBand", "PlantSoil", "Book_", "KeyboardCase", "ShelfPot")
CHAIR = ("ChairShell", "ChairCushion")


def _cycles(samples):
    if "cycles" not in bpy.context.preferences.addons:
        bpy.ops.preferences.addon_enable(module="cycles")
    prefs = bpy.context.preferences.addons["cycles"].preferences
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    for kind in ("METAL", "OPTIX", "CUDA", "HIP", "ONEAPI"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for device in prefs.devices:
                device.use = device.type == kind
            scene.cycles.device = "GPU"
            break
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 6


def _ao_material(name, image, distance, uv):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples, ao.inputs["Distance"].default_value = 16, distance
    emit, out = nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    links.new(ao.outputs["Color"], emit.inputs["Color"])
    links.new(emit.outputs["Emission"], out.inputs["Surface"])
    tex, coords = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeUVMap")
    tex.image, coords.uv_map = image, uv
    links.new(coords.outputs["UV"], tex.inputs["Vector"])
    nodes.active = tex
    return mat


def _bake(objects, mat, clear, uv):
    """`uv` names the layer to bake into. Left out, Blender uses the active one, which is the picture map."""
    kept = {o: list(o.data.materials) for o in objects}
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        for poly in obj.data.polygons:
            poly.material_index = 0
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.bake(type="EMIT", use_clear=clear, uv_layer=uv)
    for obj, mats in kept.items():
        obj.data.materials.clear()
        for m in mats:
            obj.data.materials.append(m)


def _pixels(image):
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    return px.reshape(h, w, 4)


def _visible(objects, state):
    for obj in objects:
        obj.hide_render = not state


def _descendants(obj):
    out = [obj]
    for child in obj.children:
        out += _descendants(child)
    return out


def _solid_parts():
    names = ("Furniture", "Electronics", "Props")
    return [o for n in names if n in bpy.data.collections for o in bpy.data.collections[n].objects if o.type in ("MESH", "CURVE")]


def unwrap(objects):
    """One shared second UV map, used only by the shading atlas."""
    for obj in objects:
        uv = obj.data.uv_layers
        layer = uv.get("AO") or uv.new(name="AO")
        uv.active = layer
        layer.active_render = False
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.003, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=0.003, rotate=False, shape_method="AABB")  # exact shapes take minutes
    bpy.ops.object.mode_set(mode="OBJECT")
    for obj in objects:
        if "UVMap" in obj.data.uv_layers:
            obj.data.uv_layers.active = obj.data.uv_layers["UVMap"]
            obj.data.uv_layers["UVMap"].active_render = True


def shade(samples=24):
    """The shared occlusion atlas for the large, still surfaces and the chair."""
    _cycles(samples)
    parts = _solid_parts()
    chair_all = [o for o in _descendants(bpy.data.objects["Chair"]) if o.type in ("MESH", "CURVE")]
    room = [o for o in parts if o.name.startswith(SHADED) and o not in chair_all]
    chair = [o for o in chair_all if o.name.startswith(CHAIR)]
    for obj in room + chair:
        if obj.data.users > 1:
            obj.data = obj.data.copy()
    unwrap(room + chair)
    image = bpy.data.images.new("studio-shading", ATLAS, ATLAS)
    mat = _ao_material("BakeAO", image, 0.34, "AO")
    avatar = list(bpy.data.collections["Avatar"].objects) if "Avatar" in bpy.data.collections else []
    _visible(avatar + chair_all, False)
    _bake(room, mat, True, "AO")
    # The chair moves, so it is shaded on its own and never picks up the desk's shadow.
    _visible([o for o in parts if o not in chair_all], False)
    _visible(chair_all, True)
    _bake(chair, mat, False, "AO")
    _visible(parts + avatar, True)
    px = _pixels(image)
    px[..., :3] = np.clip(px[..., :3], 0, 1) ** 1.05
    image.pixels.foreach_set(px.ravel())
    C.TEXTURES.mkdir(parents=True, exist_ok=True)
    image.filepath_raw, image.file_format = str(C.TEXTURES / "studio-shading.png"), "PNG"
    image.save()
    image.pack()
    _attach(room + chair, image)
    return image


def _attach(objects, image):
    """Feeds the atlas into glTF's occlusion slot on a copy of each material."""
    group = bpy.data.node_groups.get("glTF Material Output")
    if not group:
        group = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        group.interface.new_socket("Occlusion", socket_type="NodeSocketFloat")
    made = {}
    for obj in objects:
        for slot in obj.material_slots:
            source = slot.material
            if source not in made:
                mat = source.copy()
                mat.name = f"{source.name}_shaded"
                nodes, links = mat.node_tree.nodes, mat.node_tree.links
                tex, uv, out = nodes.new("ShaderNodeTexImage"), nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeGroup")
                tex.image, uv.uv_map, out.node_tree = image, "AO", group
                split = nodes.new("ShaderNodeSeparateColor")
                links.new(uv.outputs["UV"], tex.inputs["Vector"])
                links.new(tex.outputs["Color"], split.inputs["Color"])
                links.new(split.outputs["Red"], out.inputs["Occlusion"])
                made[source] = mat
            slot.material = made[source]


SHADOW_PLANES = {
    # The corner order makes each plane face the room, or it would bake its own underside.
    # name: (rows of corner points, resolution, reach of the shadow in metres)
    "ShadowFloor": ([[(-1.75, -0.0118, 1.0), (1.75, -0.0118, 1.0)], [(-1.75, -0.0118, -0.75), (1.75, -0.0118, -0.75)]], (896, 448), 0.42),
    "ShadowWall": ([[(1.75, 0.05, 1.0), (-1.45, 0.05, 1.0)], [(1.75, 2.25, 1.0), (-1.45, 2.25, 1.0)]], (832, 572), 0.30),
    "ShadowChair": ([[(-0.42, 0.0015, 0.42), (0.42, 0.0015, 0.42)], [(-0.42, 0.0015, -0.42), (0.42, 0.0015, -0.42)]], (192, 192), 0.34),
}


STRENGTH = {"ShadowFloor": 1.35, "ShadowWall": 1.30, "ShadowChair": 1.45}


def shadows(samples=48):
    """Transparent planes that ground the furniture without drawing a floor or wall."""
    _cycles(samples)
    parts = _solid_parts()
    chair = [o for o in _descendants(bpy.data.objects["Chair"]) if o.type in ("MESH", "CURVE")]
    avatar = list(bpy.data.collections["Avatar"].objects) if "Avatar" in bpy.data.collections else []
    made = []
    for name, (rows, size, reach) in SHADOW_PLANES.items():
        moving = name == "ShadowChair"
        parent = bpy.data.objects["Chair"] if moving else None
        plane = grid(name, rows, None, "Shadows", parent=parent)
        image = bpy.data.images.new(f"{name}-ao", *size)
        _visible(avatar, False)
        _visible(parts, not moving)
        _visible(chair, moving)
        if not moving:
            _visible([bpy.data.objects["Rug"]], name != "ShadowFloor")
        _bake([plane], _ao_material(f"Bake_{name}", image, reach, "UVMap"), True, "UVMap")
        _visible(parts, True)
        occlusion = _pixels(image)[..., 0]
        alpha = np.clip((1 - occlusion) * STRENGTH[name] - 0.012, 0, 1)
        h, w = alpha.shape
        edge = np.minimum.outer(np.minimum(np.arange(h), np.arange(h)[::-1]) / (h * 0.12), np.ones(w))
        edge = np.minimum(edge, (np.minimum(np.arange(w), np.arange(w)[::-1]) / (w * 0.08))[None])
        alpha *= np.clip(edge, 0, 1)  # always gone before the plane's border
        out = bpy.data.images.new(name, w, h, alpha=True)
        px = np.ones((h, w, 4), np.float32)
        px[..., :3] = 1.0
        px[..., 3] = alpha
        out.alpha_mode = "STRAIGHT"
        out.pixels.foreach_set(px.ravel())
        out.filepath_raw, out.file_format = str(C.TEXTURES / f"{name}.png"), "PNG"
        out.save()
        out.pack()
        plane.data.materials.append(_shadow_material(name, out))
        made.append(plane)
    _visible(avatar, True)
    return made


def _shadow_material(name, image):
    mat = bpy.data.materials.new(f"M_{name}")
    mat.use_nodes = True
    mat.surface_render_method = "BLENDED"
    node = mat.node_tree.nodes["Principled BSDF"]
    node.inputs["Base Color"].default_value = (0.10, 0.055, 0.03, 1)
    node.inputs["Roughness"].default_value = 1
    node.inputs["Specular IOR Level"].default_value = 0
    tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = image
    mix = mat.node_tree.nodes.new("ShaderNodeMix")
    mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
    mix.inputs["Factor"].default_value = 1
    mat.node_tree.links.new(tex.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (0.10, 0.055, 0.03, 1)
    mat.node_tree.links.new(mix.outputs[2], node.inputs["Base Color"])
    mat.node_tree.links.new(tex.outputs["Alpha"], node.inputs["Alpha"])
    return mat


def freeze_modifiers():
    """Bakes bevels and curves into plain meshes. The saved .blend keeps them live."""
    for obj in list(_solid_parts()):
        if obj.modifiers or obj.type == "CURVE":
            shared = obj.data.users > 1
            if shared and obj.type == "MESH":
                continue
            apply_modifiers(obj)
    # Linked copies: freeze one, then point the rest at it.
    groups = {}
    for obj in _solid_parts():
        if obj.type == "MESH" and obj.modifiers:
            groups.setdefault(obj.data, []).append(obj)
    for objects in groups.values():
        first = apply_modifiers(objects[0])
        for other in objects[1:]:
            other.modifiers.clear()
            other.data = first.data
