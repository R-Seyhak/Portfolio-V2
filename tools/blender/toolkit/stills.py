"""The still pictures: shown on the site without WebGL, and used to check each object."""
import math

import bpy
from mathutils import Vector

from studio import lighting
from studio.mesh import B

from . import config as C
from .finish import _only


def camera(view):
    """The same framing the site uses, from the same file."""
    scene = bpy.context.scene
    data = bpy.data.cameras.new(f"Camera_{view['model']}")
    data.sensor_fit, data.angle_y = "VERTICAL", math.radians(C.SCENE["fov"])
    obj = bpy.data.objects.new(data.name, data)
    target, tilt = Vector(view["target"]), math.radians(view["elevation"])
    distance = view["height"] / 2 / math.tan(math.radians(C.SCENE["fov"]) / 2)
    eye = target + Vector((0, math.sin(tilt), math.cos(tilt))) * distance
    obj.location = B(eye)
    obj.rotation_euler = (B(target) - B(eye)).to_track_quat("-Z", "Y").to_euler()
    data.clip_start, data.clip_end = distance / 20, distance * 5
    scene.collection.objects.link(obj)
    return obj


def lights():
    """The studio's daylight, turned to face these objects."""
    lighting.build(key=0, fill=0)
    for name, at, energy, color, angle in (("Key", (-0.9, 2.6, 1.6), 1.75, (1.0, 0.955, 0.90), 14), ("Fill", (2.2, 1.4, 0.6), 0.35, (0.93, 0.96, 1.0), 40)):
        lighting.sun(f"Toolkit{name}", Vector(at), energy, color, angle)


def render(part, view, path, width=1080, samples=48, frame=None, transparent=True):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = samples
    scene.eevee.use_raytracing = False
    scene.render.resolution_x, scene.render.resolution_y = width, round(width / C.SCENE["aspect"])
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform, scene.view_settings.look = "Standard", "None"
    scene.render.image_settings.file_format = "WEBP" if path.suffix == ".webp" else "PNG"
    scene.render.image_settings.color_mode = "RGBA" if transparent else "RGB"
    scene.render.image_settings.quality = 84
    scene.frame_set(C.CLIP if frame is None else frame)
    root = bpy.data.objects[part.NAME]
    place = root.location.copy()
    root.location = (0, 0, 0)
    _only(part.NAME)
    scene.camera = camera(view)
    path.parent.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(scene.camera)
    root.location = place
