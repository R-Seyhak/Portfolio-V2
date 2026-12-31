"""Builds the suit that the small avatar in About wears: the same avatar in another outfit.

Run from the project root:
  blender --background --python tools/blender/build_suit.py
Options go after `--`:
  --preview DIR    only render it from four sides into DIR, and write nothing else

The avatar's own file is only read. The suit comes in two parts, and the site puts them on
a copy of the avatar it has already loaded, so the body is never downloaded twice:
  public/models/rith-suit.webp   its colour texture with the clothes painted over
  public/models/rith-suit.glb    the shirt collar, tie, lapels and buttons, on the same skeleton

Axes are Blender's, in metres: +X is the avatar's left, -Y is the way it faces, +Z is up.
"""
import math
import sys
import time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from studio import config as C
from studio import rig

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PREVIEW = Path(ARGS[ARGS.index("--preview") + 1]) if "--preview" in ARGS else None
STARTED = time.time()

OUT_TEXTURE = C.ROOT / "public/models/rith-suit.webp"
OUT_PARTS = C.ROOT / "public/models/rith-suit.glb"
SOURCE = C.ROOT / "assets/suit/rith-suit.blend"
TEXTURE_SIZE = 1024
TEXTURE_QUALITY = 82

# Colours, sRGB 0-1
NAVY = (0.128, 0.168, 0.288)
TROUSERS = (0.112, 0.148, 0.256)
SEAM = (0.050, 0.066, 0.120)
SHIRT = (0.925, 0.930, 0.945)
TIE = (0.215, 0.372, 0.640)
BUTTON = (0.045, 0.055, 0.095)
SHOE = (0.270, 0.165, 0.112)
SOLE = (0.090, 0.060, 0.048)
SOCK = (0.085, 0.105, 0.175)

# The jacket's front. The opening runs from the neck to the top button.
OPEN_TOP, OPEN_FOOT, OPEN_HALF = 0.985, 0.684, 0.064
HEM = 0.470
SOCK_FROM = 0.108
CUFF = 0.019


def say(text):
    print(f"[suit {time.time() - STARTED:5.1f}s] {text}", flush=True)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def opening(z):
    """Half the width of the jacket's opening at a height."""
    t = np.clip((z - OPEN_FOOT) / (OPEN_TOP - OPEN_FOOT), 0, 1)
    return OPEN_HALF * t ** 0.86


# ---- The texture -----------------------------------------------------------

def rasterize(body, size):
    """Which point of the body each texel shows, in rest-pose metres, and its facing."""
    mesh = body.data
    mapping = next(n for n in mesh.materials[0].node_tree.nodes if n.type == "MAPPING")
    offset = np.array(mapping.inputs["Location"].default_value[:2])
    scale = np.array(mapping.inputs["Scale"].default_value[:2])

    mesh.calc_loop_triangles()
    tris = mesh.loop_triangles
    loops = np.empty(len(tris) * 3, np.int32); tris.foreach_get("loops", loops)
    verts = np.empty(len(tris) * 3, np.int32); tris.foreach_get("vertices", verts)
    slots = np.empty(len(tris), np.int32); tris.foreach_get("material_index", slots)
    uv = np.empty(len(mesh.loops) * 2, np.float32); mesh.uv_layers[0].data.foreach_get("uv", uv)
    co = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get("co", co)
    no = np.empty(len(mesh.vertices) * 3, np.float32); mesh.vertices.foreach_get("normal", no)
    uv = (uv.reshape(-1, 2) * scale + offset)[loops].reshape(-1, 3, 2) * size - 0.5
    co, no = co.reshape(-1, 3)[verts].reshape(-1, 3, 3), no.reshape(-1, 3)[verts].reshape(-1, 3, 3)

    position = np.zeros((size, size, 3), np.float32)
    normal = np.zeros((size, size, 3), np.float32)
    covered = np.zeros((size, size), bool)
    for i in np.flatnonzero(slots == 0):
        (ax, ay), (bx, by), (cx, cy) = uv[i]
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-9:
            continue
        x0, x1 = max(int(min(ax, bx, cx)), 0), min(int(max(ax, bx, cx)) + 2, size)
        y0, y1 = max(int(min(ay, by, cy)), 0), min(int(max(ay, by, cy)) + 2, size)
        x, y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
        c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
        a = 1 - b - c
        inside = (a >= -0.02) & (b >= -0.02) & (c >= -0.02)
        if not inside.any():
            continue
        weights = np.stack((a[inside], b[inside], c[inside]), 1)
        at = (y[inside], x[inside])
        position[at], normal[at], covered[at] = weights @ co[i], weights @ no[i], True
    return position, normal, covered


