"""Portable Cycles pose check. Run in an isolated Blender background process."""
import hashlib
from itertools import product
import json
import math
import os
import shutil
from pathlib import Path
import sys
import tempfile

import bpy
from mathutils import Vector


def device_for(scene, request):
    if request == "cpu":
        scene.cycles.device = "CPU"
        return "CPU"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for backend in ("OPTIX", "CUDA", "METAL", "HIP"):
        try:
            prefs.compute_device_type = backend
            prefs.refresh_devices()
        except (TypeError, RuntimeError):
            continue
        cards = [d for d in prefs.devices if d.type == backend]
        if cards:
            for d in prefs.devices:
                d.use = d.type == backend
            scene.cycles.device = "GPU"
            return backend
    raise RuntimeError("No compatible Cycles GPU found. Check the image or explicitly select cpu.")


def stage(scene, cfg, center, corners, device):
    scene.render.engine = "CYCLES"
    backend = device_for(scene, device)
    scene.cycles.samples = cfg["samples"]
    scene.cycles.seed = 17
    scene.cycles.use_denoising = False
    scene.render.resolution_x = cfg["width"]
    scene.render.resolution_y = cfg["height"]
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.world = bpy.data.worlds.new("Studio")
    scene.world.color = (.28, .28, .28)
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    # glTF front (+Z) becomes -Y in Blender. Fit the union of evaluated poses once.
    yaw, pitch = (math.radians(cfg[k]) for k in ("yaw", "pitch"))
    view = Vector((math.sin(yaw)*math.cos(pitch), -math.cos(yaw)*math.cos(pitch), math.sin(pitch)))
    camera = bpy.data.objects.new("Vision", bpy.data.cameras.new("Vision"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.lens = cfg["lens"]
    camera.data.sensor_fit = "HORIZONTAL"
    camera.rotation_euler = (-view).to_track_quat("-Z", "Y").to_euler()
    inv = camera.rotation_euler.to_matrix().transposed()
    tangent = camera.data.sensor_width / (2 * camera.data.lens)
    ratio = cfg["width"] / cfg["height"]
    offsets = [inv @ (p-center) for p in corners]
    radius = max(p.length for p in offsets)
    if radius <= 1e-8:
        raise ValueError("Degenerate bounding box")
    distance = max(p.z + 1.12*max(abs(p.x), abs(p.y)*ratio)/tangent for p in offsets) + radius*0.02
    camera.location = center + view*distance
    camera.data.clip_start = max(0.00001, radius*0.0005)
    camera.data.clip_end = distance + radius*3
    for label, direction, power, color in (
        ("Key", (-1.6, -2.0, 2.4), 550, (1, .95, .88)),
        ("Fill", (1.8, -1.6, .25), 130, (.82, .9, 1)),
        ("Rim", (1.2, 1.8, 1.6), 720, (1, 1, 1)),
    ):
        lamp = bpy.data.objects.new(label, bpy.data.lights.new(label, "AREA"))
        scene.collection.objects.link(lamp)
        lamp.location = center + Vector(direction)*radius
        lamp.rotation_euler = (center-lamp.location).to_track_quat("-Z", "Y").to_euler()
        lamp.data.energy = power*radius*radius
        lamp.data.size = 1.8*radius
        lamp.data.color = color
    return {"backend": backend, "camera": list(camera.location)}


def draw(scene, folder, filename):
    with tempfile.TemporaryDirectory(dir=folder) as temp:
        image = Path(temp)/"frame.png"
        scene.render.filepath = str(image)
        bpy.ops.render.render(write_still=True)
        # Exclusive output also works on remote mounts without hard links.
        with image.open("rb") as src, (folder/filename).open("xb") as target:
            shutil.copyfileobj(src, target)


def pose_function(scene, cfg, meshes, frame, count):
    # Snapshot all GLB shape controls on each affected key block before
    # applying facial overrides. Preserve animated keys on the same mesh.
    def seek(i):
        scene.frame_set(math.floor(frame+i), subframe=frame % 1)

    seek(0)
    requested = set(cfg["shapes"])
    blocks = {obj.data.shape_keys for obj in meshes if obj.data.shape_keys}
    keys = {key.name for b in blocks for key in list(b.key_blocks)[1:]}
    matched = keys & requested
    if requested and not matched:
        raise ValueError("No matching shape keys. Inspect the GLB and set aliases.")
    if not requested:
        return seek, keys, matched
    track = cfg.get("track", {"labels": [], "rows": []})
    if len(track["rows"]) != count-1:
        raise ValueError("Missing face curve samples")
    affected = [b for b in blocks if any(k.name in matched for k in list(b.key_blocks)[1:])]
    controls = [key for b in affected for key in list(b.key_blocks)[1:]]
    samples = []
    for i in range(count):
        seek(i)
        values = cfg["shapes"] if i == 0 else dict(zip(track["labels"], track["rows"][i-1], strict=True))
        if set(values) != requested:
            raise ValueError("Inconsistent face channels")
        samples.append([values.get(k.name, k.value) for k in controls])
    for block in affected:
        block.animation_data_clear()

    def pose(i):
        seek(i)
        for key, value in zip(controls, samples[i]):
            key.value = value
        bpy.context.view_layer.update()
    return pose, keys, matched


def bounds(meshes, pose, count):
    # Bound memory independently of the duration and use the same camera
    # for the first-frame test and for all frames of the final VFX pass.
    low, high = [math.inf]*3, [-math.inf]*3
    for i in range(count):
        pose(i)
        graph = bpy.context.evaluated_depsgraph_get()
        vertices = 0
        for src in meshes:
            obj = src.evaluated_get(graph)
            vertices += len(obj.data.vertices)
            for corner in obj.bound_box:
                for k, x in enumerate(obj.matrix_world @ Vector(corner)):
                    if not math.isfinite(x):
                        raise ValueError("Invalid visible geometry")
                    low[k], high[k] = min(low[k], x), max(high[k], x)
        if not vertices:
            raise ValueError("No visible geometry")
    return Vector(low), Vector(high), vertices


def main():
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError("Use a fresh Blender background session")
    mode, device = sys.argv[sys.argv.index("--")+1:]
    if mode not in ("inspect", "frame", "sequence") or device not in ("cpu", "gpu"):
        raise ValueError("Use inspect|frame|sequence cpu|gpu")
    folder = Path(__file__).resolve().parent
    if mode == "frame" and os.path.lexists(folder/"frame.png"):
        raise FileExistsError("frame.png exists")
    if mode == "sequence" and os.path.lexists(folder/"frames"):
        raise FileExistsError("frames already exists")
    model = folder/"model.glb"
    cfg = json.loads((folder/"shot.json").read_text(encoding="utf-8"))
    with model.open("rb") as src:
        if cfg["format"] != "roccia-blender-shot-1" or hashlib.file_digest(src, "sha256").hexdigest() != cfg["sha256"]:
            raise ValueError("Unexpected shot format or changed model.glb")
    count = cfg.get("frames", 1)
    if type(count) is not int or not 1 <= count <= 240 or mode == "sequence" and count == 1:
        raise ValueError("Invalid frame count for shot")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = cfg["fps"]
    scene.render.fps_base = 1
    if "FINISHED" not in bpy.ops.import_scene.gltf(filepath=str(model)):
        raise ValueError("GLB import failed")
    # Imported glTF key times start at 0. Preserve subframes instead of rounding.
    frame = cfg["time"] * cfg["fps"]
    meshes = [obj for obj in scene.objects if obj.type == "MESH" and not obj.hide_render and obj.visible_get()]
    for obj in list(scene.objects):
        if obj.type == "LIGHT":
            obj.hide_render = True
    active = sorted({d.animation_data.action.name for d in [*scene.objects, *bpy.data.shape_keys]
                     if d.animation_data and d.animation_data.action})
    pose, keys, matched = pose_function(scene, cfg, meshes, frame, count)
    low, high, vertices = bounds(meshes, pose, count)
    report = {
        "blender": bpy.app.version_string, "frame": frame, "frames": count, "bounds": [list(low), list(high)],
        "meshes": len(meshes), "vertices": vertices, "materials": len(bpy.data.materials),
        "bones": sum(len(a.bones) for a in bpy.data.armatures), "keys": sorted(keys)[:128],
        "matched": sorted(matched), "unmatched": sorted(set(cfg["shapes"])-matched),
        "active": active[:32],
        "actions": [{"name": a.name, "frames": list(a.frame_range)} for a in list(bpy.data.actions)[:32]],
    }
    if mode != "inspect":
        corners = [Vector(v) for v in product(*zip(low, high))]
        report.update(stage(scene, cfg, (low+high)*.5, corners, device))
        if mode == "frame":
            pose(0)
            draw(scene, folder, "frame.png")
            report.update(file="frame.png", rendered=1)
        else:
            (folder/"frames").mkdir()
            for i in range(count):
                pose(i)
                draw(scene, folder/"frames", f"{i+1:04d}.png")
            report.update(file="frames/%04d.png", rendered=count)
    print("RVSHOT", json.dumps(report, allow_nan=False), flush=True)


if __name__ == "__main__":
    main()
