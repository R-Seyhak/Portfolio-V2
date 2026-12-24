"""The avatar's supplementary performances.

Every clip is a function of time that returns one `Frame`: the body pose, where the
body stands (root), what the chair is doing, and the face. Contacts are solved with IK
in world space first, then written relative to the root, so feet never slide and the
site applies the travel exactly once.

Root, chair and face travel in the same file as small control nodes:
  StudioRoot   position and turn of the whole avatar
  ChairRoot    rolling, ChairTurn: swivel
  FaceCtrl     translation x, y, z = smile, browRaise, mouthOpen
  LidCtrl      translation x = blinkBoth
  MouseCtrl    translation x, z = how far the mouse has moved from its place
"""
import math
from dataclasses import dataclass, field

import bpy
import numpy as np
from mathutils import Quaternion, Vector

from . import config as C
from . import seated as S
from .rig import FINGERS, X, Y, Z, Pose

R = math.radians
SIDES = ("Left", "Right")


@dataclass
class Frame:
    pose: Pose
    root: tuple                       # (Vector on the floor, yaw in radians)
    chair: tuple                      # same
    face: tuple = (0.0, 0.0, 0.0)     # smile, browRaise, mouthOpen
    lids: float = 0.0
    mouse: tuple = (0.0, 0.0)


@dataclass
class Clip:
    name: str
    seconds: float
    sample: object
    loop: bool = False
    follows: str = ""                 # the clip whose last pose this one starts on
    note: str = ""
    frames: list = field(default_factory=list)


# --- small helpers -----------------------------------------------------------
def smooth(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3 - 2 * u)


def ease(t, a, b):
    return smooth((t - a) / (b - a))


