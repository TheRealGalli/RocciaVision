// Analytic intersections for a normalized roccia.solids/1 scene.
// All queries are synchronous. Each world owns its traversal and root scratch.
const INF = Infinity
const EPS = 64 * Number.EPSILON
const norm = (x, y, z) => Math.sqrt(x*x + y*y + z*z)
const clamp = (x, extent) => Math.max(-extent, Math.min(extent, x))

// World-to-local: transpose of Rz Ry Rx. Do not retain references to the scene.
export function prepare({shape, center, size, rotation = [0,0,0], round = 0}, index) {
  const [x,y,z] = rotation.map(a => (a % 360) * (Math.PI/180))
  const sx = Math.sin(x), sy = Math.sin(y), sz = Math.sin(z)
  const cx = Math.cos(x), cy = Math.cos(y), cz = Math.cos(z)
  const m = [cz*cy, sz*cy, -sy,
    cz*sy*sx - sz*cx, sz*sy*sx + cz*cx, cy*sx,
    cz*sy*cx + sz*sx, sz*sy*cx - cz*sx, cy*cx]
  const [a,b,c] = size.map(v => v/2)
  // A bevel below the precision of the local half extents has no
  // representable core plane. Treat it as a sharp edge.
  const r = shape === 'capsule' ? a : shape === 'box' && round > EPS*Math.max(a,b,c) ? round : 0
  const lo = [], hi = []
  for (let k=0; k<3; k++) {
    const u = Math.abs(m[k]), v = Math.abs(m[k+3]), w = Math.abs(m[k+6])
    let half
    switch (shape) {
      case 'sphere': half = norm(a*u, b*v, c*w); break
      case 'cylinder': half = norm(a*u, 0, c*w) + b*v; break
      case 'torus': half = (a-b) * norm(u, 0, w) + b; break
      case 'capsule':
      case 'box': half = (a-r)*u + (b-r)*v + (c-r)*w + r; break
      default: throw new Error('Unsupported solid: ' + shape)
    }
    const pad = EPS * (Math.abs(center[k]) + a + b + c)
    lo[k] = center[k] - half - pad
    hi[k] = center[k] + half + pad
  }
  return {shape, index, center: [...center], m, a,b,c,r, lo,hi}
}

// Flat balanced BVH. Split the largest centroid range and visit its near child
// first. A leaf still tests individual bounds before running the exact solver.
function hierarchy(items, nodes, start, end) {
  const lo = [INF,INF,INF], hi = [-INF,-INF,-INF]
  const min = [INF,INF,INF], max = [-INF,-INF,-INF]
  for (let i=start; i<end; i++) {
    const item = items[i]
    for (let k=0; k<3; k++) {
      lo[k] = Math.min(lo[k], item.lo[k])
      hi[k] = Math.max(hi[k], item.hi[k])
      min[k] = Math.min(min[k], item.center[k])
      max[k] = Math.max(max[k], item.center[k])
    }
  }
  const node = {lo,hi,start,end, axis:-1, left:-1, right:-1}
  const index = nodes.push(node)-1
  if (end-start > 3) {
    let axis = 0
    for (let k=1; k<3; k++) if (max[k]-min[k] > max[axis]-min[axis]) axis = k
    node.axis = axis
    const sorted = items.slice(start,end).sort((a,b) => a.center[axis]-b.center[axis])
    for (let i=start; i<end; i++) items[i] = sorted[i-start]
    const mid = (start+end) >>> 1
    node.left = hierarchy(items, nodes, start, mid)
    node.right = hierarchy(items, nodes, mid, end)
  }
  return index
}

function crosses(bounds, o, d, from, to) {
  const lo = bounds.lo, hi = bounds.hi
  for (let k=0; k<3; k++) {
    if (d[k] === 0) {
      if (o[k] < lo[k] || o[k] > hi[k]) return false
    } else {
      const t0 = (lo[k]-o[k])/d[k], t1 = (hi[k]-o[k])/d[k]
      from = Math.max(from, Math.min(t0,t1))
      to = Math.min(to, Math.max(t0,t1))
      if (from > to) return false
    }
  }
  return true
}

// Compute a chord from the perpendicular distance. This avoids subtracting
// large, nearly equal terms in the discriminant of a distant sphere.
function ellipsoid(x,y,z, u,v,w, from,to) {
  const a = u*u + v*v + w*w
  const t = -(x*u + y*v + z*w) / a
  const px = x+t*u, py = y+t*v, pz = z+t*w
  const h = 1 - (px*px + py*py + pz*pz)
  if (h < -EPS) return INF
  const dt = Math.sqrt(Math.max(0,h)/a)
  const first = t-dt >= from ? t-dt : t+dt
  return first >= from && first <= to ? first : INF
}

