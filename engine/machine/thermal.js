const fields = ['capacity', 'conductance', 'ambient', 'initial']

function check(value, field, positive = false) {
  if (!Number.isFinite(value)) throw new TypeError(`thermal.${field} deve essere un numero finito`)
  if (positive ? value <= 0 : value < 0) {
    throw new RangeError(`thermal.${field} deve essere ${positive ? '> 0' : '>= 0'}`)
  }
}

// Reorder a*b/c when the product alone exceeds the normal floating-point range.
function scaled(a, b, c) {
  const product = a * b
  if (product === Infinity) return (Math.max(a, b) / c) * Math.min(a, b)
  if (product < 2 ** -1022) return (Math.min(a, b) / c) * Math.max(a, b)
  return product / c
}

/**
 * Lumped Newton model, C dT/dt = P - G (T - Ta). One uniform temperature,
 * fixed ambient, constant capacity C > 0 [J/K] and conductance G >= 0 [W/K].
 * No internal gradients, radiation or phase changes. All temperatures >= 0 K.
 * Each step takes constant dissipated power >= 0 W and dt >= 0 s, returning K.
 * Pass undefined for the starting temperature to use initial (default ambient).
 * No retained state. All inputs and the result must be finite.
 */
export function compileThermal(config) {
  if (!config || typeof config !== 'object' ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(config))) {
    throw new TypeError('thermal richiede un oggetto JSON')
  }
  for (const key of Reflect.ownKeys(config)) {
    const field = Object.getOwnPropertyDescriptor(config, key)
    if (!fields.includes(key) || !field.enumerable || !Object.hasOwn(field, 'value')) {
      throw new TypeError(`Campo thermal non ammesso: ${String(key)}`)
    }
    check(field.value, key, key === 'capacity')
  }
  for (const key of ['capacity', 'conductance', 'ambient']) {
    if (!Object.hasOwn(config, key)) throw new TypeError(`Manca thermal.${key}`)
  }
  const { capacity, conductance, ambient } = config
  const initial = Object.hasOwn(config, 'initial') ? config.initial : ambient

  return function step(temperature = initial, power, dt) {
    check(temperature, 'temperature')
    check(power, 'power')
    check(dt, 'dt')
    if (dt === 0) return temperature

    const x = scaled(conductance, dt, capacity)
    const gain = -Math.expm1(-x)
    // Keep the smaller weight accurate at both ends of the exponential.
    const passive = x < Math.LN2
      ? temperature + (ambient - temperature) * gain
      : ambient + (temperature - ambient) * Math.exp(-x)
    // At vanishing conductance the exact source term tends to P dt / C.
    const heating = gain === x ? scaled(power, dt, capacity) : scaled(power, gain, conductance)
    const next = passive + heating
    if (!Number.isFinite(next)) throw new RangeError('Temperatura thermal fuori intervallo (K)')
    return next
  }
}
