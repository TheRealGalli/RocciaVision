"""Build only from a validated local scene-set recipe in a private scratch directory."""
import json
import math
from pathlib import Path
import struct
import sys
import zlib

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Vector
from mathutils.bvhtree import BVHTree

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from scene_set_geometry import finish, placements, solid


def linear(hex_color):
    def channel(i):
        x = int(hex_color[i:i + 2], 16) / 255
        return x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4
    return tuple(channel(i) for i in (1, 3, 5))


def make_mesh(spec, sources, folder):
    name, shape = spec["id"], spec["shape"]
    data = bpy.data.meshes.new(name)
    n = spec.get("segments", 32)
    parametric = shape in ("extrude", "lathe", "sweep")
    measures = {}
    if parametric:
        measures = solid(data, spec)
    elif shape == "torus":
        # Parametric surface with welded seams. tube = minor/major radius.
        tube = spec.get("tube", .2)
        m = max(8, n // 2)
        vertices, faces = [], []
        for i in range(n):
            a = math.tau*i/n
            for j in range(m):
                b = math.tau*j/m
                r = 1 + tube*math.cos(b)
                vertices.append((r*math.cos(a), r*math.sin(a), tube*math.sin(b)))
                ii, jj = (i+1) % n, (j+1) % m
                faces.append((i*m+j, ii*m+j, ii*m+jj, i*m+jj))
        data.from_pydata(vertices, [], faces)
        data.shade_smooth()
    elif shape == "asset":
        index = sources.index(spec["file"])
        values = np.fromfile(folder / f"mesh-{index}.bin", dtype=np.float32).reshape(-1, 3)
        values = values[:, [0, 2, 1]]
        values[:, 1] *= -1
        verts, indices = np.unique(values, axis=0, return_inverse=True)
        data.from_pydata(verts.tolist(), [], indices.reshape(-1, 3).tolist())
        data.validate()
    else:
        bm = bmesh.new()
        try:
            if shape == "box":
                bmesh.ops.create_cube(bm, size=1)
            elif shape == "sphere":
                bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=max(3, n//2), radius=1)
                for f in bm.faces:
                    f.smooth = True
            else:
                top = 1 if shape == "cylinder" else spec.get("top", 0)
                bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=1, radius2=top, depth=2)
            bm.to_mesh(data)
        finally:
            bm.free()
    data.update()
    data.calc_loop_triangles()
    if not len(data.loop_triangles):
        raise ValueError(f"{name} has no surface")
    # Centre once and retain the same local vertices for every instance.
    points = np.empty(3*len(data.vertices), dtype=np.float32)
    data.vertices.foreach_get("co", points)
    points = points.reshape(-1, 3)
    extent = np.ptp(points, axis=0)
    if np.min(extent) < 1e-8:
        raise ValueError(f"{name} needs a nonzero volume")
    if not parametric:
        points -= (points.min(axis=0)+points.max(axis=0))*.5
    if "size" in spec:
        points *= np.array(spec["size"])/extent
    elif shape != "asset" and not parametric:
        points /= extent
    points -= np.array(spec.get("anchor", (0, 0, 0)))
    data.vertices.foreach_set("co", points.ravel())
    data.update()
    measures.update(finish(data, spec))
    data.calc_loop_triangles()
    points = np.empty(3*len(data.vertices), dtype=np.float32)
    data.vertices.foreach_get("co", points)
    points = points.reshape(-1, 3)
    measures.update(id=name, shape=shape, vertices=len(points), triangles=len(data.loop_triangles),
                    bounds=[points.min(axis=0).tolist(), points.max(axis=0).tolist()])
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    mat.diffuse_color = (*linear(spec.get("color", "#a9b0ba")), 1.)
    bs.inputs["Base Color"].default_value = mat.diffuse_color
    bs.inputs["Metallic"].default_value = spec.get("metal", 0)
    bs.inputs["Roughness"].default_value = spec.get("rough", .48)
    data.materials.append(mat)
    return data, points, measures


def palette(i):
    # Odd multiplier gives a distinct, reversible colour for each pass index.
    return (i * 0x9E3779) & 0xFFFFFF


def objects(scene, cfg, folder):
    sources = list(dict.fromkeys(o["file"] for o in cfg["objects"] if "file" in o))
    rows, triangles = [], 0
    geometry, measures = [], []
    parents = {None: [(None, None)]}
    for spec in cfg.get("groups", []):
        parents[spec["id"]] = family = []
        for i, placement in enumerate(placements(spec)):
            parent = bpy.data.objects.new(f'group.{spec["id"]}.{i:04d}', None)
            parent.empty_display_size = .25
            scene.collection.objects.link(parent)
            parent.matrix_world = placement
            family.append((parent, placement))
    low, high = np.full(3, np.inf), np.full(3, -np.inf)
    for spec in cfg["objects"]:
        mesh, points, info = make_mesh(spec, sources, folder)
        measures.append(info)
        poses = list(placements(spec))
        family = parents[spec.get("group")]
        triangles += len(mesh.loop_triangles)*len(poses)*len(family)
        if triangles > 200000:
            raise ValueError("limit of 200000 expanded triangles exceeded")
        group = bpy.data.collections.new(spec["id"])
        scene.collection.children.link(group)
        indices = np.empty(3*len(mesh.loop_triangles), dtype=np.int32)
        mesh.loop_triangles.foreach_get("vertices", indices)
        corners = np.empty_like(indices)
        mesh.loop_triangles.foreach_get("loops", corners)
        normals = np.empty(3*len(mesh.corner_normals), dtype=np.float32)
        mesh.corner_normals.foreach_get("vector", normals)
        normals = normals.reshape(-1, 3)[corners].reshape(-1, 3, 3)
        for i in range(len(family)*len(poses)):
            group_index, local_index = divmod(i, len(poses))
            parent, placement = family[group_index]
            local = poses[local_index]
            world = placement @ local if parent else local
            if "wavePath" in info:
                anchor = Vector(spec.get("anchor", (0, 0, 0)))
                info["wavePath"] = [list(world @ (Vector(v)-anchor)) for v in info["wavePath"]]
            pos = points @ np.array(world.to_3x3()).T + np.array(world.translation)
            geometry.append((pos.astype(np.float32), indices.reshape(-1, 3),
                             normals @ np.array(world.to_3x3(), dtype=np.float32).T, spec))
            low = np.minimum(low, pos.min(axis=0))
            high = np.maximum(high, pos.max(axis=0))
            if np.max(np.abs(pos)) > 1e5:
                raise ValueError("set extends beyond 100 km")
            obj = bpy.data.objects.new(f'{spec["id"]}.{i:04d}', mesh)
            group.objects.link(obj)
            obj.parent = parent
            obj.matrix_basis = local
            obj.pass_index = len(rows)+1
            rows.append(dict(name=obj.name, id=spec["id"], instance=i,
                             mask=f"#{palette(obj.pass_index):06x}", origin=list(world.translation)))
            if parent:
                rows[-1].update(group=spec["group"], groupInstance=group_index,
                                localInstance=local_index, groupOrigin=list(placement.translation))
    center = (low+high)*.5
    scale = 900 / float(np.max(high-low))
    def to_vision(position):
        x, y, z = (np.array(position)-center)*scale
        return [float(x), float(z), -float(y)]
    for info in measures:
        if "wavePath" in info:
            info["wavePath"] = [to_vision(v) for v in info["wavePath"]]
    for row in rows:
        row["pivot"] = to_vision(row["origin"])
        if "groupOrigin" in row:
            row["groupPivot"] = to_vision(row["groupOrigin"])
    return geometry, dict(objects=rows, triangles=triangles, prototypes=len(cfg["objects"]), measures=measures,
                transform=dict(center=center.tolist(), scale=scale),
                boundsMetres=[low.tolist(), high.tolist()])


def fit_camera(geometry, cfg, track, report):
    """Contain the bounding sphere through the whole move, even between keys."""
    center = np.array(report["transform"]["center"])
    radius = max(float(np.max(np.linalg.norm(pos-center, axis=1))) for pos, *_ in geometry)
    margin = cfg["fit"].get("margin", .12)
    tangent = 18/track[0]["lens"]*min(1, cfg["height"]/cfg["width"])*(1-margin)
    distance = radius*math.sqrt(1+1/tangent**2)
    report["fit"] = dict(center=center.tolist(), distance=distance, radius=radius, margin=margin)
    for row in track:
        row["at"] = (center+np.array(row["at"])*distance).tolist()
        row["target"] = center.tolist()
    if cfg["fitLights"]:
        for light in cfg["lights"]:
            factor = radius/2
            light["at"] = (center+(np.array(light["at"])-light["target"])*factor).tolist()
            light["target"] = center.tolist()
            light["size"] *= factor
            light["power"] *= factor**2
    report["lights"] = cfg["lights"]


def visibility(tree, parts, cfg, track, report):
    """Small deterministic probe, also available when controls are disabled."""
    frames = {round(i*(len(track)-1)/4) for i in range(5)}
    frames.update(cfg.get("controls", {}).get("frames", []))
    stats, diagnostics = [], []
    seen = set()
    n = 64
    axis = (np.arange(n)+.5)/n-.5
    x, y = np.meshgrid(axis, axis*cfg["height"]/cfg["width"])
    for frame in sorted(frames):
        row = track[frame]
        origin = Vector(row["at"])
        rotation = (Vector(row["target"])-origin).to_track_quat("-Z", "Y").to_matrix()
        scale = 36/row["lens"]
        dirs = np.stack((x*scale, y*scale, -np.ones_like(x)), axis=2)
        ids = np.full(n*n, -1, dtype=np.int32)
        for k, ray in enumerate((dirs.reshape(-1, 3) @ np.asarray(rotation).T).tolist()):
            d = Vector(ray)
            _, _, tri, _ = tree.ray_cast(origin+d*report["clip"][0], d)
            if tri is not None:
                ids[k] = parts[tri]
        bounds = ids.reshape(n, n) >= 0
        edge = bool(bounds[[0, -1], :].any() or bounds[:, [0, -1]].any())
        visible = np.unique(ids[ids >= 0])
        seen.update(visible.tolist())
        stats.append(dict(frame=frame, coverage=float(bounds.mean()), edge=edge, instances=len(visible)))
        if not len(visible):
            diagnostics.append(f"Frame {frame}: no geometry detected by the 64x64 probe.")
    if any(v["edge"] for v in stats):
        diagnostics.append("Geometry meets the image edge. Check framing if a full view was intended.")
    for i, row in enumerate(report["objects"]):
        row["seen"] = i in seen
    if len(seen) < len(report["objects"]):
        diagnostics.append(f'{len(report["objects"])-len(seen)} instances missed by the probe. Check small or hidden parts.')
    report.update(visibility=stats, diagnostics=diagnostics)


def focus_points(geometry, cfg, track, report, folder):
    """Keep actual 3D surface intersections throughout a camera sweep.

    The native model importer supplies an independent all-around population.
    No colour, depth or position is reconstructed from the control images.
    """
    count = cfg["count"]
    wanted = min(count-100, round(count*cfg.get("focusShare", .8)))
    vertices, triangles, normals, parts, colours, metals, weights = [], [], [], [], [], [], []
    offset = 0
    for i, (pos, faces, normal, spec) in enumerate(geometry):
        vertices.append(pos)
        triangles.append(faces+offset)
        offset += len(pos)
        normals.append(normal)
        parts.append(np.full(len(faces), i, dtype=np.int32))
        colour = bytes.fromhex(spec.get("color", "#a9b0ba")[1:])
        colours.append(np.array(list(colour))/255.)
        metals.append(spec.get("metal", 0))
        chroma = (max(colour)-min(colour))/255
        weights.append(spec.get("density", 1.)*(1+4*chroma**1.5))
    vertices, triangles = np.concatenate(vertices), np.concatenate(triangles)
    normals, parts = np.concatenate(normals), np.concatenate(parts)
    tree = BVHTree.FromPolygons(vertices, triangles, all_triangles=True)
    visibility(tree, parts, cfg, track, report)
    if wanted < 1:
        return
    rng = np.random.default_rng(42)
    # Each chunk gets many viewpoints. Even a small budget samples the whole move.
    views = min(9, len(track))
    best = np.empty((0, 5), dtype=np.float64)
    budget = min(2400000, max(16384, 9*wanted))
    gathered = 0
    while budget > 0 and gathered < 2.6*wanted:
        batch = min(budget, 196608)
        budget -= batch
        samples = []
        for j in range(views):
            row = track[round(j*(len(track)-1)/max(1, views-1))]
            origin = Vector(row["at"])
            rotation = (Vector(row["target"])-origin).to_track_quat("-Z", "Y").to_matrix()
            n = batch//views
            rays = rng.random((n, 3))-.5
            rays[:, 0] *= 36/row["lens"]
            rays[:, 1] *= 36*cfg["height"]/(row["lens"]*cfg["width"])
            rays[:, 2] = -1
            near = report["clip"][0]
            for vec in (rays @ np.array(rotation).T).tolist():
                direction = Vector(vec)
                hit, _, tri, _ = tree.ray_cast(origin+direction*near, direction)
                if hit is not None:
                    samples.append((*hit, tri))
        if not samples:
            continue
        gathered += len(samples)
        xyz = np.asarray(samples)
        # A weighted reservoir without replacement, biased toward saturated
        # details. Capping the reservoir avoids storing all ray candidates.
        score = rng.exponential(size=len(samples))/np.asarray(weights)[parts[xyz[:, 3].astype(int)]]
        best = np.concatenate((best, np.column_stack((xyz, score))))
        if len(best) > wanted:
            best = best[np.argpartition(best[:, 4], wanted-1)[:wanted]]
    if not len(best):
        return
    transform = report["transform"]
    with (folder/"focus.bin").open("xb") as f:
        for start in range(0, len(best), 16384):
            hit = best[start:start+16384]
            pts, face = hit[:, :3], hit[:, 3].astype(int)
            part = parts[face]
            a, b, c = vertices[triangles[face]].transpose(1, 0, 2)
            u, v, p = b-a, c-a, pts-a
            normal = np.cross(u, v)
            # Blender's split corner normals preserve sharp boundaries between
            # smooth contours and their flat caps.
            def dot(a, b):
                return np.einsum("ij,ij->i", a, b)
            den = np.maximum(1e-24, dot(normal, normal))
            x = dot(np.cross(p, v), normal)/den
            y = dot(np.cross(u, p), normal)/den
            na, nb, nc = normals[face].transpose(1, 0, 2)
            interpolated = na+x[:, None]*(nb-na)+y[:, None]*(nc-na)
            good = dot(interpolated, interpolated) > 1e-8
            normal[good] = interpolated[good]
            normal /= np.maximum(1e-24, np.linalg.norm(normal, axis=1, keepdims=True))
            rows = np.zeros((len(hit), 12), dtype="<f4")
            rows[:, :3] = ((pts-transform["center"])*transform["scale"])[:, [0, 2, 1]]
            rows[:, 3] = .83
            rows[:, 4:7] = normal[:, [0, 2, 1]]
            rows[:, [2, 6]] *= -1
            rows[:, 7] = np.asarray(metals)[part]
            rows[:, 8:11] = np.asarray(colours)[part]
            rows[:, 11] = part
            rows.tofile(f)


def lighting(scene, cfg):
    scene.world = bpy.data.worlds.new("Ambiente")
    scene.world.color = linear(cfg["world"])
    scene.world.use_nodes = True
    scene.world.node_tree.nodes.get("Background").inputs["Color"].default_value = (*linear(cfg["world"]), 1.)
    for i, light in enumerate(cfg["lights"]):
        data = bpy.data.lights.new(f"Luce {i+1}", "AREA")
        data.energy = light["power"]
        data.shape = "DISK"
        data.size = light.get("size", 3)
        data.color = linear(light.get("color", "#ffffff"))
        obj = bpy.data.objects.new(data.name, data)
        scene.collection.objects.link(obj)
        obj.location = light["at"]
        obj.rotation_euler = (Vector(light["target"])-obj.location).to_track_quat("-Z", "Y").to_euler()


def camera(scene, cfg, track, report):
    camera = bpy.data.objects.new("Vision", bpy.data.cameras.new("Vision"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.sensor_fit = "HORIZONTAL"
    camera.data.sensor_width = 36
    scale = report["transform"]["scale"]
    # Same foreground cut as the particle stage, in source metres.
    camera.data.clip_start = max(.0001, 14 / scale)
    center = Vector(report["transform"]["center"])
    radius = (Vector(report["boundsMetres"][1])-center).length
    distances = [(Vector(v["at"])-center).length for v in track]
    near = max(camera.data.clip_start, min(distances)-radius)
    far = max(distances)+radius
    camera.data.clip_end = far*1.1
    report["depthRange"] = cfg.get("controls", {}).get("depth", [near, far])
    report["clip"] = [camera.data.clip_start, camera.data.clip_end]
    report["sensorWidth"] = camera.data.sensor_width
    last = Euler((0, 0, 0))
    for row in track:
        i = row["frame"]+1
        camera.location = row["at"]
        direction = Vector(row["target"])-camera.location
        if direction.length <= camera.data.clip_start:
            raise ValueError("target is closer than the Vision near plane")
        last = direction.to_track_quat("-Z", "Y").to_euler("XYZ", last)
        camera.rotation_euler = last
        camera.data.lens = row["lens"]
        camera.keyframe_insert(data_path="location", frame=i)
        camera.keyframe_insert(data_path="rotation_euler", frame=i)
        camera.data.keyframe_insert(data_path="lens", frame=i)
    scene.frame_set(1)


def png(path, data):
    # Write data passes losslessly with no view transform or gamma tag.
    def chunk(tag, b):
        return struct.pack(">I", len(b))+tag+b+struct.pack(">I", zlib.crc32(tag+b))

    height, width = data.shape[:2]
    bits, mode = (16, 0) if data.ndim == 2 else (8, 2)
    header = struct.pack(">IIBBBBB", width, height, bits, mode, 0, 0, 0)
    pixels = b"".join(b"\0"+row.tobytes() for row in data)
    with path.open("xb") as f:
        f.write(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR", header))
        f.write(chunk(b"IDAT", zlib.compress(pixels, 4))+chunk(b"IEND", b""))


def read_pass(file, width, height):
    image = bpy.data.images.load(str(file), check_existing=False)
    try:
        pixels = np.empty(4*width*height, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        return pixels.reshape(height, width, 4)[::-1, :, :3]
    finally:
        bpy.data.images.remove(image)
        file.unlink()


def references(scene, cfg, folder, report):
    controls = cfg["controls"]
    passes = controls["passes"]
    layers = {"depth": "Depth", "normal": "Normal", "mask": "Object Index"}
    # Extract the data passes from the very same Cycles render as RGB.
    extra = [key for key in layers if key in passes]
    if extra:
        view = bpy.context.view_layer
        view.use_pass_z = "depth" in passes
        view.use_pass_normal = "normal" in passes
        view.use_pass_object_index = "mask" in passes
        tree = bpy.data.node_groups.new("Controlli", "CompositorNodeTree")
        scene.compositing_node_group = tree
        source = tree.nodes.new("CompositorNodeRLayers")
        sink = tree.nodes.new("CompositorNodeOutputFile")
        sink.directory = str(folder)
        sink.file_name = "data_"
        sink.format.media_type = "IMAGE"
        sink.format.file_format = "OPEN_EXR"
        sink.format.color_depth = "32"
        sink.save_as_render = False
        for key in extra:
            sink.file_output_items.new("RGBA", key)
            tree.links.new(source.outputs[layers[key]], sink.inputs[key])
        tree.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        output = tree.nodes.new("NodeGroupOutput")
        tree.links.new(source.outputs["Image"], output.inputs["Image"])
    near, far = report["depthRange"]
    for frame in controls["frames"]:
        scene.frame_set(frame+1)
        scene.render.filepath = str(folder / f"rgb-{frame:04d}.png")
        bpy.ops.render.render(write_still=True)
        for key in extra:
            data = read_pass(folder / f"data_{key}.exr", cfg["width"], cfg["height"])
            if key == "depth":
                d = data[:, :, 0]
                value = np.rint(1+65534*np.clip((far-d)/(far-near), 0, 1))
                pixels = np.where((d > 0) & (d < 1e9), value, 0).astype(">u2")
            elif key == "normal":
                n = data @ np.array(scene.camera.matrix_world.to_3x3(), dtype=np.float32)
                length = np.linalg.norm(n, axis=2, keepdims=True)
                n /= np.maximum(length, .0001)
                pixels = np.where(length > .0001, np.rint(127.5*(1+n)), 0).astype(np.uint8)
            else:
                ids = palette(np.rint(data[:, :, 0]).astype(np.uint32))
                pixels = np.stack((ids >> 16, ids >> 8, ids), axis=2).astype(np.uint8)
            png(folder / f"{key}-{frame:04d}.png", pixels)


def main():
    if not bpy.app.background or bpy.data.filepath:
        raise RuntimeError("Run in a fresh Blender background process")
    folder = Path(sys.argv[sys.argv.index("--")+1])
    cfg = json.loads((folder/"runtime.json").read_text())
    track = json.loads((folder/"camera.json").read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = cfg.get("controls", {}).get("samples", 4)
    scene.cycles.max_bounces = 3
    scene.cycles.seed = 17
    scene.cycles.use_denoising = scene.cycles.samples >= 4
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.resolution_x = cfg["width"]
    scene.render.resolution_y = cfg["height"]
    scene.render.resolution_percentage = 100
    scene.render.fps = cfg["fps"]
    scene.render.fps_base = 1
    scene.frame_start, scene.frame_end = 1, cfg["frames"]
    geometry, report = objects(scene, cfg, folder)
    report["blender"] = bpy.app.version_string
    if "fit" in cfg:
        fit_camera(geometry, cfg, track, report)
    lighting(scene, cfg)
    camera(scene, cfg, track, report)
    focus_points(geometry, cfg, track, report, folder)
    del geometry
    # Save the editable source before adding temporary compositor outputs.
    scene.render.filepath = "//preview/"
    bpy.context.view_layer.update()
    if "FINISHED" not in bpy.ops.wm.save_as_mainfile(filepath=str(folder/"set.blend"), compress=True):
        raise RuntimeError("failed to save Blender source")
    if "FINISHED" not in bpy.ops.export_scene.gltf(
            filepath=str(folder/"model.glb"), export_format="GLB", export_animations=False,
            export_cameras=False, export_lights=False, export_yup=True, export_materials="EXPORT"):
        raise RuntimeError("failed to sample static geometry")
    if cfg.get("controls"):
        references(scene, cfg, folder, report)
    with (folder/"report.json").open("x") as f:
        json.dump(report, f, allow_nan=False)


main()