function cylinder(x,y,z, u,v,w, b,from,to,scratch) {
  // Intersect the lateral surface inside the finite Y slab, and the two
  // planar disks explicitly. The axial ray has no lateral roots.
  // Carry the actual face through the traversal. Subtracting a distant
  // world centre from the hit position can lose the cap plane by many ulps.
  let t = INF
  scratch[0] = 0
  if (v !== 0) {
    const near = ((v>0 ? -b : b) - y)/v
    const far = ((v>0 ? b : -b) - y)/v
    if (near > to || far < from) return INF
    const cap = near >= from ? near : far
    if (cap <= to && (x+u*cap)**2 + (z+w*cap)**2 <= 1 + EPS) {
      t = cap
      scratch[0] = near >= from ? -Math.sign(v) : Math.sign(v)
    }
    from = Math.max(from, near)
    to = Math.min(to, far)
  } else if (Math.abs(y) > b) return INF
  if (u*u + w*w > 0) {
    const side = ellipsoid(x,0,z, u,0,w, from,to)
    if (side < t) { t = side; scratch[0] = 0 }
  }
  return t
}

// A filleted box is the radius-r offset of a smaller box. The active set of
// clamped coordinates changes only at the six core planes. On each interval
// the squared distance to the core is quadratic, even for an edge or corner.
// A capsule uses the same solver with a line segment as the core.
function box(o,d, obj, from,to, cuts) {
  const {a,b,c,r} = obj
  let enter = -INF, exit = INF, n = 0
  for (let k=0; k<3; k++) {
    const h = k === 0 ? a : k === 1 ? b : c
    if (d[k] === 0) {
      if (Math.abs(o[k]) > h) return INF
    } else {
      const t0 = (-h-o[k])/d[k], t1 = (h-o[k])/d[k]
      enter = Math.max(enter,Math.min(t0,t1))
      exit = Math.min(exit,Math.max(t0,t1))
      if (exit < enter || exit < from || enter > to) return INF
    }
  }
  if (!r) {
    const hit = enter >= from ? enter : exit
    return hit <= to ? hit : INF
  }
  from = Math.max(from,enter)
  to = Math.min(to,exit)
  for (let k=0; k<3; k++) {
    const h = (k === 0 ? a : k === 1 ? b : c) - r
    if (!d[k] || !h) continue
    for (let sign=-1; sign<=1; sign+=2) {
      const t = (sign*h-o[k])/d[k]
      if (t <= from || t >= to) continue
      let j = n++
      while (j > 0 && cuts[j-1] > t) { cuts[j] = cuts[j-1]; j-- }
      cuts[j] = t
    }
  }
  cuts[n] = to
  for (let i=0; i<=n; i++) {
    const end = cuts[i], mid = (from+end)/2
    let A = 0, B = 0, C = -r*r
    for (let k=0; k<3; k++) {
      const h = (k === 0 ? a : k === 1 ? b : c) - r
      const x = o[k] + d[k]*mid
      if (h && Math.abs(x) <= h) continue
      const s = x - (x < 0 ? -h : h)
      A += d[k]*d[k]
      B += s*d[k]
      C += s*s
    }
    if (A > 0) {
      const disc = B*B - A*C
      if (disc >= -EPS * (B*B + A*(Math.abs(C)+r*r))) {
        const half = Math.sqrt(Math.max(0,disc))
        const t0 = mid + (-B-half)/A, t1 = mid + (-B+half)/A
        // At a flat face the exact root may coincide with the enclosing slab.
        const tol = EPS * (Math.abs(mid)+a+b+c)
        const t = t0 >= from-tol ? t0 : t1
        if (t >= from-tol && t <= end+tol) return Math.max(from,Math.min(t,end))
      }
    }
    from = end
  }
  return INF
}

// Stationary points of the monic depressed quartic. Solve s³ + p*s + q.
// For three real roots the phase lies in [0,pi/3], hence the fixed order.
function stationary(p,q,roots) {
  const b = -q/2, a = -p/3, delta = b*b - a*a*a
  if (a > 0 && delta <= 0) {
    const radius = Math.sqrt(a)
    const phase = Math.acos(clamp(b/(a*radius),1))/3
    roots[0] = 2*radius*Math.cos(phase+2*Math.PI/3)
    roots[1] = 2*radius*Math.cos(phase-2*Math.PI/3)
    roots[2] = 2*radius*Math.cos(phase)
    return 3
  }
  const u = Math.cbrt(b + (b < 0 ? -1 : 1)*Math.sqrt(Math.max(0,delta)))
  roots[0] = u === 0 ? 0 : u + a/u
  return 1
}