def paint(body, joints):
    """Paints the suit over the sweater, the trousers and the shoes. Skin and hair stay."""
    original = next(i for i in bpy.data.images if "basecolor" in i.name)
    size = original.size[0]
    pixels = np.empty(size * size * 4, np.float32)
    original.pixels.foreach_get(pixels)
    before = pixels.reshape(size, size, 4)[..., :3].copy()
    position, normal, covered = rasterize(body, size)
    x, y, z = position[..., 0], position[..., 1], position[..., 2]
    r, g, b = before[..., 0], before[..., 1], before[..., 2]
    light = before @ np.array([0.299, 0.587, 0.114], np.float32)

    # The original colours tell the garments apart
    cloth = covered & (z < 1.03) & (r - b < 0.24) & (light > 0.34)
    sweater = cloth & (g >= r - 0.012) & (light < 0.86) & (z > 0.40)
    shoes = (covered & (z < SOCK_FROM)) | (cloth & (z < 0.165) & (r - b < 0.055))
    sweater &= ~shoes
    # The legs go by place alone, because a few of their texels were nearly skin-coloured
    legs = covered & (z > 0.165) & (z < 0.455) & (np.abs(x) < 0.18)
    trousers = (cloth & ~sweater & ~shoes & (z < 0.62)) | (legs & ~sweater)
    sweater |= cloth & ~shoes & ~trousers

    out = before.copy()

    def lay(mask, colour, keep=0.55):
        """Paints a garment, keeping some of the folds that were painted into the original."""
        folds = np.clip(light / max(float(np.median(light[mask])), 1e-3), 0.62, 1.22) ** keep
        out[mask] = (np.array(colour) * folds[..., None])[mask]

    def blend(amount, colour):
        amount = amount[..., None]
        out[:] = out * (1 - amount) + np.array(colour) * amount

    lay(sweater, NAVY)
    lay(trousers, TROUSERS)
    lay(shoes, SHOE, 0.8)

    soft = 0.0011  # half a drawn edge, about the size of a texel
    def line(distance, width):
        return 1 - smooth(width - soft, width + soft, np.abs(distance))

    front = sweater & (y < 0.0) & (np.abs(x) < 0.16) & (normal[..., 1] < 0.25)
    chest = np.where(front, 1.0, 0.0)
    # The shirt in the opening, shaded where it goes under the lapels
    edge = opening(z) - np.abs(x)
    shirt = chest * smooth(-soft, soft, edge) * (z > OPEN_FOOT)
    blend(shirt, SHIRT)
    blend(shirt * 0.34 * (1 - smooth(0, 0.017, edge)), (0.40, 0.44, 0.56))
    # Closed below the button, then cut away towards the hem
    away = 0.052 * smooth(0.545, HEM, z) ** 1.5
    blend(chest * (z <= OPEN_FOOT) * smooth(-soft, soft, away - np.abs(x)) * (z < 0.545), TROUSERS)
    blend(chest * (z <= OPEN_FOOT) * line(np.abs(x) - away, 0.0014), SEAM)
    # Pocket flaps, and the breast pocket on the left
    for side in (-1, 1):
        u = side * x
        across = smooth(0.066, 0.068, u) * (1 - smooth(0.136, 0.138, u))
        drop = z - (0.588 - 0.10 * (u - 0.10))
        blend(chest * across * line(drop, 0.0013), SEAM)
        blend(chest * across * 0.6 * line(drop + 0.026, 0.0010), SEAM)
    across = smooth(0.082, 0.084, x) * (1 - smooth(0.128, 0.130, x))
    blend(chest * across * line(z - (0.822 + 0.16 * (x - 0.105)), 0.0015), SEAM)

    # Shirt cuffs, at the end of each sleeve
    for side in ("Left", "Right"):
        elbow, wrist = joints[f"{side}LowerArm"], joints[f"{side}Hand"]
        axis = np.array(wrist - elbow); reach = np.linalg.norm(axis); axis /= reach
        rel = position - np.array(elbow)
        along = rel @ axis
        arm = sweater & (np.linalg.norm(rel - along[..., None] * axis, axis=-1) < 0.085) & (along > reach * 0.5)
        if arm.any():
            end = np.percentile(along[arm], 99.5)
            blend(np.where(arm, smooth(end - CUFF - soft, end - CUFF + soft, along), 0), SHIRT)
            blend(np.where(arm, 0.8 * line(along - (end - CUFF), 0.0012), 0), SEAM)

    sole = np.where(shoes, 1 - smooth(0.026, 0.029, z), 0)
    blend(sole, SOLE)
    blend(np.where(shoes, smooth(SOCK_FROM - 0.001, SOCK_FROM + 0.001, z), 0), SOCK)

    # Cloth and skin grow into the gaps at the same pace, so each gap takes the colour of the
    # surface beside it. No old colour bleeds into the suit along a seam, and no navy into the skin.
    done = covered.copy()
    for _ in range(36):
        total, count = np.zeros_like(out), np.zeros((size, size), np.float32)
        for axis_, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(done, step, axis_)
            total += np.roll(out, step, axis_) * near[..., None]
            count += near
        grow = ~done & (count > 0)
        out[grow] = total[grow] / count[grow][..., None]
        done |= grow

    image = bpy.data.images.new("rith-suit", size, size, alpha=False)
    pixels = np.ones((size, size, 4), np.float32)
    pixels[..., :3] = np.clip(out, 0, 1)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    say(f"painted {int(sweater.sum()):,} texels of jacket, {int(trousers.sum()):,} of trousers, {int(shoes.sum()):,} of shoes")
    return image


