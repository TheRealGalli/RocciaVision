// Vacuum permeability (H/m), consistent with the machine field and coil models.
const MU0 = 4e-7 * Math.PI;
const MAX_CELLS = 32768, MAX_SIDE = 64, TOL = 1e-9;

function read(obj, key, label) {
  const d = Object.getOwnPropertyDescriptor(obj, key);
  if (!d?.enumerable || !('value' in d)) throw new TypeError(`${label}: dato JSON mancante o non valido`);
  return d.value;
}

function numbers(input, n, label) {
  if (!Array.isArray(input) || input.length !== n || Reflect.ownKeys(input).length !== n + 1)
    throw new TypeError(`${label}: atteso un array JSON di ${n} numeri`);
  return Array.from({ length: n }, (_, i) => {
    const x = read(input, i, `${label}[${i}]`);
    if (!Number.isFinite(x)) throw new TypeError(`${label}[${i}]: atteso un numero finito`);
    return x;
  });
}

function peak(values) {
  let high = 0;
  for (let i = 0; i < values.length; i++) high = Math.max(high, Math.abs(values[i]));
  return high;
}

/**
 * Current-free linear isotropic magnetostatics, right-handed XYZ (+Y up).
 * Cubic cells dx (m), index x + nx*(y + ny*z), 1..64 per axis, ≤32768 cells.
 * Relative permeability contrast ≤10¹². At most min(1024, floor(2²³/n))
 * CG steps. The stopping threshold is a relative face-flux imbalance of 1e-9.
 * Scalar potential drops by field (A/m) * nx*dx between the two X faces.
 * Insulated Y/Z faces. No saturation, hysteresis or exterior fringing model.
 * H (A/m) and B (T) average both opposing faces per cell, in XYZ order.
 * fluxResidual (Wb) is the largest absolute net outward cell flux. residual
 * divides it by the largest absolute single-face flux. fluxIn/Out (Wb) are
 * signed along +X. Check converged before using the bounded iteration result.
 */
