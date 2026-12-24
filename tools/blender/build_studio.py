"""Builds Rith's studio from nothing: models, bakes, motion, exports and checks.

Run from the project root:
  blender --background --python tools/blender/build_studio.py
Options go after `--`:
  --quick          fewer bake samples and smaller previews
  --skip-previews  exports and checks only
  --motion         also renders the motion previews (about three minutes)
  --compare-cameras  only renders the cameras in CAMERA_VARIANTS, seated and standing
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy

from studio import actions, animations, bake, camera, electronics, export, furniture, greybox, lighting, motion, previews, props, rig, textures, validate
from studio import config as C
from studio import materials as M
from studio.mesh import B

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK, PREVIEWS, MOTION = "--quick" in ARGS, "--skip-previews" not in ARGS and "--compare-cameras" not in ARGS, "--motion" in ARGS
COMPARE = "--compare-cameras" in ARGS
WIDTH = 1024 if QUICK else 1600
STARTED = time.time()


def say(text):
    print(f"[studio {time.time() - STARTED:5.1f}s] {text}", flush=True)


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = C.FPS
    M.reset()


def main():
    for folder in (C.OUT_WEB, C.PREVIEWS, C.TEXTURES):
        folder.mkdir(parents=True, exist_ok=True)

    if PREVIEWS:
        clear()
        camera.build()
        lighting.build()
        greybox.build()
        previews.still("01-greybox", WIDTH)
        say("greybox rendered")

    clear()
    avatar = rig.Rig(rig.import_avatar())
    camera.build()
    lighting.build()
    camera.write_settings(C.OUT_SOURCE / "camera.json")
    furniture.build()
    if PREVIEWS:
        previews.still("02-furniture", WIDTH)
    electronics.build(textures.project_screens(), textures.code_screen())
    if PREVIEWS:
        previews.still("03-electronics", WIDTH)
    props.build()
    say("workspace modelled")

    clips = animations.solve(avatar)
    controls = actions.key(avatar, clips)
    if COMPARE:
        actions.follow(avatar, controls)
        motion.compare_cameras(avatar, controls, WIDTH)
        say(f"cameras compared in {C.COMPARISON}")
        return
    actions.export(avatar, controls, C.OUT_WEB / "rith-studio-animations.glb")
    say(f"{len(clips)} clips keyed and exported")

    # The saved scene keeps its bevels live and plays SeatedTyping.
    actions.follow(avatar, controls)
    actions.show(avatar, controls, "SeatedTyping")
    bpy.context.scene.frame_set(0)
    if PREVIEWS:
        previews.still("04-seated", WIDTH)
    bpy.ops.wm.save_as_mainfile(filepath=str(C.OUT_SOURCE / "rith-studio.blend"), compress=True)
    say("editable scene saved")

    bake.freeze_modifiers()
    atlas = bake.shade(12 if QUICK else 48)
    bake.shadows(24 if QUICK else 96)
    say("shading baked")
    if PREVIEWS:
        previews.still("05-shaded", WIDTH, 32)
        motion.greeting_still(avatar, controls, "06-greeting", WIDTH)
        motion.fallback(avatar, controls)
        say("stills rendered")
    if MOTION:
        motion.previews(avatar, controls)
        say("motion previews rendered")

    report = validate.Report()
    say("checking")
    validate.avatar_untouched(report)
    validate.shading_atlas(report, atlas)
    validate.handovers(report, avatar, clips)
    validate.feet(report, clips)
    validate.animation_file(report, avatar, clips, C.OUT_WEB / "rith-studio-animations.glb")
    validate.clipping(report, avatar, clips, 10 if QUICK else 5)

    export.layout(C.LAYOUT)
    environment = export.environment(C.OUT_WEB / "rith-studio.glb")
    validate.environment_file(report, C.OUT_WEB / "rith-studio.glb")
    result = {
        "environment": environment,
        "animations": {
            "bytes": (C.OUT_WEB / "rith-studio-animations.glb").stat().st_size,
            "clips": [{"name": c.name, "seconds": round(c.seconds, 3), "loop": c.loop, "note": c.note} for c in clips],
        },
        "checks": report.lines,
    }
    (C.OUT_SOURCE / "build-report.json").write_text(json.dumps(result, indent=2) + "\n")
    say(f"environment {environment['bytes'] / 1024:.0f} KB, {environment['triangles']} triangles, {environment['draw_calls']} draw calls")
    if report.failed:
        raise SystemExit(f"Failed checks: {', '.join(report.failed)}")
    say("done")


if __name__ == "__main__":
    main()
