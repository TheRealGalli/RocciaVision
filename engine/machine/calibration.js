// Quasi-static uniaxial tension. SI only. One complete, zeroed loading path.
// No fitting of the fracture law and no extrapolation of missing samples.
const keys = ['area', 'length', 'compliance', 'elasticCount', 'samples']

function check(ok, message) {
  if (!ok) throw new RangeError('calibration: ' + message)
}

function data(obj, key, path) {
  const d = Object.getOwnPropertyDescriptor(obj, key)
  if (!d?.enumerable || !Object.hasOwn(d, 'value')) {
    throw new TypeError('calibration: ' + path + ' must be a JSON data property')
  }
  return d.value
}

function list(a, min, max, path) {
  if (!Array.isArray(a) || Object.getPrototypeOf(a) !== Array.prototype ||
      a.length < min || a.length > max || Reflect.ownKeys(a).length !== a.length + 1) {
    throw new TypeError('calibration: ' + path + ' requires a dense JSON array of length ' + min + '..' + max)
  }
}

/**
 * area (m²): original loaded section, also assumed to be the fracture ligament.
 * length (m): original gauge length. compliance (m/N, default 0): linear test rig.
 * 4..65536 ordered [opening (m), force (N)] pairs. No compression, unloading
 * cycles or snap-back. First and last force must be zero. A vertical drop is OK.
 * The caller selects the first elasticCount >= 3 elastic points, including zero.
 *
 * young and intercept (Pa): OLS of engineering stress on corrected strain.
 * youngStdError (Pa): one regression standard error, independent equal-variance
 * stress residuals, fixed strains. Excludes sensor, area and compliance errors.
 * strength (Pa): maximum nominal stress. work (J): trapezoidal integral.
 * toughness (J/m²): apparent work per original area, including bulk plasticity
 * and other losses. Not K_IC or an intrinsic crack energy. A zero final force
 * alone cannot prove rupture. Use only a verified complete separation test.
 */
export function calibration(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(config))) {
    throw new TypeError('calibration: expected a JSON object')
  }
  const input = Object.create(null)
  for (const key of Reflect.ownKeys(config)) {
    if (!keys.includes(key)) throw new TypeError('calibration: unknown field ' + String(key))
    input[key] = data(config, key, key)
  }
  const {area, length, samples, elasticCount:n} = input
  const compliance = Object.hasOwn(input, 'compliance') ? input.compliance : 0
  check(Number.isFinite(area) && area > 0, 'area must be positive and finite (m²)')
  check(Number.isFinite(length) && length > 0, 'length must be positive and finite (m)')
  check(Number.isFinite(compliance) && compliance >= 0, 'compliance must be finite and nonnegative (m/N)')
  list(samples, 4, 65536, 'samples')
  check(Number.isInteger(n) && n >= 3 && n < samples.length, 'elasticCount must be 3..samples.length-1')

  const x = new Float64Array(n), y = new Float64Array(n)
  let zero, previous = 0, lastOpening = 0, lastForce = 0, peakForce = 0, peakIndex = 0
  let work = 0, correction = 0, elasticPeak = 0
  for (let i = 0; i < samples.length; i++) {
    const path = 'samples[' + i + ']'
    const pair = data(samples, i, path)
    list(pair, 2, 2, path)
    const opening = data(pair, 0, path + '[0]'), force = data(pair, 1, path + '[1]')
    check(Number.isFinite(opening) && opening >= 0, path + ': expected finite nonnegative opening (m)')
    check(Number.isFinite(force) && force >= 0, path + ': expected finite nonnegative force (N)')
    check(opening >= lastOpening, path + ': measured opening must not decrease')
    if (!i || i === samples.length - 1) check(force === 0, path + ': complete test requires zero force at both ends')
    if (!i) zero = opening
    const displacement = (opening - zero) - compliance * force
    const dx = displacement - previous
    check(Number.isFinite(dx) && dx >= 0, path + ': corrected opening decreases or overflows, check compliance')
    if (i < n) {
      const resolution = 8 * Number.EPSILON * opening
      check(!i || dx > resolution, path + ': elastic increment unresolved after compliance correction')
      x[i] = displacement
      y[i] = force
      elasticPeak = Math.max(elasticPeak, force)
    }
    if (force >= peakForce) { peakForce = force; peakIndex = i }
    // Linear compliance subtracts C Δ(F²)/2 from each trapezoid. For a
    // complete path these terms cancel, even though elastic strain changes.
    const mean = lastForce + (force - lastForce)/2
    const term = dx * mean - correction
    const next = work + term
    correction = (next - work) - term
    work = next
    lastOpening = opening
    previous = displacement
    lastForce = force
  }
  check(elasticPeak > 0 && peakIndex >= n-1, 'elasticCount requires a loaded interval ending at or before peak force')
  check(Number.isFinite(work) && work > 0, 'work must be positive and finite (J)')

  // Normalize before centering to keep tiny gauges and large loads well scaled.
  const span = x[n-1]
  let mx = 0, my = 0
  for (let i = 0; i < n; i++) {
    x[i] /= span
    y[i] /= elasticPeak
    mx += x[i]
    my += y[i]
  }
  mx /= n
  my /= n
  let xx = 0, xy = 0, yy = 0
  for (let i = 0; i < n; i++) {
    x[i] -= mx
    y[i] -= my
    xx += x[i]**2
    xy += x[i]*y[i]
    yy += y[i]**2
  }
  const slope = xy/xx
  check(slope > 0, 'nonpositive elastic slope, check elasticCount')
  let residual = 0
  for (let i = 0; i < n; i++) residual += (y[i] - slope*x[i])**2
  const stress = elasticPeak/area, scale = stress/(span/length)
  const result = {
    young:slope*scale, youngStdError:Math.sqrt(residual/(n-2)/xx)*scale,
    intercept:(my-slope*mx)*stress, r2:Math.max(0,1-residual/yy),
    strength:peakForce/area, peakForce, work, toughness:work/area
  }
  check(Object.values(result).every(Number.isFinite) && result.young > 0 && result.toughness > 0 &&
    result.strength > 0, 'result outside numerical range, check SI units')
  return result
}
