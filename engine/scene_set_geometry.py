"""Closed parametric solids and reusable placement frames for scene_set."""
from math import acos, atan2, cos, radians, sin, tau

import bmesh
from mathutils import Euler, Matrix, Quaternion, Vector


def placements(spec):
    """Rigid local transforms. Each repeated instance starts from the original."""
    repeat = spec.get("repeat", {})
    pivot, step = (Vector(repeat.get(k, (0, 0, 0))) for k in ("pivot", "step"))
    origin = Vector(spec.get("at", (0, 0, 0)))
    rotation = Euler(tuple(radians(v) for v in spec.get("rotate", (0, 0, 0)))).to_matrix()
    for i in range(repeat.get("count", 1)):
        turn = Matrix.Rotation(radians(i*repeat.get("turn", 0)), 3, "Z")
        local = (turn @ rotation).to_4x4()
        local.translation = pivot + turn @ (origin-pivot) + i*step
        yield local


def circle(n, radius):
    return [(radius*cos(tau*j/n), radius*sin(tau*j/n)) for j in range(n)]


def loft(data, sections, smooth=False, loop=False):
    """Join adjacent sections and weld the last to the first or cap the ends."""
    points, rings, faces = [], [], []
    for section in sections:
        rings.append(list(range(len(points), len(points)+len(section))))
        points.extend(section)
    for lower, upper in zip(rings, rings[1:] + (rings[:1] if loop else [])):
        n = max(len(lower), len(upper))
        for i in range(n):
            j = (i+1) % n
            if len(lower) == 1:
                faces.append((lower[0], upper[j], upper[i]))
            elif len(upper) == 1:
                faces.append((lower[i], lower[j], upper[0]))
            else:
                faces.append((lower[i], lower[j], upper[j], upper[i]))
    sides = len(faces)
    if not loop and len(rings[0]) > 1:
        faces.append(rings[0][::-1])
    if not loop and len(rings[-1]) > 1:
        faces.append(rings[-1])
    data.from_pydata(points, [], faces)
    if smooth:
        for i in range(sides):
            data.polygons[i].use_smooth = True


def loop_clearance(path, delta, lengths, radius):
    """First possible remote overlap of two swept bounding discs."""
    # Sweep along the widest axis. Only keep indices, never an N x N table.
    axis = max(range(3), key=lambda k: max(p[k] for p in path)-min(p[k] for p in path))
    n = len(path)
    spans = [(min(a[axis], b[axis]), max(a[axis], b[axis]), i)
             for i, (a, b) in enumerate(zip(path, path[1:]+path[:1]))]
    active = []
    diameter = 2*radius
    clamp = lambda x: min(1., max(0., x))
    for lo, hi, i in sorted(spans):
        active = [(end, j) for end, j in active if end+diameter >= lo]
        for _, j in active:
            if abs(i-j) in (1, n-1):
                continue
            # Closest points on two finite segments, including parallel
            # spans. If the second parameter clips, project back onto the first.
            u, v, w = delta[i], delta[j], path[i]-path[j]
            a, b, c = u.dot(u), u.dot(v), v.dot(v)
            d, e = u.dot(w), v.dot(w)
            det = a*c-b*b
            s = clamp((b*e-c*d)/det) if det > 1e-7*a*c else 0.
            t = clamp((b*s+e)/c)
            s = clamp((b*t-d)/a)
            gap = (w+s*u-t*v).length
            if gap >= diameter:
                continue
            along = abs((lengths[i]+s*u.length)-(lengths[j]+t*v.length))
            # Exclude nearby sections of a continuous bend.
            if min(along, lengths[-1]-along) > tau*radius/2:
                return dict(spans=[j, i], distance=gap, diameter=diameter)
        active.append((hi, i))