export function magnet(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(config)) || Reflect.ownKeys(config).length !== 4)
    throw new TypeError('magnet: atteso un oggetto JSON con shape, dx, muR, field');
  const get = key => read(config, key, key);
  const shape = numbers(get('shape'), 3, 'shape');
  const [nx, ny, nz] = shape, n = nx * ny * nz;
  if (shape.some(x => !Number.isInteger(x) || x < 1 || x > MAX_SIDE) || n > MAX_CELLS)
    throw new RangeError('shape: da 1 a 64 celle per asse, massimo 32768 celle totali');
  const dx = get('dx'), field = get('field');
  if (!Number.isFinite(dx) || dx <= 0 || !Number.isFinite(dx * dx) || dx * dx === 0)
    throw new RangeError('dx: passo positivo in m con area rappresentabile');
  if (!Number.isFinite(field)) throw new TypeError('field: atteso un numero finito in A/m');
  const mu = numbers(get('muR'), n, 'muR');
  if (mu.some(x => x <= 0)) throw new RangeError('muR: permeabilità relative strettamente positive');
  const maxMu = peak(mu);
  for (let i = 0; i < n; i++) {
    mu[i] /= maxMu;
    if (mu[i] < 1e-12) throw new RangeError('muR: contrasto massimo 10¹² tra materiali');
  }

  const scale = MU0 * maxMu * field, fluxScale = scale * (dx * dx);
  if (!Number.isFinite(fluxScale) || (field !== 0 && fluxScale === 0))
    throw new RangeError('magnet: scala del flusso fuori intervallo numerico');

  // Solve for u = −potential/(field*dx). The left and right faces are at
  // 0 and nx, half a cell from their centres. One weight per interior face.
  const zeros = () => new Float64Array(n);
  const stride = [1, nx, nx * ny], weight = [zeros(), zeros(), zeros()];
  const u = zeros(), diagonal = zeros();
  for (let i = 0; i < n; i++) {
    const x = i % nx;
    u[i] = x + .5;
    if (x === 0) diagonal[i] += 2 * mu[i];
    if (x === nx - 1) diagonal[i] += 2 * mu[i];
    for (let d = 0; d < 3; d++) {
      if (Math.floor(i / stride[d]) % shape[d] === shape[d] - 1) continue;
      const j = i + stride[d];
      const w = 2 * mu[i] * mu[j] / (mu[i] + mu[j]);
      weight[d][i] = w;
      diagonal[i] += w;
      diagonal[j] += w;
    }
  }

  // Each shared face contributes equal and opposite outward fluxes.
  // Return A*v - rhs for the driven problem, A*v for search directions.
  function apply(v, out, driven) {
    out.fill(0);
    let largest = 0;
    for (let i = 0; i < n; i++) {
      const x = i % nx;
      if (x === 0) {
        const f = 2 * mu[i] * v[i];
        out[i] += f;
        largest = Math.max(largest, Math.abs(f));
      }
      if (x === nx - 1) {
        const f = 2 * mu[i] * (v[i] - (driven ? nx : 0));
        out[i] += f;
        largest = Math.max(largest, Math.abs(f));
      }
      for (let d = 0; d < 3; d++) {
        const w = weight[d][i];
        if (!w) continue;
        const j = i + stride[d], f = w * (v[i] - v[j]);
        out[i] += f;
        out[j] -= f;
        largest = Math.max(largest, Math.abs(f));
      }
    }
    return largest;
  }

  // Jacobi-preconditioned conjugate gradients. Recompute the physical
  // imbalance from the actual potential before reporting convergence.
  const r = zeros(), p = zeros(), Ap = zeros();
  const limit = Math.min(1024, Math.floor(8388608 / n));
  let iterations = 0, previous = 0;
  let largest = field === 0 ? 1 : apply(u, r, true);
  for (let i = 0; i < n; i++) r[i] = -r[i];
  let error = peak(r);
  while (iterations < limit && error > TOL * largest) {
    let rr = 0;
    for (let i = 0; i < n; i++) rr += r[i] * (r[i] / diagonal[i]);
    const beta = previous ? rr / previous : 0;
    for (let i = 0; i < n; i++) p[i] = r[i] / diagonal[i] + beta * p[i];
    apply(p, Ap, false);
    let curvature = 0;
    for (let i = 0; i < n; i++) curvature += p[i] * Ap[i];
    if (!(curvature > 0) || !Number.isFinite(curvature)) throw new RangeError('magnet: perdita di precisione nel solutore');
    const step = rr / curvature;
    let changed = false;
    for (let i = 0; i < n; i++) {
      const old = u[i];
      u[i] += step * p[i];
      if (u[i] !== old) changed = true;
      r[i] -= step * Ap[i];
    }
    previous = rr;
    iterations++;
    if (!changed) break;
    error = peak(r);
    if (error <= TOL * largest) {
      largest = apply(u, r, true);
      for (let i = 0; i < n; i++) r[i] = -r[i];
      error = peak(r);
      previous = 0;
    }
  }
  if (field !== 0) largest = apply(u, r, true);
  const imbalance = peak(r), residual = imbalance / largest;
  const B = [], H = [];
  let left = 0, right = 0;
  for (let i = 0; i < n; i++) {
    const input = i % nx === 0 ? 2 * mu[i] * u[i] : 0;
    const output = i % nx === nx - 1 ? 2 * mu[i] * (nx - u[i]) : 0;
    left += input;
    right += output;
    const faceMean = stride.map((s, d) => {
      const lo = weight[d][i - s] ? weight[d][i - s] * (u[i] - u[i - s]) : d === 0 ? input : 0;
      const hi = weight[d][i] ? weight[d][i] * (u[i + s] - u[i]) : d === 0 ? output : 0;
      return .5 * (lo + hi);
    });
    B.push(faceMean.map(f => f === 0 || !field ? 0 : scale * f));
    H.push(faceMean.map(f => f === 0 || !field ? 0 : field * (f / mu[i])));
  }
  const fluxResidual = Math.abs(fluxScale) * imbalance;
  const fluxIn = fluxScale * left, fluxOut = fluxScale * right;
  if (![residual, fluxResidual, fluxIn, fluxOut].every(Number.isFinite) ||
      B.some(v => !v.every(Number.isFinite)) || H.some(v => !v.every(Number.isFinite)))
    throw new RangeError('magnet: campo o flusso fuori intervallo numerico');
  return { H, B, fluxIn, fluxOut, fluxResidual, residual, iterations, converged: residual <= TOL };
}
