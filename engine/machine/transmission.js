// Fixed axes, ideal gears. Positive rotation follows the right-hand rule.
// Ratio is output speed / motor speed. Teeth are positive safe integers.
export function gearRatio(driverTeeth, drivenTeeth, internal = false) {
  for (const [name, n] of Object.entries({ driverTeeth, drivenTeeth })) {
    if (!Number.isSafeInteger(n) || n < 1) throw new RangeError(name + ' must be a positive safe integer')
  }
  if (typeof internal !== 'boolean') throw new TypeError('internal must be boolean')
  return (internal ? driverTeeth : -driverTeeth) / drivenTeeth
}

const fields = new Set(['id', 'ratio', 'offset', 'inertia', 'friction'])
const reserved = new Set(['motor', 'prototype', ...Object.getOwnPropertyNames(Object.prototype).map(k => k.toLowerCase())])

function finite(n, label) {
  if (!Number.isFinite(n)) throw new RangeError(label + ' must be a finite number')
  return n === 0 ? 0 : n
}

function readOutput(value, label) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new TypeError(label + ' must be a JSON object')
  }
  const output = Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    if (!fields.has(key)) throw new TypeError(label + ' unknown field ' + String(key))
    const entry = Object.getOwnPropertyDescriptor(value, key)
    if (!entry.enumerable || !Object.hasOwn(entry, 'value')) throw new TypeError(label + ' expected JSON data')
    output[key] = key === 'id' ? entry.value : finite(entry.value, label + '.' + key)
  }
  return output
}

// Up to 32 shafts. Angles and offsets in rad (unwrapped), speed in rad/s.
// Reflected loads exclude the motor itself. J in kg·m², b in N·m·s/rad.
// With w_i = r_i w, both energy J_i w_i²/2 and loss b_i w_i² scale by r_i².
export function compileTransmission(transmission = []) {
  if (!Array.isArray(transmission)) throw new TypeError('transmission must be a JSON array')
  if (transmission.length > 32) throw new RangeError('transmission supports at most 32 shafts')
  if (Reflect.ownKeys(transmission).length !== transmission.length + 1) {
    throw new TypeError('transmission must be a dense JSON array without extra properties')
  }
  const ids = new Set()
  const shafts = []
  let inertia = 0, friction = 0
  for (let i = 0; i < transmission.length; i++) {
    const label = 'transmission[' + i + ']'
    const entry = Object.getOwnPropertyDescriptor(transmission, i)
    if (!entry?.enumerable) throw new TypeError(label + ' expected a JSON entry')
    const { id, ratio, offset = 0, inertia: j = 0, friction: b = 0 } = readOutput(entry.value, label)
    if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)) {
      throw new TypeError(label + '.id must be 1–64 ASCII letters, digits, _ or -, starting with a letter')
    }
    const key = id.toLowerCase()
    if (reserved.has(key) || ids.has(key)) throw new TypeError(label + '.id reserved or duplicate: ' + id)
    ids.add(key)
    const square = ratio * ratio
    if (!Number.isFinite(square) || square === 0) throw new RangeError(label + '.ratio must have a finite nonzero square')
    if (j < 0 || b < 0) throw new RangeError(label + ' inertia and friction must be nonnegative')
    inertia = finite(inertia + j * square, label + ' reflected inertia')
    friction = finite(friction + b * square, label + ' reflected friction')
    shafts.push({ id, ratio, offset })
  }
  function pose(angle, omega) {
    finite(angle, 'motor angle (rad)')
    finite(omega, 'motor omega (rad/s)')
    return shafts.map(({ id, ratio, offset }) => ({
      id,
      angle: finite(offset + ratio * angle, id + ' angle (rad)'),
      omega: finite(ratio * omega, id + ' omega (rad/s)')
    }))
  }
  return { inertia, friction, pose }
}
