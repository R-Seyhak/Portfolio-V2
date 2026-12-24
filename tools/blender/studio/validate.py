"""Checks the exported files against the brief, and the poses against the furniture.
Every check returns a line for the report; a failed one stops the build."""
import hashlib
import math

import bpy
import numpy as np
from mathutils import Quaternion, Vector
from mathutils.bvhtree import BVHTree

from . import animations as A
from . import config as C
from . import glb
from .mesh import B

AVATAR_SHA = "072282bb38cc87cdde3e2f69d05b29bea2ded5f4ba0ea25dcc8c41c2b32a767c"
NAMED = ("Chair", "ChairSwivel", "Desk", "MonitorLeft", "ScreenLeft", "MonitorRight", "ScreenRight", "Keyboard", "Mouse", "Phone",
         "PhoneScreen", "Controller", "Lamp", "LampLower", "LampUpper", "LampHead", "LampBulb", "Anchor_LampLight", "Anchor_LampTarget",
         "Pinboard", "Books", "Shelf", "Plant", "Mug", "Rug", "ShadowFloor", "ShadowWall", "ShadowChair")


class Report:
    def __init__(self):
        self.lines, self.failed = [], []

    def check(self, name, ok, detail):
        self.lines.append({"check": name, "passed": bool(ok), "result": detail})
        if not ok:
            self.failed.append(name)
        print(f"  {'ok  ' if ok else 'FAIL'} {name}: {detail}", flush=True)


def _turn_gap(a, b):
    angle = a.rotation_difference(b).angle
    return math.degrees(min(angle, 2 * math.pi - angle))


def handovers(report, rig, clips):
    """Largest joint and hip jump wherever one clip follows another."""
    by = {c.name: c for c in clips}
    stand = A.Frame(rig.idle, A.GREET, A.REST)
    pairs = [(c.name + " loop", c.frames[-1], c.frames[0]) for c in clips if c.loop]
    for c in clips:
        if c.follows:
            before = by[c.follows]
            pairs.append((f"{c.follows} to {c.name}", before.frames[0] if before.loop else before.frames[-1], c.frames[0]))
    typing = by["SeatedTyping"].frames[0]
    pairs += [(f"{n} to SeatedTyping", by[n].frames[-1], typing) for n in ("SeatedMouseUse", "SeatedStretch", "SitDown", "StartledWake")]
    pairs += [("WalkForward to Idle", by["WalkForward"].frames[-1], stand), ("Idle to WalkBack", stand, by["WalkBack"].frames[0])]
    worst = (0, 0, "")
    for name, a, b in pairs:
        turn = max(_turn_gap(a.pose.q[n], b.pose.q[n]) for n in rig.order)
        move = (A.to_world(a.root, a.pose.hips) - A.to_world(b.root, b.pose.hips)).length * 1000
        move = max(move, (a.chair[0] - b.chair[0]).length * 1000)
        turn = max(turn, abs(math.degrees(a.chair[1] - b.chair[1])))
        worst = max(worst, (turn, move, name))
        if turn > 5 or move > 3:
            report.check(f"handover {name}", False, f"{turn:.1f} deg, {move:.1f} mm")
    report.check("handovers", worst[0] <= 5, f"{len(pairs)} joins, worst {worst[0]:.2f} deg and {worst[1]:.1f} mm ({worst[2]})")


def feet(report, clips):
    """A foot that is on the floor must not slide."""
    worst = (0, "")
    for clip in clips:
        if clip.name not in ("StandUp", "WalkForward", "WalkBack"):
            continue
        last = None
        for i, f in enumerate(clip.frames):
            w = f.pose.world()
            now = {s: A.to_world(f.root, w[f"{s}Toes"][0]) for s in A.SIDES}
            if last:
                for s in A.SIDES:
                    if now[s].y < 0.034 and last[s].y < 0.034:
                        slip = (Vector((now[s].x, 0, now[s].z)) - Vector((last[s].x, 0, last[s].z))).length * 1000
                        worst = max(worst, (slip, f"{clip.name} {i / C.FPS:.2f}s {s}"))
            last = now
    report.check("foot sliding", worst[0] < 9, f"at most {worst[0]:.1f} mm in a frame ({worst[1]})")