# ---- The tailoring ---------------------------------------------------------

class Chest:
    """The front of the torso as a smooth surface, for laying cloth on."""

    def __init__(self, body):
        self.xs = np.linspace(-0.16, 0.16, 81)
        self.zs = np.linspace(0.52, 1.02, 126)
        tree = BVHTree.FromPolygons([v.co for v in body.data.vertices], [p.vertices for p in body.data.polygons])
        depth = np.full((len(self.zs), len(self.xs)), np.nan)
        for i, z in enumerate(self.zs):
            for j, x in enumerate(self.xs):
                hit = tree.ray_cast(Vector((x, -1, min(z, 0.985))), Vector((0, 1, 0)))[0]
                if hit:
                    depth[i, j] = hit.y
        for row in depth:
            ok = ~np.isnan(row)
            row[~ok] = np.interp(self.xs[~ok], self.xs[ok], row[ok])
        # Cloth bridges the folds underneath it: the average, but never inside the body
        wide = depth.copy()
        for _ in range(14):
            padded = np.pad(wide, 1, mode="edge")
            wide = (padded[:-2, 1:-1] + padded[2:, 1:-1] + padded[1:-1, :-2] + padded[1:-1, 2:] + 2 * wide) / 6
        self.y = np.minimum(wide, depth + 0.002)
        self.tree = tree

    def at(self, x, z):
        j = np.clip((x - self.xs[0]) / (self.xs[1] - self.xs[0]), 0, len(self.xs) - 1.001)
        i = np.clip((z - self.zs[0]) / (self.zs[1] - self.zs[0]), 0, len(self.zs) - 1.001)
        i0, j0 = int(i), int(j)
        u, v = i - i0, j - j0
        y = self.y
        return ((y[i0, j0] * (1 - v) + y[i0, j0 + 1] * v) * (1 - u) + (y[i0 + 1, j0] * (1 - v) + y[i0 + 1, j0 + 1] * v) * u)


