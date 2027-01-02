// Right-handed XYZ, +Y up. Distances in metres, yaw in radians about +Y.
// Clearance and spacing apply to anchors in XZ, independently of terrain height.
const INSTANCES = 10_000, POINTS = 1_000_000, EXTENT = 1e6
const finite = Number.isFinite
function check(ok, message) {
  if (!ok) throw new RangeError('habitat: ' + message)
}

function data(o, key) {
  const d = Object.getOwnPropertyDescriptor(o, key)
  return d?.enumerable && Object.hasOwn(d, 'value')
}

function record(o, keys, label) {
  check(o && typeof o === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(o)),
    label + ' must be a JSON object')
  for (const k of Reflect.ownKeys(o))
    check(keys.includes(k) && data(o, k), label + ' unexpected field or accessor: ' + String(k))
}

function list(a, max, label) {
  check(Array.isArray(a) && Object.getPrototypeOf(a) === Array.prototype && a.length <= max &&
    Reflect.ownKeys(a).length === a.length + 1, label + ' must be a JSON array, max length ' + max)
  for (let i=0; i<a.length; i++) check(data(a, i), label + ' must contain only dense data')
}

function coordinates(v, n, label) {
  list(v, n, label)
  check(v.length === n && v.every(x => finite(x) && Math.abs(x) <= EXTENT),
    label + ' needs ' + n + ' coordinates within ±1000000 m')
}

function identity(id) {
  return Number.isSafeInteger(id) || (typeof id === 'string' && id.length <= 128 &&
    id.trim().length > 0 && !/[\x00-\x1f\x7f]/.test(id))
}

// Local seeded state. Neither Math.random nor the number of requested instances
// affects an existing prefix of a successful run.
function generator(seed) {
  check(identity(seed), 'seed must be a safe integer or printable string of 1..128 characters')
  let state = 2166136261
  const key = JSON.stringify(seed)
  for (let i=0; i<key.length; i++) state = Math.imul(state ^ key.charCodeAt(i), 16777619)
  return () => {
    state = (state + 0x9e3779b9) | 0
    let x = Math.imul(state ^ (state >>> 16), 0x21f0aaad)
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296
  }
}

function corridor(path, clearance) {
  list(path, 256, 'path')
  check(path.length !== 1, 'path must be empty or a polyline of at least two [x,z] points')
  for (const p of path) coordinates(p, 2, 'path vertex')
  const segments = path.slice(1).map(([x,z], i) => {
    const [a,b] = path[i], dx = x-a, dz = z-b
    return {a,b,dx,dz, length2:dx*dx + dz*dz}
  })
  return (x,z) => {
    for (const {a,b,dx,dz,length2} of segments) {
      const u = x-a, v = z-b
      const t = length2 ? Math.min(1, Math.max(0, (u*dx + v*dz)/length2)) : 0
      if ((u-t*dx)**2 + (v-t*dz)**2 < clearance*clearance) return true
    }
    return false
  }
}

export function compileHabitat(spec) {
  record(spec, ['seed','count','bounds','path','clearance','spacing'], 'spec')
  const {seed,count,bounds,path=[],clearance=0,spacing} = spec
  const random = generator(seed)
  check(Number.isInteger(count) && count >= 0 && count <= INSTANCES, 'count must be an integer in 0..10000')
  coordinates(bounds, 4, 'bounds')
  const [xmin,zmin,xmax,zmax] = bounds
  check(xmin < xmax && zmin < zmax, 'bounds require xmin < xmax and zmin < zmax')
  check(finite(clearance) && clearance >= 0 && clearance <= 3e6, 'clearance must be in 0..3000000 m')
  check(finite(spacing) && spacing >= 1e-6 && spacing <= 3e6, 'spacing must be in 0.000001..3000000 m')
  const excluded = corridor(path, clearance)
  const cells = new Map(), out = []
  const phase = random()*2*Math.PI
  // Smooth seeded relief, amplitude at most 1.65 m.
  const elevation = (x,z) => 1.2*Math.sin(.09*x + phase)*Math.cos(.13*z) + .45*Math.sin(.23*z - .12*x + phase)
  const attempts = Math.min(250000, Math.max(512, 64*count), Math.floor(12e6 / Math.max(1,path.length-1)))
  candidate: for (let n=0; n<attempts && out.length<count; n++) {
    const x = xmin + (xmax-xmin)*random(), z = zmin + (zmax-zmin)*random()
    if (excluded(x,z)) continue
    const ix = Math.floor(x/spacing), iz = Math.floor(z/spacing)
    for (let i=ix-1; i<=ix+1; i++) for (let j=iz-1; j<=iz+1; j++) {
      const bucket = cells.get(i + ',' + j)
      if (bucket) for (const p of bucket)
        if ((x-p[0])**2 + (z-p[2])**2 < spacing*spacing) continue candidate
    }
    const position = [x,elevation(x,z),z]
    const key = ix + ',' + iz
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(position)
    out.push({id:'habitat-' + out.length, position, yaw:random()*2*Math.PI, scale:.8 + .4*random()})
  }
  check(out.length === count, 'placed ' + out.length + '/' + count + ' within attempt limit, check bounds, spacing and clearance')
  return out
}

