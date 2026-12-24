"""The seated base pose. Positions are relative to the chair: the floor point
under the seat is the origin and +Z is the way the chair faces."""
import math

from mathutils import Quaternion, Vector

from . import config as C
from .rig import X, Y, Z

DESK_Z = C.SEAT[2]
KEY_Y = C.DESK_TOP + 0.022
KEY_LIFT = 0.060  # wrist over the keycaps
R = math.radians


def keyboard_wrist(side):
    s = 1 if side == "Left" else -1
    return Vector((s * 0.088, KEY_Y + KEY_LIFT, C.KEYBOARD["center"][1] - DESK_Z - 0.128))


def mouse_wrist():
    return Vector((C.MOUSE[0] - 0.026, C.DESK_TOP + 0.060, C.MOUSE[1] - DESK_Z - 0.090))


def spine(pose, pitch=0.0, yaw=0.0, roll=0.0):
    """Leans the torso, shared over the three spine bones. Radians."""
    for name, share in (("Spine", 0.34), ("Chest", 0.33), ("UpperChest", 0.33)):
        pose.turn(name, pitch * share, yaw * share, roll * share)


def look(pose, pitch=0.0, yaw=0.0, roll=0.0):
    """Turns the head, shared with the neck. Radians, positive pitch looks down."""
    for name, share in (("Neck", 0.4), ("Head", 0.6)):
        pose.turn(name, pitch * share, yaw * share, roll * share)


def base(rig, hip=(0.0, 0.0, 0.0), hip_pitch=0.0, lean=0.12, lean_yaw=0.0, lean_roll=0.0,
         head_pitch=0.10, head_yaw=0.0, head_roll=0.0, feet=None):
    """Hips on the seat, thighs forward, feet flat, torso leaning a little to the desk."""
    pose = rig.idle.copy()
    pose.hips = Vector((hip[0], C.HIP_SEATED + hip[1], -0.015 + hip[2]))
    pose.q["Hips"] = Quaternion(X, hip_pitch) @ pose.q["Hips"]
    spine(pose, lean, lean_yaw, lean_roll)
    look(pose, head_pitch, head_yaw, head_roll)
    plant_feet(pose, feet)
    return pose


FEET = {"Left": ((0.092, 0.088, 0.185), 8.0, 0.0), "Right": ((-0.096, 0.088, 0.150), -10.0, 0.0)}


def plant_feet(pose, feet=None):
    for side, (ankle, yaw, pitch) in (feet or FEET).items():
        s = 1 if side == "Left" else -1
        pose.leg(side, ankle, R(yaw), R(pitch), knee=(s * 0.12, 0.75, 1.0))


def type_arm(pose, side, wrist=None, lift=0.0, curl=0.42, curls=None, splay=0.0, thumb=0.1):
    s = 1 if side == "Left" else -1
    goal = (wrist or keyboard_wrist(side)) + Vector((0, lift, 0))
    pose.arm(side, goal, (s * 0.55, -0.75, -0.55), (-s * (0.10 + splay), -0.10, 1.0), (s * 0.12, 1.0, 0.10),
             curl=curl, curls=curls, thumb=thumb)


def typing(rig, **kw):
    pose = base(rig, **kw)
    type_arm(pose, "Left")
    type_arm(pose, "Right")
    return pose