class Tailor:
    """Collects cut pieces into one mesh with one colour per piece."""

    def __init__(self, chest):
        self.chest = chest
        self.points, self.faces, self.colours = [], [], []

    def sheet(self, grid, colour, closed=False):
        """A piece from rows of points."""
        first, width = len(self.points), len(grid[0])
        for row in grid:
            self.points += row
        for i in range(len(grid) - 1):
            for j in range(width if closed else width - 1):
                k = (j + 1) % width
                a, b, c, d = first + i * width + j, first + i * width + k, first + (i + 1) * width + k, first + (i + 1) * width + j
                self.faces.append((a, b, c, d))
                self.colours.append(colour)

    def panel(self, left, right, colour, lift, rows=18, columns=5, belly=0.0, tuck=0.006):
        """
        Cloth between two edges, laid on the chest. Each edge maps 0-1 to (x, z). `lift` is how
        far it stands off the shirt, and both edges fold down to the surface.
        """
        grid = []
        for i in range(rows + 1):
            t = i / rows
            (x0, z0), (x1, z1) = left(t), right(t)
            row = []
            for j in range(-1, columns + 2):
                u = min(max(j / columns, 0), 1)
                x, z = x0 + (x1 - x0) * u, z0 + (z1 - z0) * u
                off = lift(t, u) + belly * math.sin(math.pi * u) if 0 <= j <= columns else -tuck
                row.append(Vector((x, self.chest.at(x, z) - off, z)))
            grid.append(row)
        # The two ends fold down too
        ends = []
        for row in (grid[0], grid[-1]):
            ends.append([Vector((p.x, self.chest.at(p.x, p.z) + tuck, p.z)) for p in row])
        self.sheet([ends[0], *grid, ends[1]], colour)

    def build(self, arm, body):
        mesh = bpy.data.meshes.new("Suit")
        mesh.from_pydata(self.points, [], self.faces)
        layer = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        for polygon, colour in zip(mesh.polygons, self.colours):
            polygon.use_smooth = True
            for loop in polygon.loop_indices:
                layer.data[loop].color_srgb = (*colour, 1)
        obj = bpy.data.objects.new("Suit", mesh)
        body.users_collection[0].objects.link(obj)
        obj.parent = arm

        # Every point follows the body under it
        groups = {g.index: g.name for g in body.vertex_groups}
        for vertex in mesh.vertices:
            _, _, index, _ = self.chest.tree.find_nearest(vertex.co)
            total = {}
            corners = body.data.polygons[index].vertices
            for corner in corners:
                for g in body.data.vertices[corner].groups:
                    # An arm must not pull a lapel along. The hem does follow the legs, buttons and all
                    name = groups[g.group]
                    name = name if name in TRUNK or "Leg" in name else "UpperChest"
                    total[name] = total.get(name, 0) + g.weight / len(corners)
            whole = sum(total.values()) or 1
            for name, weight in total.items():
                (obj.vertex_groups.get(name) or obj.vertex_groups.new(name=name)).add([vertex.index], weight / whole, "REPLACE")
        modifier = obj.modifiers.new("Armature", "ARMATURE")
        modifier.object = arm

        material = bpy.data.materials.new("Suit")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        shader = nodes["Principled BSDF"]
        shader.inputs["Roughness"].default_value = 0.72
        colour = nodes.new("ShaderNodeVertexColor")
        colour.layer_name = "Color"
        links.new(colour.outputs["Color"], shader.inputs["Base Color"])
        mesh.materials.append(material)
        bpy.context.view_layer.objects.active = obj
        for other in bpy.context.selected_objects:
            other.select_set(False)
        obj.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=1e-5)
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.object.mode_set(mode="OBJECT")
        return obj


TRUNK = {"Hips", "Spine", "Chest", "UpperChest", "Neck"}


def mix(a, b, t):
    return a + (b - a) * t


def path(*points):
    """A smooth curve through (x, z) points, by share of the way along."""
    def at(t):
        s = min(max(t, 0), 1) * (len(points) - 1)
        i = min(int(s), len(points) - 2)
        u = s - i
        p = [points[max(i - 1, 0)], points[i], points[i + 1], points[min(i + 2, len(points) - 1)]]
        return tuple(
            0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * u + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * u ** 2
                   + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * u ** 3)
            for k in (0, 1))
    return at


