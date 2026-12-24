"""Keys the solved clips as Blender Actions and exports them for the site.

Each clip is one Action with a slot for the avatar's armature and one for each small
control node, so a clip and its travel always stay together. The avatar's own clips
and skeleton are left alone.
"""
import bpy
import numpy as np
from mathutils import Quaternion, Vector

from . import glb
from .mesh import B
from .rig import Y

CONTROLS = ("StudioRoot", "ChairRoot", "ChairTurn", "FaceCtrl", "LidCtrl", "MouseCtrl")
COLL = "Controls"


def _controls():
    coll = bpy.data.collections.get(COLL) or bpy.data.collections.new(COLL)
    if COLL not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(coll)
    out = {}
    for name in CONTROLS:
        obj = bpy.data.objects.new(name, None)
        obj.empty_display_size = 0.08
        obj.rotation_mode = "QUATERNION"
        coll.objects.link(obj)
        out[name] = obj
    return out


def _turn(yaw):
    """A turn about studio up, written about Blender's up."""
    q = Quaternion(Y, yaw)
    return Quaternion((q.w, q.x, -q.z, q.y))


def _curves(bag, path, values, frames):
    values = np.asarray(values, np.float64)
    for index in range(values.shape[1]):
        curve = bag.fcurves.new(path, index=index)
        curve.keyframe_points.add(len(frames))
        co = np.empty(len(frames) * 2)
        co[0::2], co[1::2] = frames, values[:, index]
        curve.keyframe_points.foreach_set("co", co)
        for key in curve.keyframe_points:
            key.interpolation = "LINEAR"
        curve.update()


def _steady(quats):
    """Keeps neighbouring quaternions on the same side, so nothing spins the long way."""
    out = []
    for q in quats:
        if out and sum(a * b for a, b in zip(q, out[-1])) < 0:
            q = -q
        out.append(q)
    return out


def key(rig, clips):
    """Writes every clip as `<name>` and parks it on its own NLA track."""
    controls = _controls()
    owners = {"Avatar": rig.arm, **controls}
    for clip in clips:
        old = bpy.data.actions.get(clip.name)
        if old:
            bpy.data.actions.remove(old)
        action = bpy.data.actions.new(clip.name)
        action.use_fake_user = True
        strip = action.layers.new("Base").strips.new(type="KEYFRAME")
        frames = list(range(len(clip.frames)))
        bags = {}
        for name in owners:
            slot = action.slots.new(id_type="OBJECT", name=name)
            bags[name] = (slot, strip.channelbag(slot, ensure=True))
        body = bags["Avatar"][1]
        for bone in rig.order:
            quats = _steady([rig.basis(bone, f.pose) for f in clip.frames])
            _curves(body, f'pose.bones["{bone}"].rotation_quaternion', quats, frames)
        _curves(body, 'pose.bones["Hips"].location', [rig.hips_basis(f.pose) for f in clip.frames], frames)
        moves = {
            "StudioRoot": ([f.root[0] for f in clip.frames], [f.root[1] for f in clip.frames]),
            "ChairRoot": ([f.chair[0] for f in clip.frames], None),
            "ChairTurn": (None, [f.chair[1] for f in clip.frames]),
            "FaceCtrl": ([Vector(f.face) for f in clip.frames], None),
            "LidCtrl": ([Vector((f.lids, 0, 0)) for f in clip.frames], None),
            "MouseCtrl": ([Vector((f.mouse[0], 0, f.mouse[1])) for f in clip.frames], None),
        }
        for name, (places, turns) in moves.items():
            if places:
                _curves(bags[name][1], "location", [B(p) for p in places], frames)
            if turns:
                _curves(bags[name][1], "rotation_quaternion", _steady([_turn(v) for v in turns]), frames)
        for name, obj in owners.items():
            data = obj.animation_data or obj.animation_data_create()
            track = data.nla_tracks.new()
            track.name = clip.name
            part = track.strips.new(clip.name, 0, action)
            part.action_slot = bags[name][0]
            # Blender sizes a strip before it knows the slot, so set its length by hand.
            part.action_frame_start, part.action_frame_end = 0, frames[-1]
            part.frame_start, part.frame_end = 0, frames[-1]
            track.mute = True
    return controls


def show(rig, controls, name):
    """Plays one clip in the viewport, with the body, chair and mouse following it."""
    action = bpy.data.actions[name]
    for owner, obj in {"Avatar": rig.arm, **controls}.items():
        obj.animation_data.action = action
        obj.animation_data.action_slot = next(s for s in action.slots if s.name_display == owner)
    scene = bpy.context.scene
    scene.frame_start, scene.frame_end = 0, int(action.frame_range[1])


def follow(rig, controls):
    """Lets the control nodes drive the visible objects inside Blender."""
    def copy(obj, target, kind, offset=False):
        con = obj.constraints.new(kind)
        con.target = target
        if offset:
            con.use_offset = True
        return con

    copy(rig.arm, controls["StudioRoot"], "COPY_LOCATION")
    turn = copy(rig.arm, controls["StudioRoot"], "COPY_ROTATION")
    turn.mix_mode = "BEFORE"
    copy(bpy.data.objects["Chair"], controls["ChairRoot"], "COPY_LOCATION")
    copy(bpy.data.objects["ChairSwivel"], controls["ChairTurn"], "COPY_ROTATION")
    copy(bpy.data.objects["Mouse"], controls["MouseCtrl"], "COPY_LOCATION", True)


def export(rig, controls, path):
    """Bones and control nodes only: no mesh, no material, no second avatar."""
    owners = [rig.arm, *controls.values()]
    muted = []
    for obj in owners:
        for con in obj.constraints:
            con.mute = True
        obj.animation_data.action = None
        for track in obj.animation_data.nla_tracks:
            muted.append((track, track.mute))
            track.mute = False
    bpy.ops.object.select_all(action="DESELECT")
    for obj in owners:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = rig.arm
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format="GLB", use_selection=True, export_yup=True,
        export_animations=True, export_animation_mode="NLA_TRACKS", export_merge_animation="NLA_TRACK",
        export_force_sampling=True, export_frame_step=1, export_anim_slide_to_zero=True,
        export_optimize_animation_size=True, export_optimize_animation_keep_anim_armature=True, export_optimize_animation_keep_anim_object=True,
        export_reset_pose_bones=True, export_rest_position_armature=True, export_def_bones=False,
        export_skins=True, export_morph=False, export_materials="NONE", export_cameras=False, export_lights=False,
    )
    for track, state in muted:
        track.mute = state
    for obj in owners:
        for con in obj.constraints:
            con.mute = False
    glb.slim(path, rig.order, CONTROLS)
