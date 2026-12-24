"""Preview and fallback lighting. The site uses its own switchable lights; this
set follows the same directions so both read alike."""
import math

import bpy
from mathutils import Vector

from .mesh import B


def sun(name, direction_from, energy, color, angle):
    data = bpy.data.lights.new(name, "SUN")
    data.energy, data.color, data.angle = energy, color, math.radians(angle)
    obj = bpy.data.objects.new(name, data)
    obj.rotation_euler = (-B(direction_from)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(obj)
    return obj


def build(key=1.75, fill=0.35, ambient=0.62):
    # Camera side, high and to the left: lights the chair back, the screens' tops
    # and the face once the avatar turns round.
    sun("Key", Vector((0.9, 2.6, -1.6)), key, (1.0, 0.955, 0.90), 14)
    sun("Fill", Vector((-2.2, 1.4, -0.6)), fill, (0.93, 0.96, 1.0), 40)
    world = bpy.data.worlds.new("StudioWorld")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1.0, 0.975, 0.94, 1)
    bg.inputs["Strength"].default_value = ambient
    bpy.context.scene.world = world
