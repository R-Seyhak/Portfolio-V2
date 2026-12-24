"""Matte, glTF-safe materials. One material per surface, shared by every object."""
import bpy

from . import textures as T
from .config import PALETTE

_made = {}


def reset():
    _made.clear()


def _principled(name, rough, metal=0.0, spec=0.35):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = True
    node = mat.node_tree.nodes["Principled BSDF"]
    node.inputs["Roughness"].default_value = rough
    node.inputs["Metallic"].default_value = metal
    node.inputs["Specular IOR Level"].default_value = spec
    return mat, node


def flat(key, rough=0.78, metal=0.0, spec=0.35, two_sided=False):
    if key not in _made:
        mat, node = _principled(f"M_{key}", rough, metal, spec)
        color = (*T.linear(PALETTE[key]), 1)
        node.inputs["Base Color"].default_value = color
        mat.diffuse_color = color
        mat.use_backface_culling = not two_sided
        _made[key] = mat
    return _made[key]


def textured(name, image, rough=0.85, spec=0.3, two_sided=False):
    if name not in _made:
        mat, node = _principled(f"M_{name}", rough, 0, spec)
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        tex.location = (-320, 200)
        mat.node_tree.links.new(tex.outputs["Color"], node.inputs["Base Color"])
        mat.use_backface_culling = not two_sided
        _made[name] = mat
    return _made[name]


def screen(name, image, strength=1.0):
    """Self-lit, so day and night lighting never wash the picture out."""
    if name not in _made:
        mat, node = _principled(f"M_{name}", 0.35, 0, 0.2)
        node.inputs["Base Color"].default_value = (0, 0, 0, 1)
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = image
        mat.node_tree.links.new(tex.outputs["Color"], node.inputs["Emission Color"])
        node.inputs["Emission Strength"].default_value = strength
        _made[name] = mat
    return _made[name]


def glow(name, key, strength):
    if name not in _made:
        mat, node = _principled(f"M_{name}", 0.5)
        color = (*T.linear(PALETTE[key]), 1)
        node.inputs["Base Color"].default_value = color
        node.inputs["Emission Color"].default_value = (1.0, 0.78, 0.5, 1)
        node.inputs["Emission Strength"].default_value = strength
        _made[name] = mat
    return _made[name]
