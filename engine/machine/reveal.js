// One RVP row per particle, right-handed XYZ (+Y up), 1..1,000,000 rows.
// axis: nonzero XYZ direction, default [0,1,0], sweep from min to max.
// thickness: moving band width (0,3600], default 35% of the longest side.
// dispersion: initial scatter radius [0,3600], default 40% of that side.
// Lengths use the cloud's units (metres for SI, local units for designCloud).
// A singleton uses a unit side. seed: unsigned 32-bit integer, default 1.
// progress: [0,1]. Each call returns an independent snapshot, no per-row
// allocation. Only XYZ move. Intermediate coordinates stay in RVP ±900.
const finite = Number.isFinite
const bound = x => Math.min(900, Math.max(-900, x))
const smooth = t => t * t * (3 - 2 * t)

function check(ok, message) {
  if (!ok) throw new RangeError('compileReveal: ' + message)
}

function validate(options) {
  check(options && typeof options === 'object' && !Array.isArray(options) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(options)), 'options must be a JSON object')
  for (const key of Reflect.ownKeys(options)) {
    const d = Object.getOwnPropertyDescriptor(options, key)
    check(['axis','thickness','dispersion','seed'].includes(key) && d.enumerable && d.value !== undefined,
      'invalid option ' + String(key))
  }
  const {axis = [0,1,0], seed = 1} = options
  check(Array.isArray(axis) && Object.getPrototypeOf(axis) === Array.prototype &&
    axis.length === 3 && Reflect.ownKeys(axis).length === 4 &&
    [0,1,2].every(k => {
      const d = Object.getOwnPropertyDescriptor(axis, k)
      return d?.enumerable && finite(d.value)
    }), 'axis needs three finite numbers')
  check(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'seed must be uint32')
  // Normalize in two steps even for subnormal or very large directions.
  const scale = Math.max(Math.abs(axis[0]), Math.abs(axis[1]), Math.abs(axis[2]))
  check(scale > 0, 'axis cannot be zero')
  const x = axis[0]/scale, y = axis[1]/scale, z = axis[2]/scale
  const norm = Math.hypot(x,y,z)
  return [x/norm, y/norm, z/norm]
}

export function compileReveal(cloud, options = {}) {
  const [x,y,z] = validate(options)
  check(cloud instanceof Float32Array && cloud.length > 0 &&
    cloud.length % 12 === 0 && cloud.length <= 12_000_000, 'expected Float32Array with 1..1000000 rows of 12 floats')
  const rest = new Float32Array(cloud)
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  for (let i = 0; i < rest.length; i += 12) {
    for (let k = 0; k < 12; k++) check(finite(rest[i+k]), 'cloud must contain finite values')
    const a = rest[i], b = rest[i+1], c = rest[i+2]
    check(Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) <= 900, 'XYZ outside RVP ±900')
    x0 = Math.min(x0,a); x1 = Math.max(x1,a)
    y0 = Math.min(y0,b); y1 = Math.max(y1,b)
    z0 = Math.min(z0,c); z1 = Math.max(z1,c)
  }
  const cx = (x0+x1)/2, cy = (y0+y1)/2, cz = (z0+z1)/2
  const side = Math.max(x1-x0,y1-y0,z1-z0) || 1
  const {thickness = .35*side, dispersion = .4*side, seed = 1} = options
  check(finite(thickness) && thickness > 0 && thickness <= 3600, 'thickness must be in (0,3600]')
  check(finite(dispersion) && dispersion >= 0 && dispersion <= 3600, 'dispersion must be in [0,3600]')

  // Orthonormal frame U,V perpendicular to the sweep. V = axis × U.
  const h = Math.hypot(x,y)
  const ux = h ? -y/h : 1, uy = h ? x/h : 0
  const vx = -z*uy, vy = z*ux, vz = x*uy-y*ux
  let state = seed
  function random() {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
  // Precompute isotropic scatter and the two concentric tracks in the UV plane.
  const path = new Float32Array(rest.length / 12 * 5)
  let low = Infinity, high = -Infinity, radius = 0
  for (let i = 0, j = 0; i < rest.length; i += 12, j += 5) {
    const a = rest[i]-cx, b = rest[i+1]-cy, c = rest[i+2]-cz
    const s = a*x+b*y+c*z
    low = Math.min(low,s); high = Math.max(high,s)
    radius = Math.max(radius, Math.hypot(a*ux+b*uy, a*vx+b*vy+c*vz))
    const angle = random()*2*Math.PI, pole = 2*random()-1
    const r = dispersion*(.5+.5*random()), xy = r*Math.sqrt(1-pole*pole)
    path[j] = bound(rest[i]+xy*Math.cos(angle))
    path[j+1] = bound(rest[i+1]+xy*Math.sin(angle))
    path[j+2] = bound(rest[i+2]+r*pole)
    const phase = random()*2*Math.PI, ring = random() < .5 ? 1 : .82
    path[j+3] = ring*Math.cos(phase)
    path[j+4] = ring*Math.sin(phase)
  }
  radius += .3*dispersion

  return function reveal(progress) {
    check(finite(progress) && progress >= 0 && progress <= 1, 'progress must be in [0,1]')
    const out = new Float32Array(rest)
    if (progress === 1) return out
    const front = low + progress*(high-low+thickness) - thickness/2
    const cos = radius*Math.cos(2*Math.PI*progress), sin = radius*Math.sin(2*Math.PI*progress)
    for (let i = 0, j = 0; i < rest.length; i += 12, j += 5) {
      const s = (rest[i]-cx)*x+(rest[i+1]-cy)*y+(rest[i+2]-cz)*z
      const t = progress === 0 ? 0 : .5 + (front-s)/thickness
      if (t >= 1) continue
      if (t <= 0) {
        out[i] = path[j]; out[i+1] = path[j+1]; out[i+2] = path[j+2]
        continue
      }
      // Smoothly capture, travel with the rings, then settle on the surface.
      const u = cos*path[j+3]-sin*path[j+4], v = sin*path[j+3]+cos*path[j+4]
      const loose = smooth(Math.max(0,1-2.5*t)), fixed = smooth(Math.max(0,2.5*t-1.5))
      const weight = 1-loose-fixed
      out[i] = loose*path[j] + weight*bound(cx+front*x+u*ux+v*vx) + fixed*rest[i]
      out[i+1] = loose*path[j+1] + weight*bound(cy+front*y+u*uy+v*vy) + fixed*rest[i+1]
      out[i+2] = loose*path[j+2] + weight*bound(cz+front*z+v*vz) + fixed*rest[i+2]
    }
    return out
  }
}
