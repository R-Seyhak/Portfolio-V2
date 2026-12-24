"""01 Frontend. The Hero's monitor, refined: a thinner matte shell, a separate screen and a slim stand."""
from studio import materials as M
from studio.mesh import empty, rect, rounded_outline, slab

from . import config as C
from .common import key, picture, screen

NAME = "Monitor"
SHADED = ("MonitorNeck", "MonitorFoot", "MonitorCase", "MonitorBack")
SHADOW = {"size": (0.62, 0.46), "center": (0, -0.03), "reach": 0.20, "parent": "MonitorTurn"}


def build():
    m = C.MONITOR
    case, deep = M.flat("charcoal", 0.62, 0, 0.3), M.flat("charcoal_deep", 0.5)
    root = empty(NAME, NAME)
    turn = empty("MonitorTurn", NAME, parent=root)
    mid = m["lift"] + m["h"] / 2
    head = empty("MonitorHead", NAME, (0, mid, 0), parent=turn)
    front = m["depth"] / 2
    slab("MonitorCase", rounded_outline(rect(m["w"], m["h"]), m["r"], 8), m["depth"], case, NAME, (0, 0, -front), axis="z",
         bevel=0.008, segments=4, parent=head)
    slab("MonitorBack", rounded_outline(rect(0.36, 0.25), 0.05, 5), 0.018, case, NAME, (0, -0.02, -front - 0.016), axis="z",
         bevel=0.009, segments=3, parent=head)
    b = m["bezel"]
    slab("MonitorGlass", rounded_outline(rect(m["w"] - b * 1.35, m["h"] - b * 1.35), m["r"] - 0.010, 8), 0.0016, deep, NAME,
         (0, 0, front - 0.0004), axis="z", bevel=0, parent=head)
    w, h, r = m["w"] - 2 * b, m["h"] - 2 * b, m["r"] - b + 0.003
    page = M.screen("monitor_screen", picture("portfolio-page", C.SCREENS / "portfolio.webp"))
    screen("MonitorScreen", w, h, r, page, NAME, (0, 0, front + 0.0020), head)
    # The site draws on this one. It holds whatever a chosen tool adds to the page, and lifts off the screen.
    layer = M.flat("paper", 0.6)
    screen("MonitorLayer", w, h, r, layer, NAME, (0, 0, front + 0.0032), head).hide_render = True

    neck = [(-0.029, 0), (0.029, 0), (0.024, mid), (-0.024, mid)]
    slab("MonitorNeck", rounded_outline(neck, 0.006, 3), 0.014, case, NAME, (0, 0.006, -front - 0.030), axis="z", bevel=0.004,
         segments=3, parent=turn)
    slab("MonitorFoot", rounded_outline(rect(0.27, 0.175, 0, -0.012), 0.038, 7), 0.008, case, NAME, bevel=0.003, segments=3, parent=turn)
    return root


def animate():
    from .common import bpy
    turn = bpy.data.objects["MonitorTurn"]
    key(turn, 0, turn=(0, 0, 0))
    key(turn, C.CLIP, turn=(0, C.MONITOR["yaw"], 0))