def animation_file(report, rig, clips, path):
    doc, blob = glb.read(path)
    source, _ = glb.read(C.AVATAR_GLB)
    old = {n["name"]: n for n in source["nodes"] if "name" in n}
    new = {n["name"]: n for n in doc["nodes"]}
    drift = 0.0
    for bone in rig.order:
        for key, blank in (("translation", (0, 0, 0)), ("rotation", (0, 0, 0, 1)), ("scale", (1, 1, 1))):
            a, b = np.array(old[bone].get(key, blank)), np.array(new[bone].get(key, blank))
            drift = max(drift, min(np.abs(a - b).max(), np.abs(a + b).max() if key == "rotation" else 9))
    report.check("rest transforms", drift < 1e-4, f"{len(rig.order)} bones, largest difference {drift:.1e}")
    tree = {n["name"]: {doc["nodes"][c]["name"] for c in n.get("children", [])} & set(rig.order) for n in doc["nodes"]}
    was = {n["name"]: {source["nodes"][c].get("name") for c in n.get("children", [])} & set(rig.order) for n in source["nodes"] if "name" in n}
    report.check("hierarchy", all(tree[b] == was[b] for b in rig.order), "matches the avatar")
    report.check("no second avatar", "meshes" not in doc, "the animation file has no mesh")
    # Plays the exported keys back and compares them with the solved poses.
    by = {a["name"]: a for a in doc["animations"]}
    report.check("clips", set(by) == {c.name for c in clips}, ", ".join(sorted(by)))
    worst_turn, worst_move, where = 0.0, 0.0, ""
    for clip in clips:
        anim = by[clip.name]
        tracks = {}
        for ch in anim["channels"]:
            s = anim["samplers"][ch["sampler"]]
            tracks[doc["nodes"][ch["target"]["node"]]["name"], ch["target"]["path"]] = (
                glb.accessor(doc, blob, s["input"])[:, 0], glb.accessor(doc, blob, s["output"]))
        assert len(tracks) == len(rig.order) + 8, (clip.name, len(tracks))

        def value(name, prop, t):
            times, values = tracks[name, prop]
            i = min(max(int(np.searchsorted(times, t, "right")) - 1, 0), len(times) - 1)
            if i == len(times) - 1:
                return values[i]
            u = (t - times[i]) / (times[i + 1] - times[i])
            return glb._between(values[i], values[i + 1], u, prop == "rotation")

        for i, frame in enumerate(clip.frames):
            t = i / C.FPS
            for bone in rig.order:
                x, y, z, w = value(bone, "rotation", t)
                gap = _turn_gap(Quaternion((w, x, y, z)).normalized(), frame.pose.q[bone])
                if gap > worst_turn:
                    worst_turn, where = gap, f"{clip.name} {bone} {t:.2f}s"
            for name, goal in (("Hips", frame.pose.hips), ("StudioRoot", frame.root[0]), ("ChairRoot", frame.chair[0]),
                               ("FaceCtrl", frame.face), ("LidCtrl", (frame.lids, 0, 0)), ("MouseCtrl", (frame.mouse[0], 0, frame.mouse[1]))):
                worst_move = max(worst_move, float(np.abs(value(name, "translation", t) - np.array(goal)).max()))
            for name, yaw in (("StudioRoot", frame.root[1]), ("ChairTurn", frame.chair[1])):
                x, y, z, w = value(name, "rotation", t)
                worst_turn = max(worst_turn, _turn_gap(Quaternion((w, x, y, z)).normalized(), A.spin(yaw)))
    report.check("exported motion", worst_turn < 0.25 and worst_move < 0.0006,
                 f"every frame within {worst_turn:.3f} deg and {worst_move * 1000:.2f} mm of the solved pose ({where})")


def avatar_untouched(report):
    sha = hashlib.sha256(C.AVATAR_GLB.read_bytes()).hexdigest()
    report.check("avatar file untouched", sha == AVATAR_SHA, sha[:16])


OPEN_TOPS = ("DeskTop", "Rug", "ShelfBoard", "DeskMat", "ChairCushion")


def shading_atlas(report, image, samples=6):
    """Open tops should read light. A dark one means two parts were baked over each other."""
    w, h = image.size
    px = np.empty(w * h * 4, np.float32)
    image.pixels.foreach_get(px)
    red = px.reshape(h, w, 4)[..., 0]
    rng = np.random.default_rng(7)
    light = {}
    for name in OPEN_TOPS:
        obj = bpy.data.objects[name]
        obj.data.calc_loop_triangles()
        layer, turn = obj.data.uv_layers["AO"].uv, obj.matrix_world.to_3x3()
        total = weight = 0
        for tri in obj.data.loop_triangles:
            if (turn @ tri.normal).normalized().z < 0.9:
                continue
            corners = np.array([layer[i].vector for i in tri.loops])
            for mix in rng.dirichlet((1, 1, 1), samples):
                u, v = mix @ corners
                total += red[min(h - 1, int(v * h)), min(w - 1, int(u * w))] * tri.area
                weight += tri.area
        light[name] = total / weight
    report.check("shading atlas", min(light.values()) > 0.55, ", ".join(f"{n} {v:.2f}" for n, v in light.items()))


