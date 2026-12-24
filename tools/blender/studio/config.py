"""Every dimension, colour and path for the studio.

Studio axes match glTF and three.js, in metres: +X is the seated avatar's left,
+Y is up and +Z is the way the avatar faces (towards the wall). Helpers in
mesh.py convert to Blender's Z-up axes, and the exporter converts them back.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
AVATAR_GLB = ROOT / "public/models/rith-avatar.glb"
OUT_WEB = ROOT / "public/studio"
OUT_SOURCE = ROOT / "assets/studio"
LAYOUT = ROOT / "src/components/studio/studio.layout.json"
PREVIEWS = OUT_SOURCE / "previews"
COMPARISON = OUT_SOURCE / "camera-comparison"
TEXTURES = OUT_SOURCE / "textures"
PHOTOS = ROOT / "public/photos"

FPS = 30

# --- Camera ------------------------------------------------------------------
# First solved from the reference's straight edges, which gave variant A below. Raised
# from there to show more of the desk, starting from variant B. `yaw` is how far the
# camera sits off the rear axis.
CAMERA = {
    "frame": (2048, 1280),
    "vfov_deg": 34.0,
    "yaw_deg": 42.5,
    "pitch_deg": 25.5,
    "position": (-2.063, 2.854, -3.077),
    "sensor_mm": 24.0,  # vertical sensor fit
}

# Rendered side by side with `--compare-cameras`. Each entry replaces parts of CAMERA.
CAMERA_VARIANTS = {
    "A-baseline": {"yaw_deg": 41.75, "pitch_deg": 16.29, "vfov_deg": 36.73, "position": (-1.931, 2.124, -2.981)},
    "B-raised-8": {"yaw_deg": 41.75, "pitch_deg": 24.29, "vfov_deg": 36.73, "position": (-1.812, 2.608, -2.847)},
    "C-raised-12": {"yaw_deg": 44.0, "pitch_deg": 28.29, "vfov_deg": 33.0, "position": (-2.174, 3.215, -3.098)},
}

# The fallback picture covers this many reference frames across and down, centred.
FALLBACK_SPREAD = (1.5, 1.2)

# --- Placement ---------------------------------------------------------------
SEAT = (0.0, 0.0, 0.08)          # floor point under the seated hips
HIP_SEATED = 0.300               # hip joint height while seated
WALL_Z = 1.0
DESK_TOP = 0.53
DESK_THICK = 0.05
CHAIR_BACK = (0.05, 0.0, -0.16)  # where the chair rolls to
CHAIR_BACK_YAW = 112.0           # degrees, towards the clear exit
CHAIR_REST = (-0.045, 0.0, -0.105)  # where it settles once the avatar has pushed off
CHAIR_REST_YAW = 150.0           # degrees, seat open to the room
GREET = (0.170, 0.0, -0.440)     # where the avatar stands to say hello
GREET_YAW = 220.0                # degrees, facing the camera
GREET_LIFT = 0.17                # radians the head tips up to meet the camera. The site uses the same value
RUG = {"left": 1.27, "right": -1.20, "back": 0.33, "front": -2.15}  # runs on past the bottom of the frame
PINBOARD_Y = 1.532               # height of its middle
SHELF_Y = 1.322                  # underside

MONITOR = {"w": 0.80, "h": 0.50, "bottom": 0.712, "depth": 0.035, "bezel": 0.022, "r": 0.05}
MONITOR_LEFT = {"center": (0.519, 0.590), "yaw": 20.0}
MONITOR_RIGHT = {"center": (-0.300, 0.720), "yaw": -4.0}
KEYBOARD = {"center": (0.0, 0.445), "w": 0.40, "d": 0.135}
MOUSE = (-0.285, 0.440)

# --- Colours (sRGB) ----------------------------------------------------------
PALETTE = {
    "ivory": "#f3ede2",
    "ivory_shade": "#e6ddce",
    "oak": "#d8b588",
    "oak_light": "#e3c79d",
    "charcoal": "#3b3d48",
    "charcoal_deep": "#25272f",
    "steel": "#a9adb5",
    "blue": "#7f98b4",
    "blue_deep": "#50698a",
    "blue_pale": "#ccd6df",
    "cream": "#f0e8da",
    "sage": "#9fb097",
    "terracotta": "#c47f5c",
    "cork": "#bd9470",
    "leaf": "#6f9a5b",
    "leaf_dark": "#547f49",
    "soil": "#5a4436",
    "paper": "#faf6ee",
    "ceramic": "#f4f0e8",
    "pin": "#d0695a",
    "key": "#ebe5da",
    "graphite": "#2c2d34",
}
