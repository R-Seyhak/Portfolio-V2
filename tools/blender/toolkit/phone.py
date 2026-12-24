"""03 Mobile. The Hero's phone and its oak stand, with a rounder frame and a separate screen."""
import math

import bpy

from studio import materials as M
from studio import textures as T
from studio.mesh import box, empty, lathe, rect, rounded_outline, slab

from . import config as C
from .common import crop, key, save_webp, screen

NAME = "Smartphone"
SHADED = ("PhoneStand",)
REACH = 0.03
SHADOW = {"size": (0.20, 0.17), "center": (0, 0), "reach": 0.05, "parent": "PhoneTurn"}
KEEP = ("PhoneScreen",)
EXPECTED = ("PhoneTurn", "PhoneScreen")

# Whole application screens, cut out of the pictures the portfolio already shows with each project.
# (source, box around the screen itself in the picture's own pixels)
PREVIEWS = {
    "phumiyerng-home": ("phumiyerng/km-1.jpg", (83, 440, 506, 1412)),
    "phumiyerng-trips": ("phumiyerng/km-2.jpg", (391, 469, 814, 1441)),
    "phumiyerng-product": ("phumiyerng/km-3.jpg", (83, 469, 506, 1441)),
    "nis-hrm-services": ("nis-hrm/store-2.jpg", (373, 379, 820, 1404)),
    "nis-hrm-reports": ("nis-hrm/store-3.jpg", (79, 379, 526, 1404)),
}
SIZE = (420, 964)  # the shape of those screens, which the phone's own screen shares


def previews():
    made = {}
    for name, (source, area) in PREVIEWS.items():
        image = crop(f"preview-{name}", C.ROOT / "public/photos" / source, area, SIZE)
        save_webp(image, C.OUT_WEB / "previews" / f"{name}.webp", 84)
        image.pack()
        made[name] = image
    return made


def build():
    p = C.PHONE
    pictures = previews()
    frame, glass = M.flat("charcoal", 0.5, 0, 0.35), M.flat("charcoal_deep", 0.35)
    oak = M.textured("oak", T.oak(), 0.8)
    root = empty(NAME, NAME)
    turn = empty("PhoneTurn", NAME, parent=root)
    box("PhoneStand", (0.092, 0.018, 0.066), oak, NAME, (0, 0.009, 0), bevel=0.0055, segments=4, parent=turn)
    lean = empty("PhoneLean", NAME, (0, 0.0145, 0.004), parent=turn)
    lean.rotation_euler = (math.radians(-p["lean"]), 0, 0)
    mid, half = p["h"] / 2, p["depth"] / 2
    body = empty("PhoneBody", NAME, (0, mid, 0), parent=lean)
    slab("PhoneFrame", rounded_outline(rect(p["w"], p["h"]), p["r"], 9), p["depth"], frame, NAME, (0, 0, -half), axis="z",
         bevel=0.0026, segments=4, parent=body)
    b = p["bezel"]
    slab("PhoneGlass", rounded_outline(rect(p["w"] - 0.0034, p["h"] - 0.0034), p["r"] - 0.0018, 9), 0.0005, glass, NAME, (0, 0, half - 0.0002),
         axis="z", bevel=0, parent=body)
    first = M.screen("phone_preview", pictures["phumiyerng-home"])
    screen("PhoneScreen", p["w"] - 2 * b, p["h"] - 2 * b, p["r"] - b + 0.001, first, NAME, (0, 0, half + 0.0006), body, 9)
    # Seen while it turns: buttons on the edge, and the cameras on its back.
    for i, (y, length) in enumerate(((0.034, 0.012), (0.017, 0.012))):
        box(f"PhoneButton_{i}", (0.0014, length, 0.0030), frame, NAME, (-p["w"] / 2 - 0.0003, y, 0), bevel=0.0006, segments=2, parent=body)
    box("PhoneButton_2", (0.0014, 0.020, 0.0030), frame, NAME, (p["w"] / 2 + 0.0003, 0.026, 0), bevel=0.0006, segments=2, parent=body)
    slab("PhoneCameras", rounded_outline(rect(0.030, 0.030, 0.018, 0.058), 0.008, 5), 0.0018, frame, NAME, (0, 0, -half - 0.0016), axis="z",
         bevel=0.0007, segments=2, parent=body)
    return root


def animate():
    """Shows its back first, then turns round to the visitor."""
    turn = bpy.data.objects["PhoneTurn"]
    key(turn, 0, turn=(0, C.PHONE["yaw"] + 122, 0))
    key(turn, C.CLIP, turn=(0, C.PHONE["yaw"], 0))
