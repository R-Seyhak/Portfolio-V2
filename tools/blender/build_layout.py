"""Writes src/components/studio/studio.layout.json again from the saved scene. No model,
texture or clip is touched.

Run from the project root:
  blender --background --python tools/blender/build_layout.py
Options go after `--`:
  --out FILE  writes somewhere else, to compare first
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

import bpy

from studio import config as C
from studio import export

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

bpy.ops.wm.open_mainfile(filepath=str(C.OUT_SOURCE / "rith-studio.blend"))
target = Path(ARGS[ARGS.index("--out") + 1]).resolve() if "--out" in ARGS else C.LAYOUT
export.layout(target)
print(f"[studio] wrote {target}")
