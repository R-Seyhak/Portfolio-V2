"""The Hero camera, plus the same settings written out for three.js."""
import json
import math

import bpy
from mathutils import Matrix, Vector

from . import config as C
from .mesh import B


def axes():
    """Camera right, up and forward in studio axes."""
    yaw, pitch = math.radians(C.CAMERA["yaw_deg"]), math.radians(C.CAMERA["pitch_deg"])
    forward = Vector((math.sin(yaw) * math.cos(pitch), -math.sin(pitch), math.cos(yaw) * math.cos(pitch)))
    right = Vector((-math.cos(yaw), 0, math.sin(yaw)))
    return right, right.cross(forward), forward


def target(distance=3.7):
    return Vector(C.CAMERA["position"]) + axes()[2] * distance


def project(point):
    """Studio point to reference pixels (x, y) and depth."""
    w, h = C.CAMERA["frame"]
    focal = h / 2 / math.tan(math.radians(C.CAMERA["vfov_deg"]) / 2)
    right, up, forward = axes()
    rel = Vector(point) - Vector(C.CAMERA["position"])
    depth = rel.dot(forward)
    return w / 2 + focal * rel.dot(right) / depth, h / 2 - focal * rel.dot(up) / depth, depth


def build():
    data = bpy.data.cameras.new("HeroCamera")
    data.sensor_fit = "VERTICAL"
    data.sensor_height = C.CAMERA["sensor_mm"]
    data.sensor_width = C.CAMERA["sensor_mm"] * C.CAMERA["frame"][0] / C.CAMERA["frame"][1]
    data.lens = C.CAMERA["sensor_mm"] / 2 / math.tan(math.radians(C.CAMERA["vfov_deg"]) / 2)
    data.clip_start, data.clip_end = 0.1, 30
    obj = bpy.data.objects.new("HeroCamera", data)
    right, up, forward = (B(v) for v in axes())
    rotation = Matrix((right, up, -forward)).transposed().to_4x4()
    obj.matrix_world = Matrix.Translation(B(C.CAMERA["position"])) @ rotation
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.scene.camera = obj
    return obj


def write_settings(path):
    lens = C.CAMERA["sensor_mm"] / 2 / math.tan(math.radians(C.CAMERA["vfov_deg"]) / 2)
    cam = bpy.context.scene.camera
    settings = {
        "frame": {"width": C.CAMERA["frame"][0], "height": C.CAMERA["frame"][1], "aspect": 1.6},
        "three": {
            "fov": C.CAMERA["vfov_deg"],
            "position": list(C.CAMERA["position"]),
            "target": [round(v, 4) for v in target()],
        },
        "blender": {
            "lens_mm": round(lens, 3),
            "sensor_fit": "VERTICAL",
            "sensor_height_mm": C.CAMERA["sensor_mm"],
            "location": [round(v, 4) for v in cam.location],
            "rotation_euler_deg": [round(math.degrees(v), 3) for v in cam.rotation_euler],
        },
        "angles": {"off_rear_axis_deg": C.CAMERA["yaw_deg"], "pitch_down_deg": C.CAMERA["pitch_deg"], "roll_deg": 0},
    }
    path.write_text(json.dumps(settings, indent=2) + "\n")
    return settings
