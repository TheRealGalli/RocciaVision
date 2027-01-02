// Instantaneous shaft pose for a native Vision design. The source remains
// in its rest frame. Copy source and set together into a particle_video shot.
import { isProxy } from 'node:util/types'
import { design3d } from '../design-3d.js'

function check(ok, message) {
  if (!ok) throw new TypeError('poseDesign: ' + message)
}

// Validate the data before Vision reads any properties. Unlike a JSON
// round trip this rejects holes, accessors and non-finite quantities.
function json(value, path, stack = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return
  check(typeof value === 'object' && !isProxy(value), path + ' requires finite JSON data')
  const array = Array.isArray(value)
  const proto = Object.getPrototypeOf(value)
  check(array ? proto === Array.prototype : proto === Object.prototype || proto === null,
    path + ' requires plain JSON data')
  check(!stack.has(value) && stack.size < 32, path + ' is cyclic or exceeds 32 levels')
  stack.add(value)
  const keys = Reflect.ownKeys(value)
  if (array) check(keys.length === value.length + 1, path + ' requires a dense JSON array')
  for (const [i, key] of keys.entries()) {
    if (array && key === 'length') continue
    const d = Object.getOwnPropertyDescriptor(value, key)
    check(typeof key === 'string' && (!array || key === String(i)) && d.enumerable && Object.hasOwn(d, 'value'),
      path + ' contains a non-JSON property')
    json(d.value, array ? path + '[' + i + ']' : path + '.' + key, stack)
  }
  stack.delete(value)
}

function fields(row, allowed, path) {
  check(row && typeof row === 'object' && !Array.isArray(row), path + ' requires an object')
  for (const key of Object.keys(row)) check(allowed.includes(key), path + ' unknown field ' + key)
}

/**
 * Right-handed world axes, +Y up. Design lengths in m, cm or mm.
 * Shaft angle in radians, omega in rad/s. No time integration here.
 * One to 32 native joints after expansion. Pivot defaults to the part
 * centre. A constant drive holds the full pose at every shot progress.
 */
export function poseDesign(design, bindings, shafts) {
  json(design, 'design')
  json(bindings, 'bindings')
  json(shafts, 'shafts')
  check(Array.isArray(shafts), 'shafts requires an array')
  check(Array.isArray(bindings) && bindings.length >= 1 && bindings.length <= 32, 'expected 1..32 bindings')
  const angles = new Map()
  for (const [i, shaft] of shafts.entries()) {
    const path = 'shafts[' + i + ']'
    fields(shaft, ['id', 'angle', 'omega'], path)
    const { id, angle, omega } = shaft
    check(typeof id === 'string' && id.trim().length > 0, path + '.id requires a shaft name')
    check(!angles.has(id), path + ' duplicate shaft ' + id)
    check(Number.isFinite(angle), path + '.angle requires finite radians')
    check(Number.isFinite(omega), path + '.omega requires finite rad/s')
    // Reduce unwrapped angles before conversion to bounded design degrees.
    angles.set(id, Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI)
  }
  const joints = bindings.map((binding, i) => {
    const path = 'bindings[' + i + ']'
    fields(binding, ['part', 'shaft', 'axis', 'pivot'], path)
    const { part, shaft, axis, pivot = part } = binding
    check(typeof part === 'string' && part.length, path + '.part requires a part name')
    check(typeof pivot === 'string' && pivot.length, path + '.pivot requires a design anchor')
    check(angles.has(shaft), path + '.shaft must reference a known shaft')
    check(['x', 'y', 'z'].includes(axis), path + '.axis must be x, y or z')
    const rotate = [0, 0, 0]
    rotate['xyz'.indexOf(axis)] = angles.get(shaft)
    return { part, pivot, rotate, drive: '1' }
  })
  const { pass, constrained, source, set } = design3d({ design, joints })
  check(pass, constrained ? 'rest design failed its checks or audit' : 'unresolved design constraints')
  return { source, set }
}