def environment_file(report, path):
    doc, _ = glb.read(path)
    names = {n.get("name") for n in doc["nodes"]}
    missing = [n for n in NAMED if n not in names]
    report.check("named parts", not missing, "all present" if not missing else f"missing {missing}")
    report.check("no avatar in environment", "skins" not in doc and "Hips" not in names, "no skin, no bones")
    bare = [m["name"] for m in doc["meshes"] for p in m["primitives"]
            if "baseColorTexture" in doc["materials"][p["material"]].get("pbrMetallicRoughness", {}) and "TEXCOORD_0" not in p["attributes"]]
    report.check("texture coordinates", not bare, "every textured part has them" if not bare else str(bare))
    shared = []
    for m in doc["materials"]:
        picture, shading = m.get("pbrMetallicRoughness", {}).get("baseColorTexture"), m.get("occlusionTexture")
        if picture and shading and picture.get("texCoord", 0) == shading.get("texCoord", 0):
            shared.append(m["name"])
    report.check("separate picture and shading maps", not shared, "pictures never use the shading atlas" if not shared else str(shared))
    scales = [n["name"] for n in doc["nodes"] if any(abs(abs(s) - 1) > 1e-3 for s in n.get("scale", (1, 1, 1)))]
    report.check("applied scale", not scales, "every node is at scale 1" if not scales else str(scales[:6]))


def clipping(report, rig, clips, every=5):
    """How deep the avatar's surface ever goes into the desk, monitors or chair back."""
    arm = rig.arm
    solids = {}
    for name in ("DeskTop", "MonitorLeftCase", "MonitorRightCase", "ChairShell", "ChairCushion", "Mug", "PhoneCase", "KeyboardCase"):
        obj = bpy.data.objects.get(name)
        if obj:
            solids[name] = obj
    skins = [o for o in bpy.data.collections["Avatar"].objects if o.type == "MESH"]
    chair, swivel = bpy.data.objects["Chair"], bpy.data.objects["ChairSwivel"]
    kept = [(o, o.location.copy(), o.rotation_euler.copy(), [c.mute for c in o.constraints]) for o in (arm, chair, swivel)]
    for obj in (arm, chair, swivel):
        for con in obj.constraints:
            con.mute = True
    mode = arm.rotation_mode
    if arm.animation_data:
        arm.animation_data.action = None
    worst, afoot = {}, (0, "nothing")
    # The avatar's own clips play where it stands, so they are checked there too.
    waves = [A.Frame(rig.sample("GreetingWave", i * 0.2), A.GREET, A.REST) for i in range(17)]
    own = A.Clip("GreetingWave", 3.2, None, frames=[f for f in waves for _ in range(every)])
    for clip in (*clips, own):
        for i in range(0, len(clip.frames), every):
            f = clip.frames[i]
            rig.apply(f.pose)
            arm.rotation_mode = "XYZ"
            arm.location, arm.rotation_euler = B(f.root[0]), (0, 0, f.root[1])
            chair.location = B(f.chair[0])
            swivel.rotation_mode = "XYZ"
            swivel.rotation_euler = (0, 0, f.chair[1])
            bpy.context.view_layer.update()
            deps = bpy.context.evaluated_depsgraph_get()
            points = []
            for obj in skins:
                shape = obj.evaluated_get(deps)
                mesh = shape.to_mesh()
                co = np.empty(len(mesh.vertices) * 3, np.float32)
                mesh.vertices.foreach_get("co", co)
                m = np.array(shape.matrix_world)
                points.append((co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3])[::2])
                shape.to_mesh_clear()
            points = np.concatenate(points)
            for name, obj in solids.items():
                m = np.array(obj.matrix_world)
                local = (points - m[:3, 3]) @ np.linalg.inv(m[:3, :3]).T
                box = np.array(obj.bound_box)
                near = local[np.all((local > box.min(0)) & (local < box.max(0)), axis=1)]
                if not len(near):
                    continue
                tree = BVHTree.FromObject(obj, deps)
                for p in near:
                    # Inside when a ray leaves through an odd number of faces.
                    where, hits, start = None, 0, Vector(p)
                    ray = Vector((0.137, 0.211, 0.968)).normalized()
                    for _ in range(12):
                        hit = tree.ray_cast(start, ray)
                        if hit[0] is None:
                            break
                        hits, start = hits + 1, hit[0] + ray * 1e-5
                    if hits % 2:
                        where = tree.find_nearest(Vector(p))
                        depth = where[3] * 1000
                        # The walk starts and ends against the seat, so its first and last steps don't count.
                        t = i / C.FPS
                        if clip.name == "GreetingWave" or (clip.name in ("WalkForward", "WalkBack") and 0.2 < t < clip.seconds - 0.2):
                            afoot = max(afoot, (depth, f"{name}, {clip.name} {i / C.FPS:.2f}s"))
                        if depth > worst.get(name, (0,))[0]:
                            worst[name] = (depth, f"{clip.name} {i / C.FPS:.2f}s")
    for obj, loc, rot, mutes in kept:
        obj.location, obj.rotation_euler = loc, rot
        for con, mute in zip(obj.constraints, mutes):
            con.mute = mute
    arm.rotation_mode = mode
    detail = ", ".join(f"{k} {v[0]:.0f} mm ({v[1]})" for k, v in sorted(worst.items(), key=lambda kv: -kv[1][0])) or "none"
    # Sitting presses into the cushion, which is soft. Everything else is hard.
    report.check("clipping", all(v[0] < (20 if k == "ChairCushion" else 12) for k, v in worst.items()), detail)
    report.check("clear of the furniture on foot", afoot[0] < 4, f"{afoot[0]:.0f} mm ({afoot[1]})")
