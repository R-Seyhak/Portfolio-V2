"""Paths, sizes and colours for the five toolkit objects.

Axes match glTF and three.js, in metres, as in the studio. The one difference: these
objects face +Z, towards the visitor, because each is looked at on its own.
"""
import json

from studio import config as studio

ROOT = studio.ROOT
OUT_WEB = ROOT / "public/toolkit"
STILLS = OUT_WEB / "stills"
SCREENS = OUT_WEB / "screens"
OUT_SOURCE = ROOT / "assets/toolkit"
TEXTURES = OUT_SOURCE / "textures"
PREVIEWS = OUT_SOURCE / "previews"
SCENE = json.loads((ROOT / "src/components/toolkit/toolkit.scene.json").read_text())
LOGOS = json.loads((TEXTURES / "logos.json").read_text())

FPS = 30
# Each object's signature action is one clip of this many frames. The site plays it
# forwards to arrive and backwards to leave, so it can stop or turn round at any point.
CLIP = 30

# The studio's texture helpers save next to whichever build is running.
studio.TEXTURES = TEXTURES
# The studio's colours, and the few that only these objects need.
studio.PALETTE.update({
    "housing": "#c3c5c8",
    "housing_shade": "#a7aab0",
    "vent": "#4a4d57",
    "ivory_disc": "#ebe4d8",
    "blue_disc": "#a6b9cc",
    "led": "#5b8fd0",
})

MONITOR = {"w": 0.80, "h": 0.517, "depth": 0.026, "bezel": 0.0215, "r": 0.042, "lift": 0.140, "yaw": -27.0}
RACK = {"w": 0.46, "d": 0.30, "h": 0.52, "modules": 5, "yaw": -24.0}
PHONE = {"w": 0.078, "h": 0.1702, "depth": 0.0088, "r": 0.0145, "bezel": 0.0034, "yaw": -20.0, "lean": 14.0}
DATA = {"r": 0.165, "h": 0.108, "bevel": 0.017, "rest": 0.004, "apart": 0.062}
KEYS = {"pitch": 0.0272, "cap": 0.0236, "columns": 11, "rows": 3}
