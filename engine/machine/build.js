import { orientation } from '../design-geometry.js'

const fields = new Set(['parts', 'start', 'end', 'from', 'turn'])
const validPart = id => Number.isInteger(id) && id >= 0 && id <= 0xffffff
const progressOk = n => Number.isFinite(n) && n >= 0 && n <= 1

function data(obj, key, label) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) throw new TypeError(label + ' must be a JSON value')
  return d.value
}

function array(value, label, min, max) {
  if (!Array.isArray(value) || value.length < min || value.length > max ||
      Reflect.ownKeys(value).length !== value.length + 1) {
    throw new TypeError(label + ' expected a dense JSON array of length ' + min + '..' + max)
  }
  return Array.from({ length: value.length }, (_, i) => data(value, i, label + '[' + i + ']'))
}

function xyz(value, label) {
  const v = array(value, label, 3, 3)
  if (!v.every(Number.isFinite)) throw new TypeError(label + ' expected finite XYZ')
  return v
}

function group(raw, index, owners) {
  const label = 'stages[' + index + ']'
  if (!raw || typeof raw !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(raw))) {
    throw new TypeError(label + ' expected a JSON object')
  }
  const stage = Object.create(null)
  for (const key of Reflect.ownKeys(raw)) {
    if (!fields.has(key)) throw new TypeError(label + ' unknown field ' + String(key))
    stage[key] = data(raw, key, label + '.' + key)
  }
  const { start, end } = stage
  if (!progressOk(start) || !progressOk(end) || start >= end) {
    throw new RangeError(label + ' requires 0 <= start < end <= 1')
  }
  const from = xyz(stage.from, label + '.from')
  const turn = 'turn' in stage ? xyz(stage.turn, label + '.turn') : [0, 0, 0]
  if (!from.every(x => Number.isFinite(Math.fround(x)))) throw new RangeError(label + '.from exceeds Float32')
  for (const id of array(stage.parts, label + '.parts', 1, 256)) {
    if (!validPart(id)) throw new RangeError(label + ' part must be an integer in 0..16777215')
    if (owners.has(id)) throw new RangeError(label + ' duplicate part ' + id)
    owners.set(id, index)
    if (owners.size > 256) throw new RangeError('build supports at most 256 parts')
  }
  return { start, end, from, turn, center: [0, 0, 0], count: 0 }
}

function transform({ start, end, from, turn, center }, p) {
  if (p >= end) return null
  const t = p <= start ? 1 : (end - p) / (end - start)
  // Quintic easing with zero velocity and acceleration at both ends.
  const weight = Math.min(1, t * t * t * (10 + t * (6 * t - 15)))
  const axes = turn.some(Boolean) ? orientation(turn.map(degrees => degrees * weight)) : null
  return { center, axes, shift: from.map(x => x * weight) }
}

// Native designCloud rows (12 floats), 1..2,000,000 samples, up to 256 groups.
// from is a displacement in the cloud's own units (normalized for designCloud).
// turn is in degrees about fixed X, Y, Z, right-handed, +Y up, around the
// sample centroid of the entire group. Progress and stage times are in [0,1].
export function compileBuild(cloud, stages) {
  if (!(cloud instanceof Float32Array) || !cloud.length || cloud.length % 12 || cloud.length > 24000000) {
    throw new TypeError('cloud expected Float32Array with 1..2000000 rows of 12 floats')
  }
  const owners = new Map()
  const groups = array(stages, 'stages', 0, 256).map((s, i) => group(s, i, owners))
  const rest = new Float32Array(cloud)
  const ids = new Set()
  const membership = new Uint16Array(rest.length / 12)
  for (let i = 0; i < rest.length; i += 12) {
    for (let k = 0; k < 12; k++) {
      if (!Number.isFinite(rest[i + k])) throw new RangeError('cloud nonfinite value at index ' + (i + k))
    }
    const id = rest[i + 11]
    if (!validPart(id)) throw new RangeError('cloud invalid part ID at row ' + i / 12)
    ids.add(id)
    if (ids.size > 256) throw new RangeError('cloud exceeds 256 parts')
    const index = owners.get(id)
    if (index === undefined) continue
    membership[i / 12] = index + 1
    const g = groups[index]
    g.count++
    for (let k = 0; k < 3; k++) g.center[k] += rest[i + k]
  }
  for (const id of owners.keys()) if (!ids.has(id)) throw new RangeError('unknown part ' + id)
  for (const g of groups) g.center = g.center.map(x => x / g.count)

  const evaluate = progress => {
    if (!progressOk(progress)) throw new RangeError('progress must be in [0,1]')
    const out = rest.slice()
    if (progress === 1 || !groups.length) return out
    const poses = [null, ...groups.map(g => transform(g, progress))]
    for (let i = 0; i < rest.length; i += 12) {
      const pose = poses[membership[i / 12]]
      if (!pose) continue
      const { center, shift, axes } = pose
      if (!axes) {
        for (let k = 0; k < 3; k++) {
          if (shift[k] === 0) continue
          out[i + k] = rest[i + k] + shift[k]
          if (!Number.isFinite(out[i + k])) throw new RangeError('build translation exceeds Float32 at row ' + i / 12)
        }
        continue
      }
      const [X, Y, Z] = axes
      const x = rest[i] - center[0], y = rest[i + 1] - center[1], z = rest[i + 2] - center[2]
      for (let k = 0; k < 3; k++) {
        out[i + k] = center[k] + (x * X[k] + y * Y[k] + z * Z[k]) + shift[k]
        out[i + k + 4] = rest[i + 4] * X[k] + rest[i + 5] * Y[k] + rest[i + 6] * Z[k]
        if (!Number.isFinite(out[i + k]) || !Number.isFinite(out[i + k + 4])) {
          throw new RangeError('build transform exceeds Float32 at row ' + i / 12)
        }
      }
    }
    return out
  }
  // Export a detached copy for the native rigid animation pivot.
  evaluate.centers = groups.map(g => [...g.center])
  return evaluate
}
