// Fixed-axis external gears, initially at rest in the centre of the clearance.
// q = r1*angle1 + r2*angle2 (m). Positive force applies -r1*F, -r2*F.
// Both torques are signed in the same convention: +load opposes negative output.
const bounds = {
  r1: [1e-9, 1e6], r2: [1e-9, 1e6],             // base radii (m)
  J1: [1e-15, 1e15], J2: [1e-15, 1e15],         // kg m²
  stiffness: [1e-12, 1e15], damping: [0, 1e15], // N/m, N s/m
  gap: [0, 1e6],                                 // total clearance (m)
  torque: [-1e15, 1e15], load: [-1e15, 1e15],   // N m
  hz: [1e-3, 1e9], steps: [1, 2e6], every: [1, 2e6]
}

function validate(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(config)) ||
      Reflect.ownKeys(config).some(key => !Object.hasOwn(bounds, key))) {
    throw new TypeError('backlash: expected a JSON object with only ' + Object.keys(bounds).join(', '))
  }
  for (const [key, [min, max]] of Object.entries(bounds)) {
    const field = Object.getOwnPropertyDescriptor(config, key)
    if (!field?.enumerable || !Number.isFinite(field.value)) {
      throw new TypeError(`backlash.${key}: expected a finite SI number`)
    }
    const integer = key === 'steps' || key === 'every'
    if (field.value < min || field.value > max || (integer && !Number.isInteger(field.value))) {
      throw new RangeError(`backlash.${key}: expected ${integer ? 'integer ' : ''}in [${min}, ${max}]`)
    }
  }
  return config
}

/**
 * Implicit midpoint with a discrete gradient across contact transitions.
 * Frames include t=0 and the final instant, in s, rad, rad/s, m and N.
 * Energy in J. Damping acts only on approach. No friction or tooth impacts
 * beyond the compliant contact model. No real-time clock or external inputs.
 */
export function backlash(config) {
  const { r1, r2, J1, J2, stiffness: k, damping: c, gap, torque, load, hz, steps, every } = validate(config)
  const inverseMass = r1*r1/J1 + r2*r2/J2
  // Bound h*naturalFrequency <= 0.1 and h*c/m <= 0.2.
  const substeps = Math.max(1, Math.ceil(Math.max(10*Math.sqrt(k*inverseMass), 5*c*inverseMass)/hz))
  if (substeps*steps > 2e6) throw new RangeError('backlash: more than 2000000 internal steps required')
  if (Math.ceil(steps/every) > 100000) throw new RangeError('backlash: increase every to keep at most 100001 frames')
  const h = 1/(hz*substeps), half = gap/2
  const penetration = q => q > half ? q-half : q < -half ? q+half : 0
  const frames = []
  let angle1 = 0, angle2 = 0, omega1 = 0, omega2 = 0
  let q = 0, loss = 0, travel1 = 0, travel2 = 0, maxTravel = 0

  function sample(time) {
    maxTravel = Math.max(maxTravel,travel1,travel2)
    travel1 = travel2 = 0
    const p = penetration(q)
    const speed = r1*omega1 + r2*omega2
    const force = k*p + (speed*p > 0 ? c*speed : 0)
    frames.push({ time, angle1, angle2, omega1, omega2, force, displacement: q, penetration: p })
  }

  function advance() {
    const p = penetration(q)
    const free = r1*omega1 + r2*omega2 + 0.5*h*(r1*torque/J1 + r2*load/J2)
    let speed = free, force = 0, drag = 0
    // Fixed point on the mean normal speed. The step bounds keep the
    // contraction factor below 0.103. Twenty iterations beat double precision.
    for (let n = 0; n < 20; n++) {
      const end = q + h*speed
      const next = penetration(end)
      if (!p && !next) {
        force = drag = 0
      } else {
        const sameSide = (q >= half && end >= half) || (q <= -half && end <= -half)
        // F_s * deltaQ = k/2 * (next² - p²), also when crossing the gap.
        const fraction = sameSide ? 1 : (next - p)/(end - q)
        drag = next*speed > 0 ? c*(sameSide ? speed : next/h) : 0
        force = 0.5*k*(p + next)*fraction + drag
      }
      const updated = free - 0.5*h*inverseMass*force
      if (updated === speed) break
      speed = updated
    }
    const dw1 = h*(torque - r1*force)/J1
    const dw2 = h*(load - r2*force)/J2
    travel1 += .5*h*(Math.abs(omega1)+Math.abs(omega1+dw1))
    travel2 += .5*h*(Math.abs(omega2)+Math.abs(omega2+dw2))
    angle1 += h*(omega1 + 0.5*dw1)
    angle2 += h*(omega2 + 0.5*dw2)
    omega1 += dw1
    omega2 += dw2
    // Integrate q directly to avoid subtracting two large shaft displacements.
    q += h*speed
    loss += h*drag*speed
  }

  sample(0)
  for (let i = 1; i <= steps; i++) {
    for (let j = 0; j < substeps; j++) advance()
    if (i % every === 0 || i === steps) sample(i/hz)
  }
  const final = frames.at(-1)
  const input = torque*angle1, loadWork = -load*angle2
  const kinetic = 0.5*(J1*omega1**2 + J2*omega2**2)
  const elastic = 0.5*k*final.penetration**2
  const stored = kinetic + elastic
  const energy = { input, load: loadWork, kinetic, elastic, stored, loss, residual: input - loadWork - stored - loss }
  return { frames, final, energy, substeps, maxTravel }
}