def ring(tailor, colour, start, end, rows, segments=40):
    """A band around the neck. `rows` lists (radius x, radius y, height, how much lower the front is)."""
    grid = []
    for rx, ry, height, dip in rows:
        row = []
        for i in range(segments + 1):
            a = math.radians(mix(start, end, i / segments))  # 0 is the front
            facing = (1 + math.cos(a)) / 2
            row.append(Vector((math.sin(a) * rx, 0.004 - math.cos(a) * ry, height - dip * facing ** 2)))
        grid.append(row)
    tailor.sheet(grid, colour)


def tailor_suit(arm, body):
    chest = Chest(body)
    suit = Tailor(chest)

    # Shirt collar: a band that stands around the neck, folded over at the top
    ring(suit, SHIRT, 0, 360, [
        (0.052, 0.068, 0.950, 0.006), (0.050, 0.065, 1.006, 0.014), (0.053, 0.068, 1.012, 0.014),
        (0.058, 0.073, 1.006, 0.015), (0.066, 0.082, 0.974, 0.020)])
    for s in (-1, 1):
        # Its points lie over the tie's knot on each side
        suit.panel(
            path((s * 0.005, 0.992), (s * 0.019, 0.955), (s * 0.038, 0.916)),
            path((s * 0.058, 0.994), (s * 0.064, 0.954), (s * 0.047, 0.912)),
            SHIRT, lambda t, u: 0.010 + 0.009 * (1 - t) ** 2, rows=9, columns=5)

    # Tie: the knot, then the blade down into the jacket
    suit.panel(path((-0.020, 0.978), (-0.0125, 0.932)), path((0.020, 0.978), (0.0125, 0.932)),
               TIE, lambda t, u: 0.015 - 0.005 * t, rows=6, columns=6, belly=0.008)
    suit.panel(path((-0.0115, 0.934), (-0.0195, 0.86), (-0.0235, 0.78), (-0.020, 0.700)),
               path((0.0115, 0.934), (0.0195, 0.86), (0.0235, 0.78), (0.020, 0.700)),
               TIE, lambda t, u: 0.0055 * (1 - t) + 0.0012, rows=16, columns=6, belly=0.0032)

    # Jacket collar, from one shoulder round the back to the other
    ring(suit, NAVY, 58, 302, [
        (0.066, 0.076, 0.952, 0.0), (0.066, 0.076, 0.996, 0.018), (0.071, 0.081, 1.000, 0.018),
        (0.080, 0.090, 0.990, 0.018), (0.098, 0.100, 0.945, 0.010)])
    for s in (-1, 1):
        inner = lambda t, s=s: (s * float(opening(mix(OPEN_TOP, OPEN_FOOT - 0.006, t))) , mix(OPEN_TOP, OPEN_FOOT - 0.006, t))
        # The collar's half ends at the notch, and the lapel's half tapers to the button
        notch = 0.30
        upper = path((s * 0.082, 0.990), (s * 0.101, 0.944), (s * 0.106, 0.911))
        lower = path((s * 0.119, 0.905), (s * 0.103, 0.850), (s * 0.066, 0.768), (s * 0.008, 0.678))
        rise = lambda t, u: 0.0065 + 0.0035 * u
        suit.panel(lambda t: inner(t * notch), upper, NAVY, rise, rows=8, columns=5)
        suit.panel(lambda t: inner(notch + 0.012 + t * (1 - notch - 0.012)), lower, NAVY,
                   lambda t, u: 0.0070 + 0.0035 * u * (1 - t) ** 0.5, rows=20, columns=6)

    # Two buttons, sewn to the jacket itself: the smooth surface would leave them hovering over a fold
    for z in (0.660, 0.592):
        x = 0.010
        on = lambda px, pz: chest.tree.ray_cast(Vector((px, -1, pz)), Vector((0, 1, 0)))[0].y
        y, right, up = on(x, z), (on(x + 0.008, z) - on(x - 0.008, z)) / 0.016, (on(x, z + 0.008) - on(x, z - 0.008)) / 0.016
        circle = lambda r, off: [Vector((x + math.cos(a) * r, y - off + r * (math.cos(a) * right + math.sin(a) * up), z + math.sin(a) * r))
                                 for a in np.linspace(0, math.tau, 12, endpoint=False)]
        suit.sheet([circle(0.0088, -0.004), circle(0.0088, 0.0032), circle(0.0074, 0.0046), circle(0.0004, 0.0036)], BUTTON, closed=True)
    obj = suit.build(arm, body)
    say(f"cut {len(obj.data.vertices):,} points of collar, tie, lapels and buttons")
    return obj