function tube(s,x,y,z,u,v,w,R,r) {
  const X = x+s*u, Y = y+s*v, Z = z+s*w
  const gap = Math.sqrt(X*X + Z*Z) - R
  return gap*gap + Y*Y - r*r
}

// Restrict Newton's method to a bracket with exactly one crossing. Bisection
// keeps it bounded even when the radial derivative is singular on the axis.
function crossing(lo,hi,inside,x,y,z,u,v,w,R,r) {
  let s = (lo+hi)/2
  for (let i=0; i<56; i++) {
    const X = x+s*u, Y = y+s*v, Z = z+s*w
    const rho = Math.sqrt(X*X + Z*Z)
    const gap = rho - R, f = gap*gap + Y*Y - r*r
    if (f === 0 || hi-lo <= EPS) break
    if ((f < 0) === inside) lo = s
    else hi = s
    const slope = 2*(Y*v + gap*(X*u+Z*w)/rho)
    const next = s - f/slope
    if (Math.abs(next-s) <= EPS) break
    s = next > lo && next < hi && (i < 10 || i%2) ? next : (lo+hi)/2
  }
  return s
}

// Normalize lengths by the outer radius and shift to the closest point on
// the line. The torus equation then has no cubic term. Its critical points
// partition the line into intervals with at most one crossing. Test the
// unsquared tube distance at their ends to preserve inner and tangent roots.
function torus(o,d,outer,tubeRadius,from,to,roots) {
  const length = norm(d[0],d[1],d[2])
  const u = d[0]/length, v = d[1]/length, w = d[2]/length
  const center = -(o[0]*u + o[1]*v + o[2]*w)
  const x = (o[0]+center*u)/outer, y = (o[1]+center*v)/outer, z = (o[2]+center*w)/outer
  const r = tubeRadius/outer, R = 1-r, dist2 = x*x+y*y+z*z
  if (dist2 > 1+EPS) return INF
  const bound = Math.sqrt(Math.max(0,1-dist2))
  let lo = Math.max(-bound,(from*length-center)/outer)
  let hi = Math.min(bound,(to*length-center)/outer)
  if (v !== 0) {
    const a = (-r-y)/v, b = (r-y)/v
    lo = Math.max(lo,Math.min(a,b))
    hi = Math.min(hi,Math.max(a,b))
  } else if (Math.abs(y) > r+EPS) return INF
  if (lo > hi + EPS) return INF
  const count = stationary(dist2 + R*R - r*r - 2*R*R*(u*u+w*w), 2*R*R*y*v,roots)
  roots[count] = hi
  let value = tube(lo,x,y,z,u,v,w,R,r)
  let root = INF
  if (Math.abs(value) <= EPS*r) root = lo
  else for (let i=0; i<=count; i++) {
    const end = roots[i]
    if (end <= lo || end > hi) continue
    const f = tube(end,x,y,z,u,v,w,R,r)
    if (Math.abs(f) <= EPS*r) { root = end; break }
    if ((value < 0) !== (f < 0)) {
      root = crossing(lo,end,value < 0,x,y,z,u,v,w,R,r)
      break
    }
    lo = end
    value = f
  }
  return root === INF ? INF : Math.max(from,Math.min(to,(center+root*outer)/length))
}

function transform(m, x,y,z, out) {
  out[0] = m[0]*x + m[1]*y + m[2]*z
  out[1] = m[3]*x + m[4]*y + m[5]*z
  out[2] = m[6]*x + m[7]*y + m[8]*z
}

function intersect(obj, origin,dir, from,to, o,d, scratch) {
  const {m,center,a,b,c} = obj
  transform(m, origin[0]-center[0],origin[1]-center[1],origin[2]-center[2],o)
  transform(m, dir[0],dir[1],dir[2],d)
  switch (obj.shape) {
    case 'sphere': return ellipsoid(o[0]/a,o[1]/b,o[2]/c,d[0]/a,d[1]/b,d[2]/c,from,to)
    case 'cylinder': return cylinder(o[0]/a,o[1],o[2]/c,d[0]/a,d[1],d[2]/c,b,from,to,scratch)
    case 'torus': return torus(o,d,a,b,from,to,scratch)
    default: return box(o,d,obj,from,to,scratch)
  }
}

