// Centred slider-crank, fixed origin, right-handed XYZ (+Y up).
// Lengths in metres, angles in radians, omega in rad/s. Positive rotation
// about +Z carries +Y towards -X. At angle + phase = 0 the piston is at
// top dead centre. rodAngle rotates +Y about +Z from pin towards slider.
// velocity is the signed Y speed of the slider in m/s (positive upwards).
export function compileCrank(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(config))) {
    throw new TypeError('crank requires a JSON object')
  }
  const values = Object.create(null)
  for (const key of Reflect.ownKeys(config)) {
    if (!['radius', 'length', 'phase'].includes(key)) throw new TypeError('crank unknown field ' + String(key))
    const entry = Object.getOwnPropertyDescriptor(config, key)
    if (!entry.enumerable || !Number.isFinite(entry.value)) {
      throw new TypeError('crank.' + key + ' requires a finite JSON number')
    }
    values[key] = entry.value
  }
  const { radius: r, length: L, phase = 0 } = values
  // L = r creates a singular horizontal rod. L < r prevents a full turn.
  if (!(r > 0 && L > r && Number.isFinite(L + r))) {
    throw new RangeError('crank requires 0 < radius < length in metres and a finite sum')
  }

  // The vertical rod projection h satisfies h² = (L-r)(L+r) + pinY².
  // Factor before taking roots to preserve accuracy for nearly equal lengths.
  const minimum = Math.sqrt(L - r) * Math.sqrt(L + r)
  return function pose(angle, omega) {
    if (!Number.isFinite(angle) || !Number.isFinite(omega)) {
      throw new TypeError('crank requires finite angle (rad) and omega (rad/s)')
    }
    const theta = angle + phase
    if (!Number.isFinite(theta)) throw new RangeError('crank angle + phase exceeds numeric range')
    const x = -r * Math.sin(theta), y = r * Math.cos(theta)
    const h = Math.hypot(minimum, y)
    // Select the upper solution and rationalize h + y on the lower half.
    // dy/dtheta = x and dh/dtheta = x*y/h, so d(sliderY)/dt = omega*x*sliderY/h.
    const sliderY = y < 0 ? (L - r) * ((L + r) / (h - y)) : h + y
    const velocity = omega * (x * (sliderY / h))
    if (!(h > 0 && sliderY > 0 && Number.isFinite(sliderY) && Number.isFinite(velocity))) {
      throw new RangeError('crank position or velocity exceeds numeric range')
    }
    return {
      pin: [x || 0, y || 0, 0],
      slider: [0, sliderY, 0],
      velocity: velocity || 0,
      rodAngle: Math.atan2(x, h) || 0
    }
  }
}
