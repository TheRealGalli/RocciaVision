import {advanceParticle, advanceSwarm} from './swarm.js'

// Nonrelativistic, right-handed XYZ (+Y up). SI: m, m/s, kg, C, dt in s,
// E in V/m, B in T, gravity in m/s². Same centred Boris step as advanceSwarm.
// Limits per call bound CPU work, including the slower extreme-scale path.
const MIN_NORMAL = 2 ** -1022
const MAX_STEPS = 1_000_000
const MAX_UPDATES = 16_777_216
const MAX_FALLBACK = 100_000

function coefficients(mass, charge, h, {E,B}, g) {
  const ratio = charge / mass, factor = ratio * h
  // Leave exponent balancing to swarm.js if either intermediate loses range.
  if (charge !== 0 && (Math.abs(ratio) < MIN_NORMAL ||
      Math.abs(factor) < MIN_NORMAL || !Number.isFinite(factor))) return null

  const multiply = charge === 0 ? () => 0 : value => factor * value
  const peak = Math.max(Math.abs(B[0]), Math.abs(B[1]), Math.abs(B[2]))
  const magnitude = Math.abs(multiply(peak))
  if (!Number.isFinite(magnitude)) return null
  const k = magnitude > 1 ? 1 / magnitude : 1
  const component = magnitude > 1 ? value => (value / peak) * Math.sign(charge) : multiply
  const x = component(B[0]), y = component(B[1]), z = component(B[2])
  return {
    x, y, z, k, s: 2 / (k*k + x*x + y*y + z*z),
    dx: multiply(E[0]) + h*g[0],
    dy: multiply(E[1]) + h*g[1],
    dz: multiply(E[2]) + h*g[2]
  }
}

// Keep one particle in scalar locals throughout the batch. No allocations or
// field callbacks in the ordinary inner loop. Preserve rounding order of Boris.
function integrate(src, dst, i, steps, h, {x,y,z,k,s,dx,dy,dz}) {
  let px = src[i], py = src[i+1], pz = src[i+2]
  let vx = src[i+3], vy = src[i+4], vz = src[i+5]
  for (let n=0; n<steps; n++) {
    px += h*vx
    py += h*vy
    pz += h*vz
    const u = vx + dx, v = vy + dy, w = vz + dz
    const a = u*k + (v*z - w*y)
    const b = v*k + (w*x - u*z)
    const c = w*k + (u*y - v*x)
    vx = u + s*(b*z - c*y) + dx
    vy = v + s*(c*x - a*z) + dy
    vz = w + s*(a*y - b*x) + dz
    px += h*vx
    py += h*vy
    pz += h*vz
  }
  if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz) ||
      !Number.isFinite(vx) || !Number.isFinite(vy) || !Number.isFinite(vz))
    throw new RangeError('uniformStepper: non-finite position or velocity for particle ' + i/6)
  dst[i] = px; dst[i+1] = py; dst[i+2] = pz
  dst[i+3] = vx; dst[i+4] = vy; dst[i+5] = vz
}

function store(buffer, index, particle) {
  buffer.set(particle.position, 6*index)
  buffer.set(particle.velocity, 6*index + 3)
}

// Returns advance(steps). advance(0) reads an independent snapshot. The
// validation step is a dry run: the public clock starts at t = 0.
export function uniformStepper(particles, dt, field, gravity = [0,0,0]) {
  const validated = advanceSwarm(particles, dt, () => field, gravity)
  // An empty swarm never calls its sampler. Still require a valid {E,B}.
  if (!validated.length) {
    advanceParticle({id:'check',position:[0,0,0],velocity:[0,0,0],mass:1,charge:0}, 1, () => field)
  }
  const fixed = {E:field.E.slice(), B:field.B.slice()}
  const sample = () => fixed
  const g = gravity.slice(), h = dt / 2
  const cache = new Map()
  let fallback = 0
  let current = new Float64Array(6 * validated.length)
  let scratch = new Float64Array(current.length)
  const entries = validated.map(({id,mass,charge}, i) => {
    store(current, i, particles[i])
    let byCharge = cache.get(mass)
    if (!byCharge) cache.set(mass, byCharge = new Map())
    if (!byCharge.has(charge)) byCharge.set(charge, coefficients(mass,charge,h,fixed,g))
    const coeff = byCharge.get(charge)
    if (!coeff) fallback++
    return {id,mass,charge,coeff}
  })
  const limit = Math.min(MAX_STEPS, Math.floor(MAX_UPDATES / Math.max(1, entries.length)),
    fallback ? Math.floor(MAX_FALLBACK / fallback) : MAX_STEPS)

  function snapshot({id,mass,charge}, index) {
    const i = 6*index
    return {id, position:[current[i],current[i+1],current[i+2]],
      velocity:[current[i+3],current[i+4],current[i+5]], mass, charge}
  }

  return function advance(steps) {
    if (!Number.isSafeInteger(steps) || steps < 0 || steps > limit)
      throw new RangeError('uniformStepper: steps must be an integer in 0..' + limit + ' for this swarm')
    if (!steps) return entries.map(snapshot)
    for (let i=0; i<entries.length; i++) {
      const entry = entries[i]
      if (entry.coeff) integrate(current, scratch, 6*i, steps, h, entry.coeff)
      else {
        let p = snapshot(entry, i)
        for (let n=0; n<steps; n++) p = advanceParticle(p, dt, sample, g)
        store(scratch, i, p)
      }
    }
    // Publish only after every particle completed all requested steps.
    const previous = current
    current = scratch
    scratch = previous
    return entries.map(snapshot)
  }
}
