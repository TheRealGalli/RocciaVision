// Prandtl lifting line, straight symmetric wing. Steady incompressible attached
// flow, small angles, moderate/high aspect ratio. Symmetric thin sections
// (a0 = 2π / rad). No stall, sweep, ground effect, profile or wave drag.
const pi = Math.PI, rad = pi / 180;
const fields = new Set(['span', 'rootChord', 'tipChord', 'planform', 'twistDeg',
  'alphaDeg', 'speed', 'density', 'stations']);

function range(value, name, min, max) {
  if (!Number.isFinite(value) || value < min || value > max)
    throw new RangeError(`${name} must be finite in [${min}, ${max}]`);
}

// In-place elimination with partial pivoting on the augmented collocation matrix.
function solve(rows) {
  const size = rows.length;
  for (let j = 0; j < size; j++) {
    let pivot = j;
    for (let i = j + 1; i < size; i++)
      if (Math.abs(rows[i][j]) > Math.abs(rows[pivot][j])) pivot = i;
    [rows[pivot], rows[j]] = [rows[j], rows[pivot]];
    const p = rows[j];
    if (Math.abs(p[j]) < 1e-13) throw new RangeError('Unresolved lifting-line system');
    for (let i = j + 1; i < size; i++) {
      const row = rows[i], factor = row[j] / p[j];
      for (let k = j + 1; k <= size; k++) row[k] -= factor * p[k];
    }
  }
  const a = Array(size);
  for (let j = size - 1; j >= 0; j--) {
    const row = rows[j];
    let rhs = row[size];
    for (let k = j + 1; k < size; k++) rhs -= row[k] * a[k];
    a[j] = rhs / row[j];
    if (!Number.isFinite(a[j])) throw new RangeError('Non-finite Fourier coefficient');
  }
  return a;
}

/**
 * Full span and chords in m. Linear chord by default, or planform "elliptic"
 * with zero tip chord. Root incidence alphaDeg, linear tip increment twistDeg.
 * Stations count interior points across the WHOLE span. +X flow, +Y lift, Z span.
 * lift and drag in N, cd = CDi only. Coefficients at rest are zero-speed limits.
 * fourier[j] is A_(2j+1) for Γ = 2 span speed Σ A_n sin(nθ).
 */
export function aero(config) {
  if (!config || Object.getPrototypeOf(config) !== Object.prototype)
    throw new TypeError('Expected a JSON wing configuration');
  for (const key of Reflect.ownKeys(config)) {
    const field = Object.getOwnPropertyDescriptor(config, key);
    if (!fields.has(key) || !field.enumerable || field.value === undefined)
      throw new TypeError('Invalid wing field: ' + String(key));
  }
  const { span, rootChord, planform = 'linear', alphaDeg, twistDeg = 0,
    speed, density = 1.225, stations = 15 } = config;
  if (planform !== 'linear' && planform !== 'elliptic')
    throw new RangeError('planform must be linear or elliptic');
  const elliptic = planform === 'elliptic';
  const { tipChord = elliptic ? 0 : rootChord } = config;
  range(span, 'span (m)', 1e-6, 1e4);
  range(rootChord, 'rootChord (m)', 1e-6, 1e4);
  range(tipChord, 'tipChord (m)', 0, elliptic ? 0 : 1e4);
  range(alphaDeg, 'alphaDeg', -15, 15);
  range(twistDeg, 'twistDeg', -30, 30);
  range(alphaDeg + twistDeg, 'Tip incidence (deg)', -15, 15);
  range(speed, 'speed (m/s)', 0, 100);
  range(density, 'density (kg/m³)', 1e-9, 1e5);
  if (!Number.isInteger(stations) || stations < 3 || stations > 255)
    throw new RangeError('stations must be an integer from 3 to 255');

  const area = span * (elliptic ? pi * rootChord / 4 : (rootChord + tipChord) / 2);
  const aspectRatio = span * span / area;
  const q = density * speed * speed / 2;
  const step = pi / (stations + 1);
  // Symmetry eliminates all even harmonics. Multiply the equation by sin θ
  // before solving to avoid the induced-angle denominator near either tip.
  const half = Array.from({ length: Math.ceil(stations / 2) }, (_, i) => {
    const theta = (i + 1) * step, sine = Math.sin(theta);
    const eta = 2 * (i + 1) === stations + 1 ? 0 : Math.cos(theta);
    const chord = elliptic ? rootChord * sine : rootChord * (1 - eta) + tipChord * eta;
    return { theta, sine, eta, chord, incidence: alphaDeg + twistDeg * eta };
  });
  const matrix = half.map(({ theta, sine, chord, incidence }) => {
    const row = new Float64Array(half.length + 1);
    const factor = 2 * span * sine / (pi * chord);
    for (let j = 0; j < half.length; j++) {
      const n = 2 * j + 1;
      row[j] = (factor + n) * Math.sin(n * theta);
    }
    row[half.length] = incidence * rad * sine;
    return row;
  });
  const fourier = solve(matrix);
  const cl = pi * aspectRatio * fourier[0];
  const cd = pi * aspectRatio * fourier.reduce((sum, a, j) => sum + (2*j + 1) * a*a, 0);
  const sections = Array.from({ length: stations }, (_, i) => {
    const mirror = stations - 1 - i;
    const { theta, sine, eta, chord, incidence } = half[Math.min(i, mirror)];
    const z = (i < mirror ? -1 : 1) * eta * span / 2;
    let loading = 0, induced = 0;
    for (let j = 0; j < fourier.length; j++) {
      const n = 2*j + 1;
      const mode = fourier[j] * Math.sin(n * theta);
      loading += mode;
      induced += n * mode;
    }
    induced /= sine;
    const circulation = 2 * span * speed * loading; // m²/s, positive for +Y lift
    const liftPerMetre = density * speed * circulation;
    // weightMetres is the sine quadrature weight, not the station spacing.
    return { position: [0, 0, z], chord, alphaDeg: incidence, inducedDeg: induced / rad,
      cl: 4 * span * loading / chord, circulation, liftPerMetre,
      dragPerMetre: liftPerMetre * induced, weightMetres: span * sine * step / 2 };
  });
  return { area, aspectRatio, lift: q * area * cl, drag: q * area * cd, cl, cd, fourier, sections };
}
