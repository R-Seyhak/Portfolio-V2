"""Fast EEVEE stills for checking each stage."""
import bpy

from . import config as C


def setup(width=1024, samples=16, transparent=False):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = samples
    scene.render.resolution_x = width
    scene.render.resolution_y = round(width * C.CAMERA["frame"][1] / C.CAMERA["frame"][0])
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.image_settings.file_format = "PNG"


def still(name, width=1024, samples=16, camera=None, transparent=False, folder=None):
    setup(width, samples, transparent)
    folder = folder or C.PREVIEWS
    folder.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    keep = scene.camera
    if camera:
        scene.camera = camera
    path = folder / f"{name}.png"
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    scene.camera = keep
    return path
