"""Reads GLB files, and trims the exported animation file down to what moves."""
import json
import struct

import numpy as np

KINDS = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read(path):
    data = path.read_bytes()
    size = struct.unpack("<I", data[12:16])[0]
    doc = json.loads(data[20:20 + size])
    start = 20 + size + 8
    return doc, data[start:]


def accessor(doc, blob, index):
    acc = doc["accessors"][index]
    view = doc["bufferViews"][acc["bufferView"]]
    kind, width = KINDS[acc["componentType"]], WIDTH[acc["type"]]
    offset = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
    values = np.frombuffer(blob, kind, acc["count"] * width, offset).reshape(-1, width)
    if acc.get("normalized"):
        return np.maximum(values.astype(np.float64) / np.iinfo(kind).max, -1)
    return values.astype(np.float64)


def _between(a, b, u, turning):
    if not turning:
        return a + (b - a) * u
    dot = np.clip(np.sum(a * b), -1, 1)
    angle = np.arccos(dot)
    if angle < 1e-5:
        return a + (b - a) * u
    return (np.sin((1 - u) * angle) * a + np.sin(u * angle) * b) / np.sin(angle)


def _error(a, b, turning):
    if turning:
        return 2 * np.sqrt(max(0.0, 2 - 2 * min(1.0, abs(np.sum(a * b)))))  # radians, near enough
    return np.max(np.abs(a - b))


def _thin(times, values, turning, tolerance):
    """Drops keys that the player would interpolate to anyway."""
    keep, last = [0], 0
    for i in range(2, len(times)):
        span = times[i] - times[last]
        for j in range(last + 1, i):
            guess = _between(values[last], values[i], (times[j] - times[last]) / span, turning)
            if _error(guess, values[j], turning) > tolerance:
                last = i - 1
                keep.append(last)
                break
    keep.append(len(times) - 1)
    return sorted(set(keep))


def slim(path, bones, controls, turn_tolerance=0.0009, move_tolerance=0.0001):
    """Keeps bone rotations, the hips' travel and the control nodes. Every clip still
    carries every bone, because the site cross-fades between clips."""
    doc, blob = read(path)
    names = [n.get("name", "") for n in doc["nodes"]]
    out, views, accessors, cache = bytearray(), [], [], {}

    def store(array, kind, normalized=False):
        shape = "SCALAR" if array.ndim == 1 else {3: "VEC3", 4: "VEC4"}[array.shape[1]]
        if normalized:
            array = np.round(array * 32767).astype(np.int16)
        else:
            array = array.astype(np.float32)
        raw = array.tobytes()
        if (kind, raw) in cache:
            return cache[kind, raw]
        views.append({"buffer": 0, "byteOffset": len(out), "byteLength": len(raw)})
        entry = {"bufferView": len(views) - 1, "componentType": 5122 if normalized else 5126, "count": len(array), "type": shape}
        if normalized:
            entry["normalized"] = True
        if kind == "time":
            entry["min"], entry["max"] = [float(array.min())], [float(array.max())]
        accessors.append(entry)
        out.extend(raw)
        out.extend(b"\0" * (-len(out) % 4))
        cache[kind, raw] = len(accessors) - 1
        return len(accessors) - 1

    keeps = {("Hips", "translation"), ("StudioRoot", "translation"), ("StudioRoot", "rotation"), ("ChairRoot", "translation"),
             ("ChairTurn", "rotation"), ("FaceCtrl", "translation"), ("LidCtrl", "translation"), ("MouseCtrl", "translation")}
    keeps |= {(b, "rotation") for b in bones}
    for anim in doc["animations"]:
        channels, samplers = [], []
        for channel in anim["channels"]:
            name, prop = names[channel["target"]["node"]], channel["target"]["path"]
            if (name, prop) not in keeps:
                continue
            sampler = anim["samplers"][channel["sampler"]]
            times = accessor(doc, blob, sampler["input"])[:, 0]
            values = accessor(doc, blob, sampler["output"]).copy()
            turning = prop == "rotation"
            if turning:
                values /= np.linalg.norm(values, axis=1, keepdims=True)
                for i in range(1, len(values)):
                    if np.dot(values[i], values[i - 1]) < 0:
                        values[i] = -values[i]
            keep = _thin(times, values, turning, turn_tolerance if turning else move_tolerance)
            samplers.append({"input": store(times[keep], "time"), "output": store(values[keep], "turn" if turning else "move", turning), "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": channel["target"]["node"], "path": prop}})
        anim["channels"], anim["samplers"] = channels, samplers
    doc["accessors"], doc["bufferViews"], doc["buffers"] = accessors, views, [{"byteLength": len(out)}]
    for key in ("skins", "meshes", "materials", "textures", "images", "samplers"):
        doc.pop(key, None)
    for node in doc["nodes"]:
        node.pop("skin", None)
        node.pop("mesh", None)
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(head) + 8 + len(out))
                     + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
