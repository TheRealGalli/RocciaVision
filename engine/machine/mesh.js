import { isProxy } from 'node:util/types'
import { gearRatio } from './transmission.js'

const pi = Math.PI
const fields = ['module', 'driver', 'driven', 'pressureDeg', 'torque', 'phase']

function read(config) {
  if (!config || typeof config !== 'object' || isProxy(config) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(config))) {
    throw new TypeError('gearMesh requires a JSON object')
  }
  for (const key of Reflect.ownKeys(config)) {
    if (!fields.includes(key)) throw new TypeError('gearMesh unknown field ' + String(key))
  }
  const input = Object.create(null)
  for (const key of fields) {
    const d = Object.getOwnPropertyDescriptor(config, key)
    if (!d?.enumerable || !Number.isFinite(d.value)) throw new TypeError('gearMesh.' + key + ' requires a finite JSON number')
    input[key] = d.value
  }
  for (const key of ['driver', 'driven']) {
    const n = input[key]
    if (!Number.isInteger(n) || n < 6 || n > 256) throw new RangeError(key + ' requires 6..256 whole teeth')
  }
  if (input.module < 1e-9 || input.module > 1e3) throw new RangeError('module must be in 1e-9..1000 m')
  if (input.pressureDeg < 10 || input.pressureDeg > 30) throw new RangeError('pressureDeg must be in 10..30 degrees')
  if (Math.abs(input.phase) > 1e9) throw new RangeError('phase exceeds 1e9 tooth pitches')
  return input
}

// Standard external spur teeth, no profile shift. The flanks are true
// involute samples. Below base use radial joins, not generated root fillets.
function wheel(teeth, m, alpha) {
  const pitch = teeth * m / 2, base = pitch * Math.cos(alpha)
  const tip = pitch + m, root = pitch - 1.25 * m
  const roll = r => Math.sqrt(Math.max(0, (r - base) * (r + base)))
  const low = roll(root), high = roll(tip), half = pi / (2 * teeth)
  const baseHalf = half + Math.tan(alpha) - alpha
  const flank = []
  // Include the pitch circle exactly and sample uniformly in roll angle.
  for (let i = 0; i <= 16; i++) {
    const t = i <= 8 ? low / base + (Math.tan(alpha) - low / base) * i / 8
      : Math.tan(alpha) + (high / base - Math.tan(alpha)) * (i - 8) / 8
    flank.push([base * Math.hypot(1, t), baseHalf - (t - Math.atan(t))])
  }
  if (root < base) flank.unshift([root, baseHalf])
  const bottom = flank[0][1], top = flank.at(-1)[1], step = 2 * pi / teeth
  if (top <= 0 || bottom >= step / 2) throw new RangeError('invalid tooth thickness at tip or root')
  const profile = []
  const point = (r, a) => profile.push([r * Math.cos(a), r * Math.sin(a)])
  for (let i = 0; i < teeth; i++) {
    const a = i * step
    for (const [r, w] of flank) point(r, a - w)
    for (let j = 1; j < 4; j++) point(tip, a + top * (j / 2 - 1))
    for (let j = flank.length - 1; j >= 0; j--) point(flank[j][0], a + flank[j][1])
    for (let j = 1; j < 4; j++) point(root, a + bottom + (step - 2 * bottom) * j / 4)
  }
  profile.push([...profile[0]]) // closed CCW, at most 42 * 256 + 1 points
  return { pitch, base, tip, root, low, high, half, profile }
}

/**
 * SI, +Y up, +Z out. Rotate each local XY profile (tooth 0 on +X)
 * about +Z by angleA/B radians, then translate B by centerDistance on X.
 * Phase counts tooth pitches from entry. Increasing phase turns A CCW for
 * positive torque (N m), CW for negative. For animation advance phase by
 * abs(deltaAngleA) * driver / (2*pi) in the driving direction.
 * Forces in N are the required loads. With no contact none are transmitted.
 * Quasi-static equal loads, no friction, compliance or impact model.
 */
export function gearMesh(config) {
  const { module: m, driver, driven, pressureDeg, torque, phase } = read(config)
  const alpha = pressureDeg * pi / 180, sin = Math.sin(alpha), cos = Math.cos(alpha)
  const a = wheel(driver, m, alpha), b = wheel(driven, m, alpha)
  const centerDistance = a.pitch + b.pitch, basePitch = pi * m * cos
  const sign = torque < 0 ? -1 : 1
  const direction = [sin, sign * cos, 0]
  const point = s => [a.pitch + s * sin, s * direction[1], 0]
  const warnings = []
  // Signed path coordinate relative to pitch point. Clip each tip sweep
  // where the mating involute ends at its base circle or root.
  const approach = b.high - b.pitch * sin, recess = a.high - a.pitch * sin
  const begin = Math.max(-approach, a.low - a.pitch * sin)
  const end = Math.min(recess, b.pitch * sin - b.low)
  const contactRatio = (end - begin) / basePitch
  const minTeeth = 2 / (sin * sin)
  if (driver < minTeeth - 1e-12) warnings.push('undercut risk on driver (standard rack)')
  if (driven < minTeeth - 1e-12) warnings.push('undercut risk on driven (standard rack)')
  if (begin > -approach + m * 1e-12) warnings.push('interference at driver root, approach clipped')
  if (end < recess - m * 1e-12) warnings.push('interference at driven root, recess clipped')
  if (contactRatio < 1) warnings.push('discontinuous contact, torque cannot always be transmitted')

  const tangentialForce = torque / a.pitch || 0
  const normalForce = Math.abs(tangentialForce) / cos
  if (!Number.isFinite(normalForce)) throw new RangeError('torque exceeds finite force range in N')
  const cycle = Math.floor(phase), fraction = phase - cycle
  const wrap = (i, n) => ((i % n) + n) % n
  const contacts = []
  // Half-open path [entry, exit) avoids double counting at handover.
  for (let k = 0; fraction + k < contactRatio; k++) {
    const distance = begin + (fraction + k) * basePitch
    contacts.push({ toothA: wrap(sign * (k - cycle), driver), toothB: wrap(sign * (cycle - k), driven),
      distance, point: point(distance) })
  }
  for (const c of contacts) {
    c.share = 1 / contacts.length
    c.normalForce = normalForce * c.share
    c.tangentialForce = tangentialForce * c.share
    c.forceOnB = direction.map(x => x * c.normalForce || 0)
  }
  // Wrap only whole revolutions to preserve precision and tooth identity.
  const travel = n => begin + (wrap(cycle, n) + fraction) * basePitch
  return {
    centerDistance, ratio: gearRatio(driver, driven), basePitch, contactRatio,
    pitchRadiusA: a.pitch, pitchRadiusB: b.pitch, baseRadiusA: a.base, baseRadiusB: b.base,
    profileA: a.profile, profileB: b.profile,
    angleA: sign * (travel(driver) / a.base - a.half),
    angleB: pi - sign * (travel(driven) / b.base + b.half),
    lineOfAction: { direction, start: point(begin), end: point(end), pitchPoint: point(0) },
    tangentialForce, normalForce, radialForce: sin * normalForce, contacts, warnings
  }
}