# ---- Output ----------------------------------------------------------------

def dress(body, image):
    """Shows the suit on the body in this file."""
    for node in body.data.materials[0].node_tree.nodes:
        if node.type == "TEX_IMAGE" and "basecolor" in node.image.name:
            node.image = image


def export(arm, suit, image):
    size, step = image.size[0], image.size[0] // TEXTURE_SIZE
    pixels = np.empty(size * size * 4, np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(TEXTURE_SIZE, step, TEXTURE_SIZE, step, 4).mean(axis=(1, 3))
    small = bpy.data.images.new("small", TEXTURE_SIZE, TEXTURE_SIZE, alpha=False)
    small.pixels.foreach_set(pixels.ravel())
    small.update()
    small.file_format = "WEBP"
    small.filepath_raw = str(OUT_TEXTURE)
    small.save(quality=TEXTURE_QUALITY)
    bpy.data.images.remove(small)

    for obj in bpy.data.objects:
        obj.select_set(obj in (arm, suit))
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_PARTS), export_format="GLB", use_selection=True, export_yup=True, export_apply=False,
        export_animations=False, export_morph=False, export_skins=True, export_texcoords=False,
        export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_image_format="NONE")
    if OUT_TEXTURE.stat().st_size < 20_000:
        raise SystemExit("The texture came out empty")
    say(f"wrote {OUT_TEXTURE.name} ({OUT_TEXTURE.stat().st_size / 1024:.0f} KB) and {OUT_PARTS.name} ({OUT_PARTS.stat().st_size / 1024:.0f} KB)")

    SOURCE.parent.mkdir(parents=True, exist_ok=True)
    image.pack()
    for unused in [i for i in bpy.data.images if "basecolor" in i.name]:
        bpy.data.images.remove(unused)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(SOURCE), compress=True)
    say(f"saved {SOURCE.relative_to(C.ROOT)}")


def preview(folder):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 520, 760
    scene.view_settings.view_transform = "Standard"
    world = scene.world = bpy.data.worlds.new("Preview")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.92, 0.90, 0.86, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    for at, power in (((-2, -3, 4), 280), ((2.5, 2, 2), 110)):
        lamp = bpy.data.objects.new("Lamp", bpy.data.lights.new("Lamp", "AREA"))
        lamp.data.energy, lamp.data.size, lamp.location = power, 2, at
        lamp.rotation_euler = (Vector((0, 0, 0.7)) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lamp)
    camera = scene.camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    camera.data.lens = 85
    scene.collection.objects.link(camera)
    folder.mkdir(parents=True, exist_ok=True)
    for name, yaw, height, distance in (("front", 0, 0.7, 4.0), ("turned", 38, 0.7, 4.0), ("back", 180, 0.7, 4.0), ("chest", 14, 0.82, 1.75)):
        a, middle = math.radians(yaw), Vector((0, 0, height))
        camera.location = Vector((math.sin(a) * distance, -math.cos(a) * distance, height + 0.09 * distance))
        camera.rotation_euler = (middle - camera.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = str(folder / f"{name}.png")
        bpy.ops.render.render(write_still=True)
    say(f"rendered {folder}")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    arm = rig.import_avatar()
    body = max((o for o in bpy.data.objects if o.type == "MESH" and o.parent), key=lambda o: len(o.data.vertices))
    joints = {b.name: arm.matrix_world @ b.head_local for b in arm.data.bones}
    image = paint(body, joints)
    suit = tailor_suit(arm, body)
    dress(body, image)
    if PREVIEW:
        preview(PREVIEW)
    else:
        export(arm, suit, image)


main()
