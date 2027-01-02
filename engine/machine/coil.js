// SI, right-handed XYZ (+Y up). Approximate vacuum μ₀/(4π) in T m/A.
const MU = 1e-7;
const KEYS = ['center', 'axis', 'radius', 'turns', 'segments', 'wireRadius'];

function number(x, name) {
  if (!Number.isFinite(x)) throw new TypeError(`${name}: atteso un numero finito`);
  return x;
}

function vector(v, name) {
  if (!Array.isArray(v) || v.length !== 3 || Reflect.ownKeys(v).length !== 4)
    throw new TypeError(`${name}: atteso un array JSON [x, y, z]`);
  const result = [];
  for (let i = 0; i < 3; i++) {
    const d = Object.getOwnPropertyDescriptor(v, i);
    result.push(number(d?.enumerable ? d.value : undefined, `${name}[${i}]`));
  }
  return result;
}

/**
 * Coincident circular turns in vacuum. Positive current follows the right-hand
 * rule around axis. Inputs in m and A, output in T. Magnetoquasistatic only:
 * prescribed instantaneous current, no propagation delay, induction or leads.
 * wireRadius softens |r|³ to (|r|² + wireRadius²)^(3/2), not a conductor model.
 * Midpoint quadrature, 8..4096 intervals on the mirrored half-circle.
 * Near the wire, segments is a minimum, with a hard cap of 4096 samples.
 * Check convergence by increasing segments near a very thin wire.
 */
export function compileCoil(coil) {
  if (!coil || typeof coil !== 'object' || Array.isArray(coil) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(coil)))
    throw new TypeError('coil: atteso un oggetto JSON');
  for (const key of Reflect.ownKeys(coil)) {
    const d = Object.getOwnPropertyDescriptor(coil, key);
    if (!KEYS.includes(key) || !d.enumerable || !('value' in d) || d.value === undefined)
      throw new TypeError(`coil.${String(key)}: proprietà non valida`);
  }
  const get = (key, fallback) => Object.hasOwn(coil, key) ? coil[key] : fallback;
  const center = vector(get('center'), 'coil.center (m)');
  const axis = vector(get('axis'), 'coil.axis');
  const R = number(get('radius'), 'coil.radius (m)');
  const turns = number(get('turns'), 'coil.turns');
  const N = number(get('segments', 64), 'coil.segments');
  const w = number(get('wireRadius', 0), 'coil.wireRadius (m)');
  if (R <= 0) throw new RangeError('coil.radius: atteso un raggio > 0 m');
  if (w < 0 || w >= R) throw new RangeError('coil.wireRadius: richiesto 0 ≤ wireRadius < radius (m)');
  if (!Number.isSafeInteger(turns) || turns < 1) throw new RangeError('coil.turns: atteso un intero positivo sicuro');
  if (!Number.isInteger(N) || N < 8 || N > 4096) throw new RangeError('coil.segments: atteso un intero da 8 a 4096');
  const scale = Math.max(...axis.map(Math.abs));
  if (!scale) throw new RangeError('coil.axis: asse nullo');
  const length = Math.hypot(...axis.map(x => x / scale));
  const n = axis.map(x => x / scale / length);
  const u = new Float64Array(N), v = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const half = (i + .5) * Math.PI / (2 * N);
    u[i] = Math.cos(half) ** 2;
    v[i] = Math.sin(half) ** 2;
  }
  const coefficient = 2 * Math.PI * MU * turns;

  return function sample(position, current) {
    const p = vector(position, 'position (m)');
    number(current, 'current (A)');
    if (!current) return [0, 0, 0];
    for (let i = 0; i < 3; i++) p[i] -= center[i];
    const z = n[0] * p[0] + n[1] * p[1] + n[2] * p[2];
    const radial = p.map((x, i) => x - z * n[i]);
    const rho = Math.hypot(...radial);
    const near = Math.hypot(R - rho, z, w), far = Math.hypot(R + rho, z, w);
    if (!Number.isFinite(far)) throw new RangeError('coil: distanza fuori intervallo numerico');
    if (!w && near <= 16 * Number.EPSILON * R)
      throw new RangeError('coil: campo singolare sul filo ideale, usare wireRadius > 0 m');

    // Biot-Savart numerator in the meridian plane: R [z cos θ, R − ρ cos θ].
    const q = near / far;
    let axial = 0, radialField = 0;
    if (q < .25) {
      // tan(θ/2) = q sinh(t) resolves the narrow peak even when q ≪ 1/N².
      // W = near² far (dθ/dt) / distance³ = 2 hypot(1,q sinh t) / cosh² t.
      // Stop 32 exponential lengths beyond q sinh(t) ≈ 1.
      if (q === 0) throw new RangeError('coil: wireRadius troppo piccolo rispetto al raggio');
      const end = Math.LN2 - Math.log(q) + 32;
      const count = Math.min(4096, Math.max(N, Math.ceil(end * 4)));
      const step = end / count;
      const offset = (R - rho) / near;
      const decay = Math.exp(-step);
      // Advance exp(−t) instead of evaluating hyperbolic functions per node.
      for (let i = 0, e = Math.sqrt(decay); i < count; i++, e *= decay) {
        const inv = 2 * e / (1 + e * e);
        const tanh = (1 - e * e) / (1 + e * e);
        const h = Math.hypot(inv, q * tanh);
        const W = 2 * h * inv;
        // h = hypot(1,q sinh t) / cosh t. Compute W(1−cos θ)/q directly.
        const correction = 4 * q * tanh * tanh * (inv / h);
        axial += offset * W + (rho / far) * correction;
        radialField += W - q * correction;
      }
      axial *= step / Math.PI;
      radialField *= step / Math.PI;
    } else {
      // Elsewhere integrate directly. Subtract the zero-mean cos θ term
      // before summing to preserve the distant dipole field.
      const k = 4 * (R / far) * (rho / far);
      for (let i = 0; i < N; i++) {
        const c = u[i] - v[i];
        const d = Math.sqrt(1 - k * u[i]); // distance / far
        const W = q * q / (d * d * d);
        // (1/d³ − 1) = (1 − d²)(1 + d + d²) / ((1 + d)d³)
        const weightedCos = c * W * k * u[i] * (1 + d + d * d) / (1 + d);
        axial += R / near * W - rho / near * weightedCos;
        radialField += weightedCos;
      }
      axial /= N;
      radialField /= N;
    }
    radialField *= z / near;
    const ratio = current / near;
    const gain = Number.isFinite(ratio)
      ? coefficient * (R / far) * ratio
      : coefficient * (R / far) * current / near;
    const B = n.map((x, i) => gain * (axial * x + (rho ? radialField * (radial[i] / rho) : 0)));
    if (!B.every(Number.isFinite)) throw new RangeError('coil: campo fuori intervallo numerico');
    return B.map(x => x || 0);
  };
}