def at(t, *keys):
    """Reads eased keys: at(t, (0, 0), (0.4, 1)). Values may be numbers or Vectors."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            return v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0))
    return keys[-1][1]


def spin(yaw):
    return Quaternion(Y, yaw)


def to_world(frame, p):
    pos, yaw = frame
    return pos + spin(yaw) @ Vector(p)


def to_local(frame, p):
    pos, yaw = frame
    return spin(-yaw) @ (Vector(p) - pos)


SEAT = (Vector(C.SEAT), 0.0)
BACK = (Vector(C.CHAIR_BACK), R(C.CHAIR_BACK_YAW))
REST = (Vector(C.CHAIR_REST), R(C.CHAIR_REST_YAW))  # the chair, once left alone
GREET = (Vector(C.GREET), R(C.GREET_YAW))
STAND_Z = 0.198                                    # feet ahead of the chair when rising
STAND = (to_world(BACK, (0, 0, STAND_Z)), BACK[1])
STANCE = 0.078                                     # half the width between planted feet


class Studio:
    """Holds the rig and builds each clip."""

    def __init__(self, rig):
        self.rig = rig
        w = rig.idle.world()
        self.ankle = {s: w[f"{s}Foot"][0] for s in SIDES}
        self.toe = {s: w[f"{s}Toes"][0] for s in SIDES}
        self.idle_yaw = {"Left": 0.0, "Right": 0.0}
        rng = np.random.default_rng(3)
        # Key presses for the typing loop: (time, side, finger). None near the ends or in pauses.
        self.taps = []
        for side in SIDES:
            t = 0.25 if side == "Left" else 0.33
            while t < 7.75:
                if not (3.0 < t < 3.75 or 6.35 < t < 7.05):
                    self.taps.append((t, side, int(rng.integers(0, 4))))
                t += float(rng.uniform(0.15, 0.30))

    # ---- seated --------------------------------------------------------------
    def seated(self, t=0.0, breath=0.0, arms=True, **kw):
        kw.setdefault("lean", 0.12)
        kw["lean"] += breath * 0.010
        pose = S.base(self.rig, **kw)
        for side in SIDES:
            pose.turn(f"{side}Shoulder", roll=(1 if side == "Left" else -1) * breath * 0.010)
        if arms:
            S.type_arm(pose, "Left")
            S.type_arm(pose, "Right")
        return pose

    def typing(self, t):
        loop = 2 * math.pi * t / 8.0
        breath = math.sin(loop * 2)
        # Glances: the project screen, then the code screen.
        yaw = at(t, (2.75, 0.0), (3.15, 0.44), (3.65, 0.44), (4.05, 0.0), (6.15, 0.0), (6.5, -0.36), (6.95, -0.36), (7.35, 0.0))
        pitch = 0.10 + at(t, (2.75, 0), (3.15, -0.10), (3.65, -0.10), (4.05, 0), (6.15, 0), (6.5, -0.09), (6.95, -0.09), (7.35, 0))
        pitch += 0.018 * math.sin(loop * 3) + 0.012 * math.sin(loop * 5)
        pose = self.seated(breath=breath, arms=False, head_yaw=yaw, head_pitch=pitch,
                           head_roll=0.025 * math.sin(loop), lean_yaw=yaw * 0.16, lean_roll=0.008 * math.sin(loop * 2))
        for side in SIDES:
            s = 1 if side == "Left" else -1
            curls, press = [0.0] * 4, 0.0
            for when, hand, finger in self.taps:
                if hand == side and abs(t - when) < 0.14:
                    k = math.exp(-((t - when) / 0.045) ** 2)
                    curls[finger] += 0.24 * k
                    press += 0.0045 * k
            drift = Vector((s * 0.006 * math.sin(loop * 3 + s) - s * 0.006 * math.sin(s), 0.003 * math.sin(loop * 4), 0.006 * math.sin(loop * 2)))
            S.type_arm(pose, side, S.keyboard_wrist(side) + drift, lift=-press, curls=curls)
        lids = 0.0
        return Frame(pose, SEAT, SEAT, (0.12, 0.0, 0.0), lids)

    def idle(self, t):
        loop = 2 * math.pi * t / 4.0
        pose = self.seated(breath=math.sin(loop), head_pitch=0.10 + 0.014 * math.sin(loop), head_roll=0.012 * math.sin(loop))
        return Frame(pose, SEAT, SEAT, (0.12, 0, 0))

    def mouse(self, t):
        reach = at(t, (0.05, 0), (0.6, 1), (3.55, 1), (4.15, 0))
        circle = 2 * math.pi * (t - 0.75) / 1.30
        moving = at(t, (0.75, 0), (1.0, 1), (3.0, 1), (3.35, 0))
        look = at(t, (0.15, 0), (0.65, 1), (3.5, 1), (4.1, 0))
        slide = (0.016 * math.sin(circle) * moving, 0.012 * math.cos(circle) * moving)
        pose = self.seated(breath=math.sin(2 * math.pi * t / 4.4), arms=False, head_yaw=-0.34 * look - 0.06 * moving * math.sin(circle),
                           head_pitch=0.10 - 0.08 * look, lean_yaw=-0.07 * look)
        S.type_arm(pose, "Left")
        wrist = S.keyboard_wrist("Right").lerp(S.mouse_wrist(), reach)
        wrist += Vector((slide[0], 0.030 * math.sin(math.pi * reach), slide[1]))
        click = max(math.exp(-((t - k) / 0.05) ** 2) for k in (1.55, 2.75, 2.92))
        S.type_arm(pose, "Right", wrist, curl=0.42 - 0.20 * reach, curls=[0.14 * click, 0.02 * reach, 0.05 * reach, 0.08 * reach], splay=-0.12 * reach)
        return Frame(pose, SEAT, SEAT, (0.12 + 0.12 * look, 0, 0), mouse=slide)

    # ---- greeting ------------------------------------------------------------
    def look(self, t):
        """0.70 s. Brows first, then the head, then the chest follows."""
        head = at(t, (0.06, 0), (0.52, 1), (0.70, 1))
        chest = at(t, (0.16, 0), (0.64, 1))
        brow = at(t, (0.0, 0), (0.18, 1), (0.70, 0.8))
        stop = at(t, (0.0, 0), (0.22, 1))
        pose = self.seated(arms=False, head_yaw=-1.22 * head, head_pitch=0.10 - 0.12 * head, head_roll=0.07 * head,
                           lean_yaw=-0.42 * chest, lean=0.12 - 0.05 * chest)
        for eye in SIDES:
            pose.turn(f"{eye}Eye", yaw=-0.34 * at(t, (0.0, 0), (0.16, 1)))
        for side in SIDES:
            S.type_arm(pose, side, lift=0.012 * stop, curl=0.42 - 0.12 * stop)
        return Frame(pose, SEAT, SEAT, (0.12 + 0.40 * chest, 0.95 * brow, 0.34 * at(t, (0.1, 0), (0.34, 1), (0.70, 0.45))))

    def _hands_on_thighs(self, pose, weight=1.0, lift=0.0):
        w = pose.world()
        for side in SIDES:
            s = 1 if side == "Left" else -1
            hip, knee = w[f"{side}UpperLeg"][0], w[f"{side}LowerLeg"][0]
            goal = hip.lerp(knee, 0.62) + Vector((s * 0.012, 0.098 + lift, -0.045))
            along = (knee - hip).normalized()
            pose.arm(side, goal, (s * 0.8, -0.35, -0.6), along + Vector((-s * 0.15, -0.15, 0)), (s * 0.15, 1, 0.1), curl=0.34, thumb=0.2, weight=weight)

    def push(self, t, neutral=False):
        """0.95 s. Hands to the desk edge, feet plant, the chair rolls and turns.
        `neutral` leaves out the look over the shoulder, for rolling back in."""
        roll = at(t, (0.16, 0.0), (0.74, 1.0))
        turn = at(t, (0.28, 0.0), (0.93, 1.0))
        pos = SEAT[0].lerp(BACK[0], roll)
        chair = (pos, BACK[1] * turn)
        look = 0.0 if neutral else 1.0
        yaw = at(t, (0.02, -1.22 * look), (0.42, 0.10), (0.95, 0.80))
        pose = self.seated(arms=False, hip=(0, 0, 0.010 * at(t, (0.05, 0), (0.3, 1), (0.9, 0))),
                           head_yaw=yaw, head_pitch=0.10 - 0.12 * look * (1 - ease(t, 0.0, 0.4)) - 0.06 * ease(t, 0.4, 0.9),
                           head_roll=0.07 * look * (1 - ease(t, 0, 0.35)),
                           lean_yaw=at(t, (0.0, -0.42 * look), (0.36, 0.05), (0.7, 0.16), (0.95, 0.10)),
                           lean=at(t, (0.0, 0.12 - 0.05 * look), (0.24, 0.20), (0.62, 0.04), (0.95, 0.10)))
        # Feet push against the floor, then lift and ride round with the seat.
        ride = at(t, (0.34, 0.0), (0.62, 1.0))
        lift = 0.030 * math.sin(math.pi * ease(t, 0.34, 0.92))
        feet = {}
        for side in SIDES:
            s = 1 if side == "Left" else -1
            ankle, foot_yaw, _ = S.FEET[side]
            planted = to_local(chair, to_world(SEAT, ankle))
            local = Vector((s * STANCE, ankle[1], STAND_Z))
            goal = planted.lerp(local, ride) + Vector((0, lift, 0))
            swing = (1 - ride) * -math.degrees(chair[1])
            feet[side] = (goal, foot_yaw * (1 - ride) + swing + s * 5.0 * ride, 9.0 * at(t, (0.1, 0), (0.32, 1), (0.6, 0)))
        S.plant_feet(pose, feet)
        # Hands: keys, desk edge, back clear of the desk, then down to the thighs.
        edge_world = {side: Vector(((1 if side == "Left" else -1) * 0.135, C.DESK_TOP + 0.060, 0.262)) for side in SIDES}
        to_edge, to_clear, to_lap = ease(t, 0.0, 0.17), ease(t, 0.27, 0.48), ease(t, 0.46, 0.80)
        rest = pose.copy()
        self._hands_on_thighs(rest)
        for side in SIDES:
            keys_goal = S.keyboard_wrist(side) + Vector((0, 0.012 * look, 0))
            goal = keys_goal.lerp(to_local(chair, edge_world[side]), to_edge)
            goal = goal.lerp(Vector(((1 if side == "Left" else -1) * 0.150, C.DESK_TOP + 0.085, 0.150)), to_clear)
            shoulder = pose.world()[f"{side}UpperArm"][0]
            reach = goal - shoulder
            if reach.length > 0.372:  # lets go once the arm is nearly straight
                goal = shoulder + reach.normalized() * 0.372
            goal.y += 0.020 * math.sin(math.pi * to_edge)
            S.type_arm(pose, side, goal, curl=0.42 - 0.12 * look * (1 - to_edge) - 0.10 * to_edge)
        pose = _mix_arms(pose, rest, to_lap)
        for eye in SIDES:
            pose.turn(f"{eye}Eye", yaw=-0.34 * look * (1 - ease(t, 0.0, 0.3)))
        face = (0.52 * look + 0.12 * (1 - look), 0.76 * look * (1 - ease(t, 0.1, 0.8)) + 0.0, 0.153 * look * (1 - ease(t, 0.0, 0.3)))
        return Frame(pose, chair, chair, face)

    def stand(self, t, looking=True):
        """1.20 s. Nose over toes, hips lift, then knees and torso straighten."""
        T = 1.20
        slide = ease(t, 0.10, 0.92)
        root = (BACK[0].lerp(STAND[0], slide), BACK[1])
        lean = at(t, (0.0, 0.10), (0.44, 0.66), (0.62, 0.58), (1.12, 0.0))
        up = at(t, (0.30, 0.0), (1.02, 1.0))
        # Hips travel forward over the feet before they rise.
        hip = Vector((0, C.HIP_SEATED + (0.470 - C.HIP_SEATED) * up + 0.012 * math.sin(math.pi * ease(t, 0.12, 0.46)),
                      -0.015 + (STAND_Z + 0.015) * at(t, (0.06, 0), (0.58, 0.72), (1.02, 1.0))))
        pose = self.rig.idle.copy()
        pose.hips = to_local(root, to_world(BACK, hip))
        tip = 0.34 * at(t, (0.0, 0), (0.44, 1), (0.62, 0.9), (1.06, 0))
        pose.q["Hips"] = Quaternion(X, tip) @ pose.q["Hips"]
        S.spine(pose, lean - tip * 0.8, at(t, (0.0, 0.10), (0.7, 0.05), (1.2, 0.08 if looking else 0.0)))
        gaze = at(t, (0.0, 0.80), (0.40, 0.55), (T, 1.02)) if looking else at(t, (0.0, 0.80), (0.5, 0.3), (T, 0.0))
        S.look(pose, 0.06 - (lean - 0.10) * 0.80 * (1 if looking else 0.5) - 0.02 * (1 - ease(t, 0, 0.3)), gaze)
        feet = {}
        for side in SIDES:
            s = 1 if side == "Left" else -1
            world = to_world(BACK, (s * STANCE, 0.088, STAND_Z))
            feet[side] = (to_local(root, world), s * 5.0, 0.0)
        S.plant_feet(pose, feet)
        press = 1 - ease(t, 0.50, 0.98)
        self._hands_on_thighs(pose, press, 0.0)
        smile = at(t, (0, 0.52 if looking else 0.12), (T, 0.62 if looking else 0.12))
        return Frame(pose, root, BACK, (smile, 0.0, 0.0))

    # The path curves from the chair's exit round to the visitor.
    def _path(self, u):
        p0, p3 = STAND[0], GREET[0]
        d0 = spin(STAND[1]) @ Z * 0.10
        d3 = spin(R(205)) @ Z * 0.12
        a, b = p0 + d0, p3 - d3
        v = 1 - u
        return p0 * v ** 3 + a * 3 * v * v * u + b * 3 * v * u * u + p3 * u ** 3

    def _path_yaw(self, u):
        return STAND[1] + (GREET[1] - STAND[1]) * smooth(u * 0.92 + 0.08 * u)

    #        foot   lifts  lands  path position it lands on
    STEPS = (("Left", 0.04, 0.38, 0.42), ("Right", 0.40, 0.76, 0.86), ("Left", 0.78, 1.10, 1.0), ("Right", 1.12, 1.38, 1.0))
    WALK = 1.45

    def _chair_left(self, t):
        """The push-off sends the chair back and round. It overshoots a little, then settles."""
        roll = at(t, (0.0, 0.0), (0.62, 1.0))
        k = max(0.0, t - 0.05)
        ring = math.exp(-4.2 * k) * (math.cos(7.0 * k) + 0.6 * math.sin(7.0 * k))
        turn = 1 - ring * (1 - ease(t, 1.05, self.WALK))
        return (BACK[0].lerp(REST[0], roll), BACK[1] + (REST[1] - BACK[1]) * turn)

    def _chair_caught(self, t):
        """On the way back, the chair only moves once the avatar's leg reaches it."""
        k = ease(t, 0.95, 1.60)
        return (REST[0].lerp(BACK[0], k), REST[1] + (BACK[1] - REST[1]) * k)

    def walk(self, t, arriving=True):
        """Three steps and a settle, on world-locked feet."""
        u = at(t, (0.0, 0.0), (0.22, 0.10), (0.58, 0.46), (0.95, 0.84), (1.30, 1.0))
        root = (self._path(u), self._path_yaw(u))
        fade_in, fade_out = ease(t, 0.0, 0.18), 1 - ease(t, 1.18, self.WALK)
        stride = fade_in * fade_out
        feet, support, swing = {}, 0.0, {"Left": 0.0, "Right": 0.0}
        for side in SIDES:
            s = 1 if side == "Left" else -1
            spot = (STAND[0], STAND[1], 0.078, 5.0)
            lift = pitch = 0.0
            for foot, a, b, place in self.STEPS:
                if foot != side or t < a:
                    continue
                yaw = self._path_yaw(place)
                half = abs(self.ankle[side].x) if place == 1.0 else 0.072
                nxt = (self._path(place), yaw, half, 0.0 if place == 1.0 else 3.0)
                k = ease(t, a, b)
                if t < b:
                    p = (t - a) / (b - a)
                    lift = 0.046 * math.sin(math.pi * p) ** 1.2
                    pitch = at(p, (0, 0.0), (0.18, 26.0), (0.55, 6.0), (0.86, -11.0), (1.0, 0.0))
                    support += -s * math.sin(math.pi * p)
                    swing[side] = 1.0
                    spot = tuple(q0.lerp(q1, k) if isinstance(q0, Vector) else q0 + (q1 - q0) * k for q0, q1 in zip(spot, nxt))
                else:
                    spot = nxt
            pos, yaw, half, out = spot
            # The heel peels off the floor by rolling over the ball of the foot.
            world_yaw = yaw + s * R(out)
            ankle = pos + spin(yaw) @ Vector((s * half, 0.088, 0))
            if pitch > 0:
                ball = Vector((0, 0.026 - 0.088, 0.085))
                ankle += spin(world_yaw) @ (ball - Quaternion(X, R(pitch)) @ ball)
            ankle.y += lift
            feet[side] = (to_local(root, ankle), math.degrees(world_yaw - root[1]), pitch)
        pose = self.rig.idle.copy()
        beat = sum(math.sin(math.pi * (t - a) / (b - a)) for _, a, b, _ in self.STEPS if a <= t <= b)
        pose.hips = Vector((0.020 * support * stride, 0.470 - 0.026 * stride + 0.012 * beat * stride, 0.004 * stride))
        # Opposite arm and leg: positive when the left leg is ahead.
        ahead = (feet["Left"][0].z - feet["Right"][0].z) / 0.16
        ahead = max(-1.2, min(1.2, ahead)) * stride
        pose.q["Hips"] = Quaternion(Y, -0.09 * ahead) @ Quaternion(Z, 0.035 * support * stride) @ pose.q["Hips"]
        S.spine(pose, 0.055 * stride, 0.15 * ahead + (0.08 * (1 - ease(t, 0, 0.7)) if arriving else 0), -0.03 * support * stride)
        # Keeps looking at the visitor, as far as a neck comfortably turns.
        if arriving:
            gaze = min(1.02, max(0.0, GREET[1] - root[1])) * (1 - ease(t, 1.0, self.WALK))
            pitch = 0.06 * (1 - ease(t, 1.0, self.WALK))
        else:  # played backwards: a glance at the chair behind
            gaze = at(self.WALK - t, (0.0, 0.0), (0.45, 0.72), (0.9, 0.55), (self.WALK, 0.0))
            pitch = 0.16 * at(self.WALK - t, (0, 0), (0.45, 1), (self.WALK, 0)) + 0.06 * ease(self.WALK - t, 1.0, self.WALK)
        S.look(pose, pitch, gaze)
        S.plant_feet(pose, feet)
        for side in SIDES:
            s = 1 if side == "Left" else -1
            pose.turn(f"{side}UpperArm", pitch=s * 0.34 * ahead, roll=s * 0.05 * stride)
            pose.turn(f"{side}LowerArm", pitch=-0.24 * stride - 0.10 * max(0, -s * ahead))
        settle = ease(t, 1.28, self.WALK)
        pose = pose.blend(self.rig.idle, settle)
        smile = 0.62 if arriving else 0.12
        return Frame(pose, root, self._chair_left(t), (smile, 0, 0))

    # ---- back to work --------------------------------------------------------
    def walk_back(self, t):
        frame = self.walk(self.WALK * (1 - t / 1.65), arriving=False)
        frame.chair = self._chair_caught(t)
        return frame

    def sit(self, t):
        """Lowers into the chair, then rolls and turns back to the desk."""
        if t <= 1.25:
            frame = self.stand(1.20 * (1 - t / 1.25), looking=False)
        else:
            frame = self.push(0.95 * (1 - (t - 1.25) / 1.10), neutral=True)
        return frame

    # ---- sleep ---------------------------------------------------------------
    FOLD = (0.074, 0.25)  # wrist height over the desk, elbow lift
    SLUMP = dict(lean=0.52, lean_roll=0.05, head_pitch=0.62, head_roll=0.16, head_yaw=0.14)

    def _drowsy(self, k, breath=0.0, nod=0.0):
        """0 is the typing pose, 1 is asleep over folded arms."""
        mix = lambda a, b: a + (b - a) * k
        pose = self.seated(arms=False, lean=mix(0.12, self.SLUMP["lean"]) + 0.012 * breath, lean_roll=mix(0, self.SLUMP["lean_roll"]),
                           head_pitch=mix(0.10, self.SLUMP["head_pitch"]) + nod - 0.010 * breath,
                           head_roll=mix(0, self.SLUMP["head_roll"]), head_yaw=mix(0, self.SLUMP["head_yaw"]))
        for side in SIDES:
            s = 1 if side == "Left" else -1
            keys_goal = S.keyboard_wrist(side)
            fold = Vector((s * 0.050, C.DESK_TOP + self.FOLD[0] + (0.0 if s > 0 else 0.028), 0.292 + (0.030 if s > 0 else 0.0)))
            goal = keys_goal.lerp(fold, k) + Vector((0, 0.018 * math.sin(math.pi * k), 0))
            pose.arm(side, goal, Vector((s * 0.55, -0.75, -0.55)).lerp(Vector((s * 1.0, self.FOLD[1], 0.0)), k),
                     Vector((-s * 0.10, -0.10, 1.0)).lerp(Vector((-s * 1.0, -0.06, 0.45)), k), (s * 0.12, 1.0, 0.10), curl=0.42 - 0.10 * k, thumb=0.1)
        return pose

    def doze(self, t):
        k = at(t, (0.5, 0.0), (1.25, 0.34), (1.6, 0.22), (2.7, 1.0))
        nod = at(t, (0.0, 0), (0.55, 0.20), (0.85, 0.05), (1.35, 0.24), (1.65, 0.02), (2.7, 0.0))
        lids = at(t, (0.0, 0), (0.6, 0.72), (0.85, 0.30), (1.35, 0.92), (1.65, 0.48), (2.3, 1.0))
        return Frame(self._drowsy(k, 0, nod), SEAT, SEAT, (0.12 * (1 - ease(t, 0, 1)), 0.30 * at(t, (1.4, 0), (1.62, 1), (1.95, 0)), 0), lids)

    def sleep(self, t):
        breath = math.sin(2 * math.pi * t / 5.0)
        return Frame(self._drowsy(1.0, breath * 1.6), SEAT, SEAT, (0, 0, 0.05 + 0.05 * breath), 1.0)

    def wake(self, t):
        """1.50 s. Shoots upright, checks both sides, and is suddenly very busy."""
        k = at(t, (0.0, 1.0), (0.20, -0.16), (0.42, 0.06), (0.75, 0.0))
        pose = self._drowsy(max(k, 0.0))
        if k < 0:
            S.spine(pose, k * 0.9)
            S.look(pose, k * 0.9)
        S.look(pose, 0, at(t, (0.25, 0), (0.48, 0.60), (0.62, 0.60), (0.92, -0.55), (1.06, -0.55), (1.42, 0)))
        jolt = at(t, (0.0, 0), (0.18, 1), (0.5, 0.5), (1.0, 0))
        for side in SIDES:
            pose.turn(f"{side}Shoulder", roll=(1 if side == "Left" else -1) * 0.16 * jolt)
        if t > 0.2:
            for side in SIDES:
                S.type_arm(pose, side, lift=0.045 * jolt, curl=0.42 - 0.25 * jolt)
        lids = at(t, (0.0, 1), (0.10, 0.0), (0.60, 0), (0.66, 0.9), (0.76, 0))
        return Frame(pose, SEAT, SEAT, (0.12 * ease(t, 0.9, 1.5), at(t, (0, 0), (0.12, 1), (0.9, 0.9), (1.45, 0)), at(t, (0, 0.05), (0.14, 0.8), (0.5, 0.45), (1.0, 0))), lids)

    # ---- a little life at the desk -------------------------------------------
    def stretch(self, t):
        up = at(t, (0.05, 0), (0.95, 1), (2.15, 1), (2.95, 0))
        arch = at(t, (0.2, 0), (1.1, 1), (2.1, 1), (2.8, 0))
        sway = 0.10 * math.sin(2 * math.pi * (t - 1.0) / 2.4) * arch
        pose = self.seated(arms=False, lean=0.12 - 0.26 * arch, lean_roll=sway, head_pitch=0.10 - 0.34 * arch, head_roll=sway)
        keyed = pose.copy()
        S.type_arm(keyed, "Left")
        S.type_arm(keyed, "Right")
        # These arms are shorter than the head is tall, so the stretch goes up and out.
        w = pose.world()
        for side in SIDES:
            s = 1 if side == "Left" else -1
            goal = w[f"{side}UpperArm"][0] + Vector((s * 0.66, 0.74, -0.10 * arch)).normalized() * (0.330 + 0.044 * arch)
            pose.arm(side, goal, (s * 1.0, -0.4, 0.1), (s * 0.35, 1.0, 0.0), (s * 0.3, 0.1, -1.0), curl=0.75, thumb=0.5)
        # Pass the hands out to the sides on the way up, clear of the face and screens.
        wide = keyed.copy()
        for side in SIDES:
            s = 1 if side == "Left" else -1
            wide.arm(side, (s * 0.37, 0.76, 0.17), (s * 0.4, -1.0, -0.2), (s * 0.7, 0.5, 0.4), (0, 0.6, -0.8), curl=0.45, thumb=0.2)
        pose = _mix_arms(_mix_arms(keyed, wide, min(1, up * 2)), pose, max(0, up * 2 - 1)) if up < 1 else pose
        return Frame(pose, SEAT, SEAT, (0.12 + 0.2 * arch, 0.25 * arch, 0.30 * math.sin(math.pi * ease(t, 0.7, 2.1))), 0.85 * arch)

    def clips(self):
        return [
            Clip("SeatedTyping", 8.0, self.typing, True, "", "typing, breathing, glances at both screens"),
            Clip("SeatedIdle", 4.0, self.idle, True, "SeatedTyping", "hands resting on the keys"),
            Clip("SeatedMouseUse", 4.4, self.mouse, False, "SeatedTyping", "reaches for the mouse, three clicks"),
            Clip("SeatedStretch", 3.0, self.stretch, False, "SeatedTyping", "arms overhead"),
            Clip("SeatedLookAtVisitor", 0.70, self.look, False, "SeatedTyping", "over the right shoulder"),
            Clip("ChairPushBack", 0.95, self.push, False, "SeatedLookAtVisitor", "rolls back and turns to the exit"),
            Clip("StandUp", 1.20, self.stand, False, "ChairPushBack", "nose over toes, then up"),
            Clip("WalkForward", self.WALK, self.walk, False, "StandUp", "three steps, ends on Idle"),
            Clip("WalkBack", 1.65, self.walk_back, False, "", "from Idle, backs up to the chair"),
            Clip("SitDown", 2.35, self.sit, False, "WalkBack", "sits, rolls in, hands to keys"),
            Clip("SeatedDoze", 2.7, self.doze, False, "SeatedTyping", "nods off"),
            Clip("SeatedSleep", 5.0, self.sleep, True, "SeatedDoze", "asleep over folded arms"),
            Clip("StartledWake", 1.5, self.wake, False, "SeatedSleep", "jolts awake, back to typing"),
        ]


def _mix_arms(a, b, k):
    out = a.copy()
    for side in SIDES:
        for part in ("Shoulder", "UpperArm", "LowerArm", "Hand"):
            out.q[f"{side}{part}"] = a.q[f"{side}{part}"].slerp(b.q[f"{side}{part}"], k)
        for finger in (*FINGERS, "Thumb"):
            for joint in ("Proximal", "Intermediate", "Distal"):
                n = f"{side}{finger}{joint}"
                out.q[n] = a.q[n].slerp(b.q[n], k)
    return out


def solve(rig):
    """Samples every clip at the project frame rate."""
    clips = Studio(rig).clips()
    for clip in clips:
        n = round(clip.seconds * C.FPS)
        clip.seconds = n / C.FPS
        clip.frames = [clip.sample(i / C.FPS) for i in range(n + 1)]
    return clips
