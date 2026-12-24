"""Builds the five objects of the "My toolkit" section: models, clips, shading, GLBs and stills.

Run from the project root:
  blender --background --python tools/blender/build_toolkit.py
Options go after `--`:
  --quick          fewer samples and smaller stills
  --only NAMES     only these objects, by category (frontend,backend,…). Leaves the .blend alone
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy

from studio import materials as M
from studio.mesh import B

from toolkit import config as C
from toolkit import finish, stills
from toolkit import database, keyboard, monitor, phone, rack

PARTS = {"frontend": monitor, "backend": rack, "mobile": phone, "data": database, "tools": keyboard}

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
QUICK = "--quick" in ARGS
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
STARTED = time.time()


def say(text):
    print(f"[toolkit {time.time() - STARTED:5.1f}s] {text}", flush=True)


def main():
    for folder in (C.OUT_WEB, C.STILLS, C.SCREENS, C.PREVIEWS, C.TEXTURES):
        folder.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = C.FPS
    M.reset()
    parts = {name: part for name, part in PARTS.items() if not ONLY or name in ONLY}
    for index, (name, part) in enumerate(parts.items()):
        root = part.build()
        part.animate()
        root.location = B(((index - (len(parts) - 1) / 2) * 1.05, 0, 0))  # side by side in the saved file
    stills.lights()
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 0, C.CLIP
    say(f"modelled {', '.join(parts)}")
    if not ONLY:
        # Saved with its bevels live, at the end of every action.
        bpy.context.scene.frame_set(C.CLIP)
        # The pictures are packed into the file. Their paths are kept relative, so it names no one's folders.
        source = C.OUT_SOURCE / "developer-toolkit.blend"
        for image in bpy.data.images:
            for item in (image, *image.packed_files):
                if item.filepath:
                    item.filepath = bpy.path.relpath(bpy.path.abspath(item.filepath), start=str(source.parent))
        for screen in bpy.data.screens:
            for space in (space for area in screen.areas for space in area.spaces):
                if space.type == "FILE_BROWSER" and space.params:
                    space.params.directory = b"//"
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=str(source), compress=True)
        say("editable scene saved")

    results = {}
    for name, part in parts.items():
        bpy.context.scene.frame_set(C.CLIP)
        finish.freeze(part.NAME)
        finish.shade(part, 16 if QUICK else 64)
        finish.shadow(part, 24 if QUICK else 128)
        view = C.SCENE["views"][name]
        stills.render(part, view, C.STILLS / f"{view['model']}.webp", 720 if QUICK else 1080, 16 if QUICK else 64)
        if hasattr(part, "after_still"):
            part.after_still()
        results[name] = finish.export(part, C.OUT_WEB / f"{view['model']}.glb")
        say(f"{name}: {results[name]['bytes'] / 1024:.0f} KB, {results[name]['triangles']} triangles, {results[name]['draw_calls']} draw calls")
    if not ONLY:
        (C.OUT_SOURCE / "build-report.json").write_text(json.dumps(results, indent=2) + "\n")
    say("done")


if __name__ == "__main__":
    main()
