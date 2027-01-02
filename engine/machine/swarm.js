// Nonrelativistic Boris step, right-handed XYZ (+Y up). SI: position m,
// velocity m/s, mass kg (>0), charge C, dt s (>0), gravity m/s², E V/m, B T.
// External fields only. For phase accuracy resolve |q| |B| dt / m << 1.
const MAX_PARTICLES = 100_000
const PARTICLE = ['id', 'position', 'velocity', 'mass', 'charge']
const FIELD = ['E', 'B']

function fail(message) {
  throw new TypeError('swarm: ' + message)
}

function data(obj, key) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  return d?.enumerable && Object.hasOwn(d, 'value')
}

function record(obj, fields, name) {
  if (!obj || typeof obj !== 'object' ||
      (Object.getPrototypeOf(obj) !== Object.prototype && Object.getPrototypeOf(obj) !== null) ||
      Reflect.ownKeys(obj).length !== fields.length || !fields.every(k => data(obj, k))) {
    fail(name + ' must contain exactly these JSON fields: ' + fields.join(', '))
  }
}

function array(a, n) {
  if (!Array.isArray(a) || Object.getPrototypeOf(a) !== Array.prototype ||
      a.length !== n || Reflect.ownKeys(a).length !== n + 1) return false
  for (let i = 0; i < n; i++) if (!data(a, i)) return false
  return true
}

function finite(v, name) {
  if (!Number.isFinite(v[0]) || !Number.isFinite(v[1]) || !Number.isFinite(v[2]))
    throw new RangeError('swarm: ' + name + ' requires three finite numbers')
  return v
}

function vector(v, name) {
  if (!array(v, 3)) fail(name + ' must be a JSON array [x,y,z]')
  return finite(v, name)
}

function particle(p) {
  record(p, PARTICLE, 'particle')
  if (typeof p.id !== 'string' || !p.id.trim()) fail('id must be a non-empty string')
  vector(p.position, 'position (m)')
  vector(p.velocity, 'velocity (m/s)')
  if (!Number.isFinite(p.mass) || p.mass <= 0) fail('mass must be positive and finite (kg)')
  if (!Number.isFinite(p.charge)) fail('charge must be finite (C)')
}

function parameters(dt, sample, gravity) {
  if (!Number.isFinite(dt) || dt <= 0 || dt / 2 === 0) fail('dt must have a positive finite half-step (s)')
  if (typeof sample !== 'function') fail('sample(position) must be a function')
  vector(gravity, 'gravity (m/s²)')
}

const drift = (x, v, h) => [x[0] + h*v[0], x[1] + h*v[1], x[2] + h*v[2]]

// Keep the ordinary path cheap. If q/m or qh/m would overflow or lose
// precision in the subnormal range, combine exponents before rounding.
const MIN_NORMAL = 2 ** -1022
const exponent = n => Math.min(1023, Math.floor(Math.log2(Math.abs(n))))

function fieldMultiplier(q, m, h) {
  if (q === 0) return () => 0
  const ratio = q / m, factor = ratio * h
  if (Math.abs(ratio) >= MIN_NORMAL && Math.abs(factor) >= MIN_NORMAL && Number.isFinite(factor))
    return field => factor * field

  const eq = exponent(q), em = exponent(m), eh = exponent(h)
  const mantissa = (q / 2**eq) * (h / 2**eh) / (m / 2**em)
  return field => {
    if (field === 0) return 0
    const ef = exponent(field)
    const power = eq + eh - em + ef
    const bounded = Math.min(1023, Math.max(-1022, power))
    return mantissa * (field / 2**ef) * 2**(power - bounded) * 2**bounded
  }
}

function step({id, position, velocity, mass, charge}, h, sample, g) {
  const mid = finite(drift(position, velocity, h), 'midpoint (m)')
  const fields = sample(mid.slice())
  record(fields, FIELD, 'sample(position)')
  const E = vector(fields.E, 'E (V/m)')
  const B = vector(fields.B, 'B (T)')
  const multiply = fieldMultiplier(charge, mass, h)
  const kick = [multiply(E[0]) + h*g[0], multiply(E[1]) + h*g[1], multiply(E[2]) + h*g[2]]
  const [u,v,w] = finite(drift(velocity, kick, 1), 'half-step velocity (m/s)')

  // Scale both terms of the Boris rotation together to avoid squaring huge t.
  // For large t = (qh/m) B use its direction directly, even if |t| overflows.
  const peak = Math.max(Math.abs(B[0]), Math.abs(B[1]), Math.abs(B[2]))
  const magnitude = Math.abs(multiply(peak))
  const k = magnitude > 1 ? 1 / magnitude : 1
  const component = magnitude > 1 ? b => (b / peak) * Math.sign(charge) : multiply
  const x = component(B[0]), y = component(B[1]), z = component(B[2])
  const s = 2 / (k*k + x*x + y*y + z*z)
  const a = u*k + (v*z - w*y)
  const b = v*k + (w*x - u*z)
  const c = w*k + (u*y - v*x)
  const next = finite([
    u + s*(b*z - c*y) + kick[0],
    v + s*(c*x - a*z) + kick[1],
    w + s*(a*y - b*x) + kick[2]
  ], 'final velocity (m/s)')
  return {id, position: finite(drift(mid, next, h), 'final position (m)'), velocity: next, mass, charge}
}

export function advanceParticle(p, dt, sample, gravity = [0,0,0]) {
  parameters(dt, sample, gravity)
  particle(p)
  return step(p, dt / 2, sample, gravity)
}

// Preserve input order. Validate the entire batch before sampling any fields.
export function advanceSwarm(particles, dt, sample, gravity = [0,0,0]) {
  parameters(dt, sample, gravity)
  if (!Array.isArray(particles) || particles.length > MAX_PARTICLES || !array(particles, particles.length))
    fail('particles must be a dense JSON array of at most ' + MAX_PARTICLES + ' entries')
  for (const p of particles) particle(p)
  return particles.map(p => step(p, dt / 2, sample, gravity))
}
