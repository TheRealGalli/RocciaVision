// One linear axis, positive voltage drives positive displacement. SI throughout.
// m (kg), L (H), R (Ω), k (N/A = V·s/m): [1e-15, 1e15].
// Spring (N/m), viscous friction (N·s/m): [0, 1e15].
// Position (m), velocity (m/s), current (A), voltage (V), load (N): ±1e100.
const parameters = ['mass', 'spring', 'friction', 'k', 'resistance', 'inductance']
const coordinates = ['position', 'velocity', 'current']

function number(name, value, min = -1e100, max = 1e100) {
  if (!Number.isFinite(value)) throw new TypeError(`${name}: expected a finite SI number`)
  if (value < min || value > max) throw new RangeError(`${name}: expected ${min} to ${max}`)
  return value
}

function read(obj, keys, label) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(obj)) ||
      Reflect.ownKeys(obj).some(key => !keys.includes(key))) {
    throw new TypeError(`${label}: expected a JSON object with fields ${keys.join(', ')}`)
  }
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(obj, key)
    if (!field?.enumerable || !Object.hasOwn(field, 'value')) {
      throw new TypeError(`${label}.${key}: expected a numeric data field`)
    }
    if (keys === parameters) {
      number(key, field.value, key === 'spring' || key === 'friction' ? 0 : 1e-15, 1e15)
    } else number(key, field.value)
  }
  return obj
}

/**
 * Implicit midpoint for a voice coil. Hold voltage and signed opposing load
 * constant for dt in [0, 1e9] s. Resolve the shortest transient for accuracy.
 * With midpoint current I and speed U, the stored energy (m v² + S x² + L i²)/2
 * changes by dt * (V I - load U - R I² - B U²) joules, up to roundoff.
 */
export function compileActuator(config) {
  const { mass: m, spring: S, friction: B, k, resistance: R, inductance: L } =
    read(config, parameters, 'actuator')

  return function step(state, dt, voltage, load = 0) {
    const { position: x, velocity: v, current: i } = read(state, coordinates, 'state')
    number('dt', dt, 0, 1e9)
    number('voltage', voltage)
    number('load', load)
    if (dt === 0) return { position: x, velocity: v, current: i }

    // Eliminate X = x + h U. Solve for midpoint speed U and current change
    // I - i together, avoiding subtraction of nearly equal V and k U at low R.
    // The determinant is strictly positive even with no spring or friction.
    const h = dt / 2
    const electrical = L + h*R
    const mechanical = m + h*(B + h*S)
    const coupling = h*k
    const det = electrical*mechanical + coupling*coupling
    const flux = h*(voltage - R*i)
    const momentum = m*v + h*(k*i - S*x - load)
    const U = (electrical*momentum + coupling*flux)/det
    const deltaI = (mechanical*flux - coupling*momentum)/det
    return {
      position: number('position', x + dt*U),
      velocity: number('velocity', 2*U - v),
      current: number('current', i + 2*deltaI)
    }
  }
}