def sweep(spec, data):
    """Parallel transport avoids arbitrary section flips at inflections."""
    path = list(map(Vector, spec["path"]))
    loop = spec.get("loop", False)

    def edges(points):
        return zip(points, points[1:] + (points[:1] if loop else []))

    for _ in range(spec.get("smooth", 0)):
        corners = [a.lerp(b, u) for a, b in edges(path) for u in (.25, .75)]
        path = corners if loop else [path[0]] + corners + [path[-1]]
    delta = [b-a for a, b in edges(path)]
    if any(v.length < 1e-7 for v in delta):
        raise ValueError(f'{spec["id"]} has collapsed path segments')
    lengths = [0.]
    for v in delta:
        lengths.append(lengths[-1]+v.length)
    directions = [v.normalized() for v in delta]
    tangent = [(a+b).normalized() for a, b in zip(directions, directions[1:])]
    if loop:
        tangent.insert(0, (directions[-1]+directions[0]).normalized())
    else:
        tangent = [directions[0]] + tangent + [directions[-1]]
    if any(t.length < .99 for t in tangent):
        raise ValueError(f'{spec["id"]} has a singular tangent')
    profile = spec.get("profile") or circle(spec.get("segments", 16), spec.get("radius", .05))
    seed = Vector(spec.get("up", (0, 0, 1))).normalized()
    if abs(seed.dot(tangent[0])) > .99999:
        seed = min(map(Vector, [(1, 0, 0), (0, 1, 0)]), key=lambda v: abs(v.dot(tangent[0])))
    x_axis = (seed - seed.dot(tangent[0])*tangent[0]).normalized()
    # On a space curve a transported section can return rotated about
    # its tangent. Distribute this residual angle by arc length, including
    # the last span, instead of hiding a sudden twist at the weld.
    axes, max_turn = [x_axis], 0
    for prev, t in edges(tangent):
        if prev.dot(t) < -.999:
            raise ValueError(f'{spec["id"]} has a singular sweep, reduce the bend')
        x_axis = prev.rotation_difference(t) @ x_axis
        axes.append((x_axis - x_axis.dot(t)*t).normalized())
        x_axis = axes[-1]
        max_turn = max(max_turn, acos(max(-1., min(1., prev.dot(t)))))
    correction = 0.
    if loop:
        correction = atan2(tangent[0].dot(axes[-1].cross(axes[0])), axes[-1].dot(axes[0]))
    twist = radians(spec.get("twist", 0)) + correction
    if any(abs(twist)*v.length/lengths[-1] > tau/4+.0001 for v in delta):
        raise ValueError(f'{spec["id"]} needs closer path points for this twist')
    sections = []
    for i, (origin, t) in enumerate(zip(path, tangent)):
        u = lengths[i]/lengths[-1]
        scale = 1+u*(spec.get("endScale", 1)-1)
        x = Quaternion(t, twist*u) @ axes[i]
        y = t.cross(x)
        sections.append([origin+(a*x+b*y)*scale for a, b in profile])
    for (lower, upper), direction in zip(edges(sections), directions):
        if any((b-a).dot(direction) <= 0 for a, b in zip(lower, upper)):
            raise ValueError(f'{spec["id"]} sweep folds, reduce radius or open the bend')
    loft(data, sections, smooth="profile" not in spec, loop=loop)
    report = dict(pathLength=lengths[-1], rings=len(path), maxTurnDegrees=max_turn*360/tau,
                  start=list(path[0]), end=list(path[0] if loop else path[-1]))
    if spec.get("wavePath"):
        report["wavePath"] = [list(v) for v in path]
    if loop:
        risk = loop_clearance(path, delta, lengths, max((a*a+b*b)**.5 for a, b in profile))
        if risk:
            report["nearOverlap"] = risk
        end_axis = Quaternion(tangent[0], twist) @ axes[-1]
        report.update(loop=True, correctionDegrees=correction*360/tau,
                      seamAxisError=(end_axis-axes[0]).length)
    return report


def solid(data, spec):
    shape = spec["shape"]
    if shape == "extrude":
        h = spec.get("depth", .1)/2
        loft(data, [[(x, y, z) for x, y in spec["profile"]] for z in (-h, h)])
    elif shape == "lathe":
        n = spec.get("segments", 32)
        loft(data, [[(x, y, z) for x, y in circle(n, r)] if r else [(0, 0, z)]
                    for r, z in spec["profile"]])
    elif shape == "sweep":
        return sweep(spec, data)
    return {}


def finish(data, spec):
    """Bevel in real local units after sizing. Inspect the final BMesh."""
    bm = bmesh.new()
    try:
        bm.from_mesh(data)
        bm.normal_update()
        if "bevel" in spec:
            edges = [e for e in bm.edges if e.is_manifold and e.calc_face_angle() > radians(20)]
            segments = spec.get("bevelSegments", 3)
            if not edges:
                raise ValueError(f'{spec["id"]} has no sharp edges for this bevel')
            if len(edges)*segments**2 > 50000:
                raise ValueError(f'{spec["id"]} reduce bevel resolution')
            bmesh.ops.bevel(bm, geom=edges, offset=spec["bevel"], segments=segments,
                            affect="EDGES", profile=.5, clamp_overlap=True, loop_slide=True)
            bm.normal_update()
            bm.to_mesh(data)
            data.update()
        closed = all(e.is_contiguous for e in bm.edges)
        volume = bm.calc_volume(signed=True) if closed else None
        if spec["shape"] != "asset" and (not closed or volume <= 0 or any(f.calc_area() <= 0 for f in bm.faces)):
            raise ValueError(f'{spec["id"]} is not a closed outward-facing solid')
        return dict(closed=closed, volume=volume, area=sum(f.calc_area() for f in bm.faces))
    finally:
        bm.free()
