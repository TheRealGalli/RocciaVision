// Inputs in SI (s, m, m/s, kg, C), right-handed XYZ, +Y up.
// scale is output units per metre. No translation, rotation or interpolation.
const LIMIT = 1_000_000
const finite = Number.isFinite
function check(ok, message) {
  if (!ok) throw new RangeError('particleTrails: ' + message)
}

function fields(o, keys, at) {
  check(o && typeof o === 'object' && !Array.isArray(o) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(o)), at + ' must be a JSON object')
  for (const k of Reflect.ownKeys(o)) {
    const d = Object.getOwnPropertyDescriptor(o, k)
    check(keys.includes(k) && d.enumerable && Object.hasOwn(d, 'value'), at + ' unexpected field ' + String(k))
  }
}

// Inspect descriptors before reading any index. Both passes must see plain
// JSON data, never accessors, inherited entries or an overridden iterator.
function jsonArray(a, at) {
  check(Object.getPrototypeOf(a) === Array.prototype && Reflect.ownKeys(a).length === a.length + 1,
    at + ' must be a plain JSON array')
  for (let i = 0; i < a.length; i++) {
    const d = Object.getOwnPropertyDescriptor(a, i)
    if (!d?.enumerable || !Object.hasOwn(d, 'value')) {
      check(false, at + '[' + i + '] must be a JSON data entry')
    }
  }
}

function xyz(v, at) {
  check(Array.isArray(v) && v.length === 3, at + ' needs three XYZ components')
  jsonArray(v, at)
  check(finite(v[0]) && finite(v[1]) && finite(v[2]),
    at + ' needs three finite XYZ components')
}

function identity(id, at) {
  check(Number.isSafeInteger(id) || (typeof id === 'string' && id.length <= 128 &&
    id.trim().length && !/[\x00-\x1f\x7f]/.test(id)), at + '.id needs a safe integer or 1..128 printable characters')
}

function compare(a, b) {
  if (typeof a !== typeof b) return typeof a === 'number' ? -1 : 1
  return a < b ? -1 : a > b ? 1 : 0
}

// Two passes keep retained sample storage proportional to maxPoints.
export function particleTrails(frames, options = {}) {
  fields(options, ['scale', 'maxPoints'], 'options')
  const {scale = 1, maxPoints = 4096} = options
  check(finite(scale) && scale > 0, 'scale must be finite and positive')
  check(Number.isSafeInteger(maxPoints) && maxPoints >= 1 && maxPoints <= LIMIT, 'maxPoints must be an integer in 1..1000000')
  check(Array.isArray(frames) && frames.length <= LIMIT, 'frames must be an array of at most 1000000 frames')

  jsonArray(frames, 'frames')
  const tracks = new Map()
  let previous = -Infinity, total = 0, required = 0
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i], at = 'frames[' + i + ']'
    fields(f, ['time', 'particles'], at)
    check(finite(f.time) && f.time > previous, at + '.time must strictly increase in seconds')
    previous = f.time
    check(Array.isArray(f.particles), at + '.particles must be an array')
    total += f.particles.length
    check(total <= LIMIT, 'at most 1000000 particle samples')
    jsonArray(f.particles, at + '.particles')
    for (let j = 0; j < f.particles.length; j++) {
      const p = f.particles[j], path = at + '.particles[' + j + ']'
      fields(p, ['id', 'position', 'velocity', 'mass', 'charge'], path)
      identity(p.id, path)
      xyz(p.position, path + '.position (m)')
      xyz(p.velocity, path + '.velocity (m/s)')
      check(finite(p.mass) && p.mass > 0, path + '.mass must be positive and finite (kg)')
      check(finite(p.charge), path + '.charge must be finite (C)')
      for (let k = 0; k < 3; k++) check(finite(p.position[k] * scale), path + '.position overflows scale')
      const track = tracks.get(p.id) ?? {count: 0}
      check(track.last !== i, path + ' duplicate id in one frame')
      track.last = i
      if (++track.count <= 2) required++
      check(required <= maxPoints, 'maxPoints cannot preserve all trail endpoints')
      tracks.set(p.id, track)
    }
  }

  // Reserve both endpoints (one for a singleton). Cumulative rounding assigns
  // the remaining budget proportionally without losing slots to rounding.
  const available = total - required, extra = Math.min(maxPoints, total) - required
  let cumulative = 0, assigned = 0
  const trails = Array.from(tracks.keys()).sort(compare).map(id => {
    const t = tracks.get(id)
    cumulative += Math.max(0, t.count - 2)
    const quota = available ? Math.round(cumulative * extra / available) : 0
    t.keep = Math.min(2, t.count) + quota - assigned
    assigned = quota
    t.seen = t.next = 0
    t.trail = {id, points: [], times: []}
    return t.trail
  })
  for (const {time, particles} of frames) {
    for (const {id, position} of particles) {
      const t = tracks.get(id)
      if (t.seen++ !== t.next) continue
      const {points, times} = t.trail
      points.push([position[0] * scale, position[1] * scale, position[2] * scale])
      times.push(time)
      if (points.length < t.keep) t.next = Math.round(points.length * (t.count - 1) / (t.keep - 1))
    }
  }
  return trails
}

// One trail -> Vision particles.source. Shared endpoints keep 512-point
// strokes continuous. Time stays in the original trail, not the static source.
export function trailSource(trail) {
  fields(trail, ['id', 'points', 'times'], 'trail')
  identity(trail.id, 'trail')
  const {points, times} = trail
  check(Array.isArray(points) && points.length >= 2 && points.length <= 65537 &&
    Array.isArray(times) && times.length === points.length, 'Vision needs 2..65537 points with matching times')
  jsonArray(points, 'points')
  jsonArray(times, 'times')
  const strokes = []
  let line = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i], last = line.at(-1)
    xyz(p, 'points[' + i + ']')
    check(finite(times[i]) && (!i || times[i] > times[i-1]), 'times must strictly increase in seconds')
    check(Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])) <= 900, 'Vision coordinates exceed ±900, reduce scale')
    if (last && Math.hypot(p[0]-last[0], p[1]-last[1], p[2]-last[2]) < 1e-8) continue
    if (line.length === 512) line = [last]
    line.push([p[0], p[1], p[2]])
    if (line.length === 2) strokes.push({points: line, width: 0, part: 0})
  }
  check(strokes.length, 'Vision needs a nonzero trail length')
  return {strokes}
}