function normalAt(obj,point,tmp,dir,cap) {
  const {m,center,a,b,c,r} = obj
  transform(m, point[0]-center[0],point[1]-center[1],point[2]-center[2],tmp)
  const x = tmp[0], y = tmp[1], z = tmp[2]
  let X = 0, Y = 0, Z = 0
  if (obj.shape === 'sphere') {
    X = x/(a*a); Y = y/(b*b); Z = z/(c*c)
  } else if (obj.shape === 'cylinder') {
    if (cap) Y = cap
    else { X = x/(a*a); Z = z/(c*c) }
  } else if (obj.shape === 'torus') {
    const rho = Math.sqrt(x*x+z*z)
    // An almost closed hole may round onto the axis in world coordinates.
    // The projected incident direction gives a stable radial limit there.
    if (rho === 0) {
      transform(m,dir[0],dir[1],dir[2],tmp)
      const horizontal = Math.sqrt(tmp[0]**2+tmp[2]**2)
      X = horizontal ? tmp[0]/horizontal : 1
      Z = horizontal ? tmp[2]/horizontal : 0
    } else {
      const k = 1 - (a-b) / rho
      X = k*x; Y = y; Z = k*z
    }
  } else if (r) {
    X = x-clamp(x,a-r); Y = y-clamp(y,b-r); Z = z-clamp(z,c-r)
  }
  if (X === 0 && Y === 0 && Z === 0) {
    const dx = a-Math.abs(x), dy = b-Math.abs(y), dz = c-Math.abs(z)
    // A sharp edge has multiple outward normals. Prefer the face the
    // ray actually crossed over a coplanar one, with stable X/Y/Z ties.
    transform(m,dir[0],dir[1],dir[2],tmp)
    const limit = Math.min(dx,dy,dz) + EPS*(a+b+c)
    const U = dx <= limit ? Math.abs(tmp[0]) : -1
    const V = dy <= limit ? Math.abs(tmp[1]) : -1
    const W = dz <= limit ? Math.abs(tmp[2]) : -1
    if (U >= V && U >= W) X = Math.sign(x)
    else if (V >= W) Y = Math.sign(y)
    else Z = Math.sign(z)
  }
  const k = 1/norm(X,Y,Z)
  return [k*(m[0]*X+m[3]*Y+m[6]*Z), k*(m[1]*X+m[4]*Y+m[7]*Z), k*(m[2]*X+m[5]*Y+m[8]*Z)]
}

export function buildWorld(objects) {
  const items = objects.map(prepare), nodes = []
  if (items.length) hierarchy(items,nodes,0,items.length)
  const stack = new Int32Array(nodes.length)
  const o = new Float64Array(3), d = new Float64Array(3), scratch = new Float64Array(7)
  function query(origin,dir,from,to,any) {
    if (!nodes.length || !(from <= to) || !Number.isFinite(from) ||
        !Number.isFinite(origin[0]+origin[1]+origin[2]) ||
        !Number.isFinite(dir[0]+dir[1]+dir[2]) || !(dir[0] || dir[1] || dir[2])) return null
    let best = null, depth = 1, cap = 0
    stack[0] = 0
    while (depth) {
      const node = nodes[stack[--depth]]
      if (!crosses(node,origin,dir,from,to)) continue
      if (node.axis !== -1) {
        const forward = dir[node.axis] >= 0
        stack[depth++] = forward ? node.right : node.left
        stack[depth++] = forward ? node.left : node.right
      } else {
        for (let i=node.start; i<node.end; i++) {
          const obj = items[i]
          if (node.end-node.start > 1 && !crosses(obj,origin,dir,from,to)) continue
          // Preserve closed endpoints through roundoff in the transformed
          // roots, e.g. a ray ending exactly on a non-unit ellipsoid.
          const near = from - EPS*(1 + Math.abs(from))
          const far = to + EPS*(1 + Math.abs(to))
          const root = intersect(obj,origin,dir,near,far,o,d,scratch)
          if (root === INF || !(root >= near && root <= far)) continue
          const t = Math.max(from,Math.min(to,root))
          if (any) return true
          if (t < to || !best || obj.index < best.index) {
            best = obj
            to = t
            cap = obj.shape === 'cylinder' ? scratch[0] : 0
          }
        }
      }
    }
    if (!best) return null
    const point = [origin[0]+to*dir[0],origin[1]+to*dir[1],origin[2]+to*dir[2]]
    return { t:to, point, normal:normalAt(best,point,o,dir,cap), index:best.index }
  }
  return {
    hit(origin,dir,tMin=1e-5,tMax=INF) { return query(origin,dir,tMin,tMax,false) },
    occluded(origin,dir,tMin=1e-5,tMax=INF) { return query(origin,dir,tMin,tMax,true) === true }
  }
}
