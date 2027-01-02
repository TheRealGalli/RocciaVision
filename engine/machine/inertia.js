import { isProxy } from 'node:util/types'
import { design3d } from '../design-3d.js'
import { sum } from '../design-mass.js'

// Check plain, dense JSON before the native solver reads any properties.
function json(value, path, ancestors = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return
  const fail = () => { throw new TypeError(`axisInertia: invalid JSON at ${path}`) }
  if (typeof value !== 'object' || isProxy(value) || ancestors.has(value)) fail()
  const array = Array.isArray(value)
  const proto = Object.getPrototypeOf(value)
  if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null) fail()
  const keys = Reflect.ownKeys(value)
  if (array && keys.length !== value.length + 1) fail()
  ancestors.add(value)
  for (const [i, key] of keys.entries()) {
    if (array && key === 'length') continue
    const field = Object.getOwnPropertyDescriptor(value, key)
    if (typeof key !== 'string' || (array && key !== String(i)) ||
        !field.enumerable || !Object.hasOwn(field, 'value')) fail()
    json(field.value, path + '.' + key, ancestors)
  }
  ancestors.delete(value)
}

/**
 * Nominal rigid load about world x, y or z through an absolute XYZ pivot
 * (right-handed, +Y up, design units m/cm/mm). Returns kg and kg·m².
 * Select 1..256 distinct resolved names. Uniform density (kg/m³) is required
 * per selected box, solid sphere or solid/coaxially bored circular cylinder.
 * Uses the solved pose only. No joints, deformation or overlap subtraction:
 * intersecting solids contribute independently unless rejected by design3d.
 */
export function axisInertia(design, parts, axis, pivot) {
  const k = ['x', 'y', 'z'].indexOf(axis)
  if (k < 0) throw new TypeError('axisInertia: axis must be x, y or z')
  json(pivot, 'pivot')
  if (!Array.isArray(pivot) || pivot.length !== 3 || !pivot.every(Number.isFinite)) {
    throw new TypeError('axisInertia: pivot requires three finite XYZ coordinates in design units')
  }
  json(parts, 'parts')
  if (!Array.isArray(parts) || !parts.length || parts.length > 256 ||
      !parts.every(name => typeof name === 'string' && name.trim())) {
    throw new TypeError('axisInertia: parts requires 1..256 explicit part names')
  }
  const names = new Set(parts)
  if (names.size !== parts.length) throw new TypeError('axisInertia: duplicate part name')
  json(design, 'design')
  const model = design3d({ design, detail: 'full' })
  if (!model.pass) throw new Error('axisInertia: unresolved design constraints or failed checks')
  const selected = model.parts.filter(p => names.delete(p.name))
  if (names.size) throw new Error('axisInertia: unknown part ' + names.values().next().value)

  const metres = { m: 1, cm: 0.01, mm: 0.001 }[model.unit]
  const u = (k + 1) % 3, v = (k + 2) % 3
  const inertia = sum(selected, p => {
    if (p.density === undefined) throw new Error(`axisInertia: missing density (kg/m³) for ${p.name}`)
    // Diagonal k of R diag(I) Rᵀ. Each local axis is a column of R.
    const central = p.principalMoments.reduce((s, moment, j) => s + moment * p.axes[j][k] ** 2, 0)
    // Parallel axes: use only perpendicular coordinates to avoid cancellation.
    const a = (p.center[u] - pivot[u]) * metres
    const b = (p.center[v] - pivot[v]) * metres
    return central + p.mass * (a * a + b * b)
  })
  const massKg = sum(selected, p => p.mass)
  if (!Number.isFinite(inertia) || !Number.isFinite(massKg)) {
    throw new RangeError('axisInertia: mass (kg) or inertia (kg·m²) outside numeric range')
  }
  return { massKg, inertia }
}
