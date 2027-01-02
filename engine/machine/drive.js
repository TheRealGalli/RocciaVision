// Permanent-magnet DC drive. Positive rotation follows the right-hand rule.
// L di/dt = V - R i - k ω       J dω/dt = k i - B ω - load
// dE/dt = V i - load ω - R i² - B ω². The last two terms are heat losses (W).
const motorKeys = ['resistance', 'inductance', 'k', 'inertia', 'friction']
const stateKeys = ['angle', 'omega', 'current']

function scalar(name, value, min = -1e100, max = 1e100) {
  if (!Number.isFinite(value)) throw new TypeError(`${name}: expected a finite SI number`)
  if (value < min || value > max) throw new RangeError(`${name}: expected ${min} to ${max}`)
  return value
}

function record(obj, name, keys) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(obj)) ||
      Reflect.ownKeys(obj).some(key => !keys.includes(key))) {
    throw new TypeError(`${name}: expected a JSON object with fields ${keys.join(', ')}`)
  }
  for (const key of keys) {
    const field = Object.getOwnPropertyDescriptor(obj, key)
    if (!field && key === 'friction') continue
    if (!field?.enumerable || !Object.hasOwn(field, 'value')) {
      throw new TypeError(`${name}.${key}: expected a numeric data field`)
    }
    if (keys === motorKeys) scalar(key, field.value, key === 'friction' ? 0 : 1e-15, 1e15)
    else scalar(key, field.value)
  }
  return obj
}

// First and second time integrals of exp(-rate*t), including very slow modes.
function integrals(rate, t) {
  const x = rate * t
  const first = -Math.expm1(-x) / rate
  if (x >= 0.01) return [first, (t - first) / rate]
  const second = t * t * (1/2 - x * (1/6 - x * (1/24 - x * (1/120 - x * (1/720 - x/5040)))))
  return [first, second]
}

/**
 * R (Ω), L (H), k (N·m/A = V·s/rad), J (kg·m²) in [1e-15, 1e15].
 * Optional viscous friction B (N·m·s/rad) in [0, 1e15]. Unwrapped angle (rad),
 * omega (rad/s), current (A), voltage (V) and signed load (N·m) bounded by ±1e100.
 * Hold both inputs constant for dt in [0, 1e9] seconds.
 */
export function compileDrive(motor) {
  const { resistance: R, inductance: L, k, inertia: J } = record(motor, 'motor', motorKeys)
  const B = Object.hasOwn(motor, 'friction') ? motor.friction : 0
  // State matrix A = [[-a, -b], [c, -d]] in (current, omega) order.
  const a = R/L, b = k/L, c = k/J, d = B/J
  const h = (a + d)/2, q = Math.sqrt(b*c), det = a*d + b*c
  const r = Math.abs(a - d)/2
  const gap = Math.sqrt(Math.abs((r - q)*(r + q)))
  const fast = h + gap, slow = det/fast

  return function step(state, dt, voltage, load = 0) {
    const { angle, omega, current } = record(state, 'state', stateKeys)
    const t = scalar('dt', dt, 0, 1e9)
    const v = scalar('voltage', voltage)/L, u = -scalar('load', load)/J
    // An exact steady state should not accumulate cancellation error when
    // t spans many electrical time constants (including stall under load).
    if ((voltage-R*current)-k*omega===0 && (k*current-load)-B*omega===0)
      return {angle:scalar('angle',angle+omega*t),omega,current}
    let i = current, w = omega, theta = angle + omega*t

    if (Math.max(h, q)*t < 0.5) {
      // Short-step exponential series avoids subtracting nearly equal integrals.
      let di = (v - a*i - b*w)*t, dw = (u + c*i - d*w)*t
      for (let n = 1; n <= 22; n++) {
        i += di
        w += dw
        const scale = t/(n + 1)
        theta += dw*scale
        const next = (-a*di - b*dw)*scale
        dw = (c*di - d*dw)*scale
        di = next
      }
    } else {
      // exp(A*t) = g' I + g (A + 2h I). G and H integrate g once and twice.
      let g, gp, G, H
      if (r >= q) {
        const span = 2*gap
        const tail = Math.exp(-fast*t)
        g = gap === 0 ? t*tail : Math.exp(-slow*t)*(-Math.expm1(-span*t))/span
        gp = tail - slow*g
        if (gap > h/2) {
          // Separate the two decays when the electrical and mechanical scales differ.
          const [s1, s2] = integrals(slow, t), [f1, f2] = integrals(fast, t)
          G = (s1 - f1)/span
          H = (s2 - f2)/span
        }
      } else {
        const decay = Math.exp(-h*t)
        g = decay*Math.sin(gap*t)/gap
        gp = decay*Math.cos(gap*t) - h*g
      }
      G ??= (1 - gp - 2*h*g)/det
      H ??= (t - g - 2*h*G)/det
      i = (gp + d*g)*current - b*g*omega + (g + d*G)*v - b*G*u
      w = c*g*current + (gp + a*g)*omega + c*G*v + (g + a*G)*u
      theta = angle + c*G*current + (g + a*G)*omega + c*H*v + (G + a*H)*u
    }
    return { angle: scalar('angle', theta), omega: scalar('omega', w), current: scalar('current', i) }
  }
}

/** Recoverable kinetic and magnetic energy (J). Dissipated heat is excluded. */
export function driveEnergy(motor, state) {
  const { inductance, inertia } = record(motor, 'motor', motorKeys)
  const { omega, current } = record(state, 'state', stateKeys)
  return 0.5*(inertia*omega*omega + inductance*current*current)
}
