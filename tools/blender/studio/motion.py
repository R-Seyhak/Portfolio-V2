"""Stills and short films of the avatar in the finished studio."""
import bpy
from mathutils import Vector

from . import actions, animations, camera, seated
from . import config as C
from . import previews as P
from .mesh import B

FILMS = {
    "greeting": ("SeatedLookAtVisitor", "ChairPushBack", "StandUp", "WalkForward", "GreetingWave"),
    "return": ("WalkBack", "SitDown", "SeatedTyping"),
    "sleep": ("SeatedDoze", "SeatedSleep", "StartledWake"),
    "work": ("SeatedTyping", "SeatedMouseUse", "SeatedStretch"),
}


def _place(rig, controls, name, frame):
    """Shows one frame of a clip. The avatar's own clips play where it stands to greet."""
    scene = bpy.context.scene
    if name in ("GreetingWave", "Idle"):
        for obj in controls.values():
            obj.animation_data.action = None
        controls["StudioRoot"].location = B(C.GREET)
        controls["StudioRoot"].rotation_quaternion = actions._turn(animations.GREET[1])
        controls["ChairRoot"].location = B(C.CHAIR_REST)
        controls["ChairTurn"].rotation_quaternion = actions._turn(animations.REST[1])
        pose = rig.sample(name, frame / C.FPS)
        seated.look(pose, -C.GREET_LIFT)
        rig.apply(pose)
        rig.arm.animation_data.action = None
    elif rig.arm.animation_data.action is None or rig.arm.animation_data.action.name != name:
        actions.show(rig, controls, name)
    scene.frame_set(frame)


def _face(smile, lids=0.0):
    for obj in bpy.data.collections["Avatar"].objects:
        keys = obj.type == "MESH" and obj.data.shape_keys
        if keys:
            for name, value in (("smile", smile), ("blinkBoth", lids)):
                if name in keys.key_blocks:
                    keys.key_blocks[name].value = value


def _expression(controls):
    deps = bpy.context.evaluated_depsgraph_get()
    face, lids = (controls[n].evaluated_get(deps).location for n in ("FaceCtrl", "LidCtrl"))
    _face(face.x, lids.x)


def compare_cameras(rig, controls, width):
    """The same workspace and poses through each camera in config.py."""
    scene, keep = bpy.context.scene, dict(C.CAMERA)
    hero = scene.camera
    for name, settings in C.CAMERA_VARIANTS.items():
        C.CAMERA.update(settings)
        made = camera.build()
        _place(rig, controls, "SeatedTyping", 0)
        _expression(controls)
        P.still(f"{name}-seated", width, 24, folder=C.COMPARISON)
        _place(rig, controls, "Idle", 0)
        _face(0.3)
        P.still(f"{name}-standing", width, 24, folder=C.COMPARISON)
        bpy.data.objects.remove(made)
    C.CAMERA.clear()
    C.CAMERA.update(keep)
    scene.camera = hero


def greeting_still(rig, controls, name, width):
    _place(rig, controls, "GreetingWave", 36)
    _face(0.62)
    P.still(name, width, 32)
    _place(rig, controls, "SeatedTyping", 0)
    _expression(controls)


def fallback(rig, controls):
    """The picture shown when WebGL is missing. It covers more than the reference frame,
    so wide screens can crop it with the same rule as the live camera."""
    scene, cam = bpy.context.scene, bpy.context.scene.camera
    _place(rig, controls, "SeatedTyping", 0)
    _expression(controls)
    P.setup(1920, 48, transparent=True)
    spread = C.FALLBACK_SPREAD
    scene.render.resolution_x = round(1920 * spread[0])
    scene.render.resolution_y = round(1200 * spread[1])
    lens, height, width = cam.data.lens, cam.data.sensor_height, cam.data.sensor_width
    cam.data.sensor_height, cam.data.sensor_width = height * spread[1], width * spread[0]
    image = scene.render.image_settings
    image.file_format, image.color_mode, image.quality = "WEBP", "RGBA", 84
    scene.render.filepath = str(C.OUT_WEB / "rith-studio-fallback.webp")
    bpy.ops.render.render(write_still=True)
    cam.data.lens, cam.data.sensor_height, cam.data.sensor_width = lens, height, width
    image.file_format, image.color_mode = "PNG", "RGBA"


def previews(rig, controls, width=960):
    """One film for each part of the story, at the Hero camera."""
    scene = bpy.context.scene
    P.setup(width, 8)
    image = scene.render.image_settings
    image.media_type = "VIDEO"
    image.file_format = "FFMPEG"
    scene.render.ffmpeg.format, scene.render.ffmpeg.codec = "MPEG4", "H264"
    scene.render.ffmpeg.constant_rate_factor = "MEDIUM"
    for film, names in FILMS.items():
        # One long timeline: each frame looks up its own clip.
        plan = []
        for name in names:
            count = 96 if name == "GreetingWave" else int(bpy.data.actions[name].frame_range[1])
            if film == "return" and name == "SeatedTyping":
                count = 45
            if film == "work" and name == "SeatedTyping":
                count = 150
            plan += [(name, i) for i in range(count)]
        _film(rig, controls, plan, C.PREVIEWS / f"motion-{film}.mp4")
    image.media_type = "IMAGE"
    image.file_format = "PNG"


def _film(rig, controls, plan, path):
    """Copies the planned poses onto one throwaway action, then renders it in one go."""
    scene = bpy.context.scene
    owners = [rig.arm, *controls.values()]
    poses = []
    for name, frame in plan:
        _place(rig, controls, name, frame)
        deps = bpy.context.evaluated_depsgraph_get()
        body = {b: rig.arm.evaluated_get(deps).pose.bones[b].matrix_basis.copy() for b in rig.order}
        nodes = [(o.evaluated_get(deps).location.copy(), o.evaluated_get(deps).rotation_quaternion.copy()) for o in controls.values()]
        if name == "GreetingWave":
            nodes[list(controls).index("FaceCtrl")] = (Vector((0.62, 0, 0)), nodes[0][1])
        poses.append((body, nodes))
    for obj in owners:
        obj.animation_data.action = None

    def show(scene, *_):
        body, nodes = poses[min(scene.frame_current, len(poses) - 1)]
        for bone, basis in body.items():
            rig.arm.pose.bones[bone].matrix_basis = basis
        for obj, (place, turn) in zip(controls.values(), nodes):
            obj.location, obj.rotation_quaternion = place, turn
        _face(controls["FaceCtrl"].location.x, controls["LidCtrl"].location.x)

    bpy.app.handlers.frame_change_pre.append(show)
    scene.frame_start, scene.frame_end = 0, len(plan) - 1
    scene.render.filepath = str(path)
    bpy.ops.render.render(animation=True)
    bpy.app.handlers.frame_change_pre.remove(show)