// Local Vision XYZ in metres. Uniform dimensionless scale, then yaw and translation.
// Each copy reserves maxPart+1 IDs, preserving the original IDs in copy zero.
export function instantiateHabitat(model, instances, options = {}) {
  record(options, ['maxPoints'], 'options')
  const {maxPoints=POINTS} = options
  check(Number.isInteger(maxPoints) && maxPoints >= 1 && maxPoints <= POINTS,
    'maxPoints must be an integer in 1..1000000')
  check(model instanceof Float32Array && Object.getPrototypeOf(model) === Float32Array.prototype &&
    !Object.hasOwn(model,'length') && model.length > 0 && model.length % 12 === 0,
    'model must be a non-empty Float32Array of 12 values per point')
  list(instances, INSTANCES, 'instances')
  const rows = model.length / 12
  check(rows <= POINTS && rows * instances.length <= maxPoints, 'point budget exceeded (maxPoints)')
  const seen = new Set()
  for (const inst of instances) {
    record(inst, ['id','position','yaw','scale'], 'instance')
    check(identity(inst.id) && !seen.has(inst.id), 'instance id must be valid and unique')
    seen.add(inst.id)
    coordinates(inst.position, 3, 'position')
    check(finite(inst.yaw) && finite(inst.scale) && inst.scale > 0, 'finite yaw (rad) and positive finite scale required')
  }
  let stride = 0
  for (let i=0; i<model.length; i+=12) {
    for (let j=0; j<3; j++) check(Math.abs(model[i+j]) <= 900, 'model XYZ outside ±900 m')
    const n2 = model[i+4]**2 + model[i+5]**2 + model[i+6]**2
    check(n2 > .98 && n2 < 1.02, 'model requires unit normals')
    for (const j of [3,7,8,9,10]) check(model[i+j] >= 0 && model[i+j] <= 1, 'light, metal and RGB must be in 0..1')
    const part = model[i+11]
    check(Number.isInteger(part) && part >= 0 && part <= 0xffffff, 'part id must be an unsigned 24-bit integer')
    stride = Math.max(stride, part+1)
  }
  check(stride * instances.length <= 0x1000000, 'part id exceeds 24 bits across copies')
  const out = new Float32Array(model.length * instances.length)
  for (let k=0; k<instances.length; k++) {
    const {position:[x,y,z],yaw,scale} = instances[k]
    const c = Math.cos(yaw), s = Math.sin(yaw)
    const offset = k*model.length
    out.set(model, offset)
    for (let i=0; i<model.length; i+=12) {
      const j = offset+i
      out[j] = x + scale*(c*model[i] + s*model[i+2])
      out[j+1] = y + scale*model[i+1]
      out[j+2] = z + scale*(c*model[i+2] - s*model[i])
      check(Math.max(Math.abs(out[j]),Math.abs(out[j+1]),Math.abs(out[j+2])) <= 900, 'transformed XYZ outside ±900 m')
      out[j+4] = c*model[i+4] + s*model[i+6]
      out[j+6] = c*model[i+6] - s*model[i+4]
      out[j+11] += k*stride
    }
  }
  return out
}
