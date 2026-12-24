"""The avatar's original skeleton: import, forward kinematics and IK.

Everything is solved in the avatar's own axes (+X its left, +Y up, +Z forward)
as local glTF rotations, then written to the untouched bones as pose offsets.
"""
import json
import math
import struct

import bpy
from mathutils import Matrix, Quaternion, Vector

from . import config as C

FINGERS = ("Index", "Middle", "Ring", "Little")
JOINTS = ("Proximal", "Intermediate", "Distal")
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))


def read_glb_json(path):
    data = path.read_bytes()
    size = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + size])


def import_avatar(coll="Avatar"):
    """Brings in a working copy of the avatar. The GLB on disk is only read."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(C.AVATAR_GLB), bone_heuristic="BLENDER", import_scene_as_collection=False)
    new = [o for o in bpy.data.objects if o not in before]
    target = bpy.data.collections.get(coll) or bpy.data.collections.new(coll)
    if coll not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(target)
    arm = next(o for o in new if o.type == "ARMATURE")
    for obj in new:
        if obj.name.startswith("Icosphere"):  # the importer's bone-shape helper
            continue
        for old in list(obj.users_collection):
            old.objects.unlink(obj)
        target.objects.link(obj)
    # The importer leaves a clip playing, which would override any pose set by hand.
    for obj in new:
        for data in (obj, obj.data.shape_keys if obj.type == "MESH" else None):
            if data and data.animation_data:
                for track in list(data.animation_data.nla_tracks):
                    data.animation_data.nla_tracks.remove(track)
                data.animation_data.action = None
    for bone in arm.pose.bones:
        bone.rotation_mode = "QUATERNION"
    return arm


class Rig:
    def __init__(self, arm):
        self.arm = arm
        doc = read_glb_json(C.AVATAR_GLB)
        nodes = doc["nodes"]
        joints = set(doc["skins"][0]["joints"])
        parent = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}
        self.rest_t, self.rest_q, self.parent = {}, {}, {}
        for i in joints:
            n = nodes[i]
            x, y, z, w = n.get("rotation", (0, 0, 0, 1))
            self.rest_t[n["name"]] = Vector(n.get("translation", (0, 0, 0)))
            self.rest_q[n["name"]] = Quaternion((w, x, y, z)).normalized()
            p = parent.get(i)
            self.parent[n["name"]] = nodes[p]["name"] if p in joints else None
        self.order = []
        while len(self.order) < len(joints):
            for name, p in self.parent.items():
                if name not in self.order and (p is None or p in self.order):
                    self.order.append(name)
        self.rest = Pose(self, dict(self.rest_q), self.rest_t["Hips"].copy())
        self.rest_world = self.rest.world()
        self.idle = self.sample("Idle", 0.0)

    def sample(self, action_name, seconds):
        """Reads an imported clip at one moment, as local glTF rotations."""
        action = bpy.data.actions[action_name]
        frame = seconds * bpy.context.scene.render.fps / bpy.context.scene.render.fps_base
        basis = {}
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for curve in bag.fcurves:
                        if curve.data_path.startswith("pose.bones"):
                            bone, prop = curve.data_path.split('"')[1], curve.data_path.rsplit(".", 1)[1]
                            basis.setdefault((bone, prop), {})[curve.array_index] = curve.evaluate(frame)
        q = dict(self.rest_q)
        hips = self.rest_t["Hips"].copy()
        for (bone, prop), v in basis.items():
            if prop == "rotation_quaternion":
                q[bone] = (self.rest_q[bone] @ Quaternion([v.get(i, 1.0 if i == 0 else 0.0) for i in range(4)])).normalized()
            elif prop == "location" and bone == "Hips":
                hips = self.rest_t[bone] + self.rest_q[bone] @ Vector([v.get(i, 0.0) for i in range(3)])
        return Pose(self, q, hips)

    def apply(self, pose):
        """Writes a pose to the Blender armature."""
        for name in self.order:
            bone = self.arm.pose.bones[name]
            bone.rotation_quaternion = self.basis(name, pose)
        self.arm.pose.bones["Hips"].location = self.hips_basis(pose)

    def basis(self, name, pose):
        return (self.rest_q[name].inverted() @ pose.q[name]).normalized()

    def hips_basis(self, pose):
        return self.rest_q["Hips"].inverted() @ (pose.hips - self.rest_t["Hips"])


class Pose:
    def __init__(self, rig, q, hips):
        self.rig, self.q, self.hips = rig, q, hips

    def copy(self):
        return Pose(self.rig, {k: v.copy() for k, v in self.q.items()}, self.hips.copy())

    def world(self):
        """Joint positions and rotations in the avatar's space."""
        out = {}
        for name in self.rig.order:
            p = self.rig.parent[name]
            t = self.hips if name == "Hips" else self.rig.rest_t[name]
            if p is None:
                out[name] = (t.copy(), self.q[name].copy())
            else:
                pt, pq = out[p]
                out[name] = (pt + pq @ t, pq @ self.q[name])
        return out

    def _parent_q(self, name, w):
        p = self.rig.parent[name]
        return w[p][1] if p else Quaternion()

    def set_world_q(self, name, rotation):
        self.q[name] = (self._parent_q(name, self.world()).inverted() @ rotation).normalized()

    def turn(self, name, pitch=0.0, yaw=0.0, roll=0.0, frame=None):
        """Adds a rotation (radians) about the avatar's axes, or about `frame`'s."""
        delta = Quaternion(Y, yaw) @ Quaternion(X, pitch) @ Quaternion(Z, roll)
        if frame:
            delta = frame @ delta @ frame.inverted()
        parent = self._parent_q(name, self.world())
        self.q[name] = (parent.inverted() @ delta @ parent @ self.q[name]).normalized()

    def aim(self, name, old, new):
        self.set_world_q(name, old.rotation_difference(new) @ self.world()[name][1])

    def two_bone(self, upper, lower, end, goal, pole):
        """Places `end` at `goal`, bending the middle joint towards `pole`."""
        w = self.world()
        a, b, c = w[upper][0], w[lower][0], w[end][0]
        l1, l2 = (b - a).length, (c - b).length
        reach = goal - a
        dist = max(abs(l1 - l2) + 1e-3, min(reach.length, l1 + l2 - 1e-3))
        reach.normalize()
        side = pole - reach * pole.dot(reach)
        side.normalize()
        along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
        out = math.sqrt(max(l1 * l1 - along * along, 0))
        elbow = a + reach * along + side * out
        self.aim(upper, (b - a).normalized(), (elbow - a).normalized())
        w = self.world()
        b, c = w[lower][0], w[end][0]
        self.aim(lower, (c - b).normalized(), (a + reach * dist - b).normalized())

    def arm(self, side, wrist, elbow, fingers, back, curl=0.3, weight=1.0, curls=None, thumb=0.0):
        """Same convention as ARM_GOALS on the site: +Y runs along the fingers and
        +Z out of the back of the hand."""
        names = [f"{side}{n}" for n in ("UpperArm", "LowerArm", "Hand")]
        start = {n: self.q[n].copy() for n in names}
        self.two_bone(*names, Vector(wrist), Vector(elbow))
        ay = Vector(fingers).normalized()
        ax = ay.cross(Vector(back)).normalized()
        az = ax.cross(ay).normalized()
        self.set_world_q(names[2], Matrix((ax, ay, az)).transposed().to_quaternion())
        if weight < 1:
            for n in names:
                self.q[n] = start[n].slerp(self.q[n], weight)
        self.curl(side, curl, weight, curls, thumb)

    def curl(self, side, amount, weight=1.0, per_finger=None, thumb=0.0):
        """Bends the fingers towards the palm, starting from the rest pose."""
        for i, finger in enumerate(FINGERS):
            bend = amount + (per_finger[i] if per_finger else 0.0)
            for joint, share in zip(JOINTS, (1.0, 0.9, 0.6)):
                name = f"{side}{finger}{joint}"
                goal = self.rig.rest_q[name] @ Quaternion(X, -bend * share)
                self.q[name] = self.q[name].slerp(goal, weight)
        for joint in JOINTS:
            name = f"{side}Thumb{joint}"
            goal = self.rig.rest_q[name] @ Quaternion(X, -thumb * 0.5)
            self.q[name] = self.q[name].slerp(goal, weight)

    def leg(self, side, ankle, yaw=0.0, pitch=0.0, knee=None, weight=1.0):
        """Plants a foot. `yaw` turns it, `pitch` lifts the heel (positive) in radians."""
        names = [f"{side}{n}" for n in ("UpperLeg", "LowerLeg", "Foot")]
        start = {n: self.q[n].copy() for n in names + [f"{side}Toes"]}
        forward = Quaternion(Y, yaw) @ Z
        self.two_bone(*names, Vector(ankle), Vector(knee) if knee else forward + Vector((0, 0.15, 0)))
        flat = Quaternion(Y, yaw) @ self.rig.rest_world[names[2]][1]
        across = Quaternion(Y, yaw) @ X
        self.set_world_q(names[2], Quaternion(across, pitch) @ flat)
        toes = f"{side}Toes"
        toes_flat = Quaternion(Y, yaw) @ self.rig.rest_world[toes][1]
        bend = max(0.0, pitch) * 0.15 if pitch > 0 else pitch
        self.set_world_q(toes, Quaternion(across, bend) @ toes_flat)
        if weight < 1:
            for n in start:
                self.q[n] = start[n].slerp(self.q[n], weight)

    def blend(self, other, k):
        q = {n: self.q[n].slerp(other.q[n], k) for n in self.q}
        return Pose(self.rig, q, self.hips.lerp(other.hips, k))
