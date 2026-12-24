"""05 Tools. The Hero's keyboard, a little shorter, with one loose key per tool."""
import bpy

from studio import materials as M
from studio.electronics import _keycap
from studio.mesh import B, box, clone, empty, link, rect, ring, rounded_outline, slab

from . import config as C
from .common import key, logo

NAME = "MechanicalKeyboard"
SHADED = ("KeysCase",)
REACH = 0.012
SHADOW = {"size": (0.52, 0.30), "center": (0, 0.01), "reach": 0.075, "strength": 0.95}
KEEP = ("KeyCap", "KeyLogo", "KeyMark", "KeyBlank", "KeyWide")

TOOLS = C.LOGOS["tools"]["names"]
# Column and row of each tool's key, in reading order, with a plain key between neighbours.
PLACES = ((1, 0), (4, 0), (7, 0), (2, 1), (5, 1), (8, 1), (3, 2), (6, 2), (9, 2))
EXPECTED = ("KeysLift", "KeyBlank_1") + tuple(f"Key_{i + 1}" for i in range(len(PLACES)))


def build():
    k = C.KEYS
    pitch, columns, rows = k["pitch"], k["columns"], k["rows"]
    w, d = columns * pitch + 0.018, (rows + 1) * pitch + 0.017
    root = empty(NAME, NAME)
    lift = empty("KeysLift", NAME, parent=root)
    slab("KeysCase", rounded_outline(rect(w, d), 0.014, 7), 0.0125, M.flat("blue", 0.7), NAME, bevel=0.004, segments=4, parent=lift)
    cream = M.flat("key", 0.7)
    cap = _keycap(k["cap"], cream)
    top = 0.0130
    place = lambda c, r: ((c - (columns - 1) / 2) * pitch, top, (r - rows / 2) * pitch)
    lettered = dict(zip(PLACES, TOOLS))
    blank = 0
    first = None
    for r in range(rows):
        for c in range(columns):
            if (c, r) in lettered:
                continue
            blank += 1
            name = f"KeyBlank_{blank}"
            if first is None:
                first = bpy.data.objects.new(name, cap)
                first.location = B(place(c, r))
                link(first, NAME, lift)
            else:
                clone(first, name, NAME, place(c, r), parent=lift)
    for i, ((c, r), tool) in enumerate(lettered.items()):
        n = i + 1
        x, y, z = place(c, r)
        pivot = empty(f"Key_{n}", NAME, (x, y, z), parent=lift)
        pivot["tools"] = tool
        obj = link(bpy.data.objects.new(f"KeyCap_{n}", cap), NAME, pivot)
        obj["tool_cap"] = tool
        logo(f"KeyLogo_{n}", "tools", tool, 0.0160, NAME, (0, 0.00905, 0), pivot, flat=True)
        # Stays on the case under the key, and shows as a blue edge once the key is chosen.
        s = k["cap"]
        mark = ring(f"KeyMark_{n}", rounded_outline(rect(s + 0.0030, s + 0.0030), 0.0052, 4), rounded_outline(rect(s - 0.002, s - 0.002), 0.0036, 4),
                    0.0030, M.flat("led", 0.5), NAME, (x, y - 0.0004, z), axis="y", bevel=0, parent=lift)
        mark["tool_mark"] = tool
    # The bottom row, in the Hero's colours.
    z = (rows / 2) * pitch
    spans = ((0, 1.5, "blue_pale"), (1.5, 1.5, "blue_pale"), (3, 5, "key"), (8, 1.5, "blue_pale"), (9.5, 1.5, "terracotta"))
    for i, (start, span, color) in enumerate(spans):
        x = (start + span / 2 - columns / 2) * pitch
        box(f"KeyWide_{i}", (pitch * span - 0.0038, 0.0088, 0.0234), M.flat(color, 0.7), NAME, (x, top + 0.0044, z), bevel=0.0028, segments=3,
            parent=lift)
    return root


def animate():
    """Starts flat on the desk, seen as in the Hero, and rises into a closer view."""
    lift = bpy.data.objects["KeysLift"]
    key(lift, 0, loc=(0, 0, 0), turn=(0, -42.5, 0))
    key(lift, 5, loc=(0, 0, 0), turn=(0, -42.5, 0))
    key(lift, C.CLIP, loc=(0, 0.052, 0.01), turn=(31, -13, 0))
