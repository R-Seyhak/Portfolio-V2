"""04 Data. Three thick discs, one per database, that part so each can be chosen."""
import math

import bmesh
import bpy

from studio import materials as M
from studio.mesh import B, empty, lathe, link

from . import config as C
from .common import key, logo_material, logo_uv

NAME = "DatabaseStack"
SHADED = ()
SHADOW = {"size": (0.62, 0.62), "center": (0, 0), "reach": 0.17}
KEEP = ("DataDisc", "DataRing", "DataLogo")

# Top to bottom, in the order of the list.
LAYERS = (("MongoDB", "ivory_disc"), ("PostgreSQL", "blue_disc"), ("MySQL", "ivory_disc"))
EXPECTED = tuple(f"DataSlide_{i + 1}" for i in range(len(LAYERS)))
YAW = -16.0  # the logos look towards the directory


def _arc(steps, radius, y0, inward):
    """A quarter circle that rounds an edge, from the side to the flat."""
    return [(radius * math.sin(math.pi / 2 * k / steps), radius * (1 - math.cos(math.pi / 2 * k / steps))) for k in range(steps + 1)]


def _profile(r, h, bevel, groove):
    """Half a section through a disc: soft edges, a shallow dish on top and a groove for the light."""
    n = 6
    rim = [(r - bevel + bevel * math.cos(a), h - bevel + bevel * math.sin(a)) for a in (math.pi / 2 * k / n for k in range(n + 1))]
    foot = [(r - bevel + bevel * math.sin(a), bevel - bevel * math.cos(a)) for a in (math.pi / 2 * k / n for k in range(n + 1))]
    y, tall, deep = groove
    side = [(r, y - tall / 2 - 0.0012), (r - deep, y - tall / 2), (r - deep, y + tall / 2), (r, y + tall / 2 + 0.0012)]
    dish = [(r - bevel - 0.020, h), (r - bevel - 0.0245, h - 0.0035), (0, h - 0.0035)]
    return [(0, 0)] + foot + side + rim + dish


def _decal(name, tool, r, y, size, parent):
    """A logo wrapped round the front of a disc."""
    left, bottom, width, height = logo_uv("data", tool)
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new("UVMap")
    steps, reach = 10, size / r / 2
    columns = []
    for i in range(steps + 1):
        a = -reach + 2 * reach * i / steps
        columns.append([bm.verts.new(B((r * math.sin(a), y + s * size / 2, r * math.cos(a)))) for s in (-1, 1)])
    for i in range(steps):
        face = bm.faces.new((columns[i][0], columns[i + 1][0], columns[i + 1][1], columns[i][1]))
        for loop, (u, v) in zip(face.loops, ((i, 0), (i + 1, 0), (i + 1, 1), (i, 1))):
            loop[layer].uv = (left + u / steps * width, bottom + v * height)
        face.smooth = True
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(logo_material("data"))
    obj = link(bpy.data.objects.new(name, mesh), NAME, parent)
    obj["tool"] = tool
    return obj


def build():
    d = C.DATA
    r, h = d["r"], d["h"]
    root = empty(NAME, NAME)
    turn = empty("DataTurn", NAME, parent=root)
    groove = (h * 0.23, 0.0085, 0.0042)
    profile = _profile(r, h, d["bevel"], groove)
    for i, (tool, color) in enumerate(LAYERS):
        n = i + 1
        y = (len(LAYERS) - n) * (h + d["rest"])
        layer = empty(f"DataLayer_{n}", NAME, (0, y, 0), parent=turn)  # the clip moves this one
        slide = empty(f"DataSlide_{n}", NAME, parent=layer)  # and the site moves this one
        slide["tools"] = tool
        lathe(f"DataDisc_{n}", profile, M.flat(color, 0.72), NAME, seg=72, parent=slide)
        lathe(f"DataRing_{n}", [(r - 0.0030, groove[0] - 0.0040), (r - 0.0018, groove[0]), (r - 0.0030, groove[0] + 0.0040)],
              M.flat("led", 0.5), NAME, seg=72, parent=slide)
        _decal(f"DataLogo_{n}", tool, r + 0.0007, h * 0.60, 0.062, slide)
    return root


def animate():
    """They sit together, then part, the top one last."""
    d = C.DATA
    turn = bpy.data.objects["DataTurn"]
    key(turn, 0, turn=(0, YAW + 26, 0))
    key(turn, C.CLIP, turn=(0, YAW, 0))
    for i in range(len(LAYERS)):
        layer = bpy.data.objects[f"DataLayer_{i + 1}"]
        above = len(LAYERS) - 1 - i
        y = layer.location.z
        key(layer, 0, loc=(0, y, 0))
        key(layer, 4 + i * 2, loc=(0, y, 0))
        key(layer, C.CLIP - i * 3, loc=(0, y + above * d["apart"], 0))
        key(layer, C.CLIP, loc=(0, y + above * d["apart"], 0))
