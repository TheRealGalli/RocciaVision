// Static vacuum fields, SI, right-handed XYZ (+Y up).
const K = 8.9875517923e9; // Coulomb constant, N m²/C²
const M = 1e-7;           // Approximate μ₀/(4π) in T m/A
const MAX_SOURCES = 4096;
const ZERO = [0, 0, 0];

function record(value, path, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new TypeError(`${path}: atteso un oggetto JSON`);
  }
  for (const key of Reflect.ownKeys(value)) {
    const d = Object.getOwnPropertyDescriptor(value, key);
    if (!keys.includes(key) || !d.enumerable || !('value' in d)) {
      throw new TypeError(`${path}.${String(key)}: proprietà non ammessa`);
    }
  }
}

function array(value, path) {
  if (!Array.isArray(value)) throw new TypeError(`${path}: atteso un array JSON`);
  if (Reflect.ownKeys(value).length !== value.length + 1) {
    throw new TypeError(`${path}: atteso un array JSON senza lacune o proprietà aggiunte`);
  }
  for (let i = 0; i < value.length; i++) {
    const d = Object.getOwnPropertyDescriptor(value, i);
    if (!d?.enumerable || !('value' in d)) throw new TypeError(`${path}[${i}]: dato JSON mancante o non valido`);
  }
}

function finite(value, path) {
  if (!Number.isFinite(value)) throw new TypeError(`${path}: atteso un numero finito`);
  return value;
}

function vector(v, path) {
  if (!Array.isArray(v) || v.length !== 3) throw new TypeError(`${path}: atteso [x, y, z]`);
  array(v, path);
  for (let i = 0; i < 3; i++) finite(v[i], `${path}[${i}]`);
  return [v[0], v[1], v[2]];
}

// Neumaier summation keeps weak components when strong sources cancel.
function accumulate(sum, residual, i, value) {
  const x = sum[i], next = x + value;
  residual[i] += Math.abs(x) >= Math.abs(value) ? (x - next) + value : (value - next) + x;
  sum[i] = next;
}

/**
 * Compile at most 4096 charges (q in C) and magnetic dipoles (moment in A m²).
 * Positions, at and softening a >= 0 are metres. Returns E in V/m and B in T.
 * a=0 gives ideal sources, singular at their centres. Zero sources are inert.
 * For a>0 use s=hypot(r,a) in potentials φ=Kq/s and A=M(m×r)/s³.
 * B is curl A, including the core term, so the regularization preserves div B=0.
 * Finite JS numbers only. Unrepresentable distances or fields raise RangeError.
 */
export function compileField(field = {}) {
  record(field, 'field', ['electric', 'magnetic', 'softening', 'charges', 'dipoles']);
  const get = (key, fallback) => Object.hasOwn(field, key) ? field[key] : fallback;
  const electric = vector(get('electric', ZERO), 'field.electric (V/m)');
  const magnetic = vector(get('magnetic', ZERO), 'field.magnetic (T)');
  const a = finite(get('softening', 0), 'field.softening (m)');
  if (a < 0) throw new RangeError('field.softening: deve essere ≥ 0 m');
  const charges = get('charges', []), dipoles = get('dipoles', []);
  if (!Array.isArray(charges) || !Array.isArray(dipoles)) throw new TypeError('field.charges e field.dipoles devono essere array');
  if (charges.length + dipoles.length > MAX_SOURCES) throw new RangeError(`field: massimo ${MAX_SOURCES} sorgenti totali`);

  const sources = [];
  for (const [kind, list, key] of [['charges', charges, 'q'], ['dipoles', dipoles, 'moment']]) {
    array(list, 'field.' + kind);
    for (let i = 0; i < list.length; i++) {
      const row = list[i], path = `field.${kind}[${i}]`;
      record(row, path, ['at', key]);
      if (!Object.hasOwn(row, 'at') || !Object.hasOwn(row, key)) throw new TypeError(`${path}: richiesti at e ${key}`);
      const at = vector(row.at, path + '.at (m)');
      const q = key === 'q' ? finite(row.q, path + '.q (C)') : 0;
      const m = key === 'moment' ? vector(row.moment, path + '.moment (A m²)') : null;
      if (q || m?.some(Boolean)) sources.push({ at, q, m, path });
    }
  }

  return function sample(position) {
    const p = vector(position, 'position (m)');
    const E = electric.slice(), B = magnetic.slice();
    if (!sources.length) return { E, B };
    const u = [0, 0, 0], dE = [0, 0, 0], dB = [0, 0, 0];
    for (const { at, q, m, path } of sources) {
      for (let i = 0; i < 3; i++) u[i] = p[i] - at[i];
      const s = Math.hypot(u[0], u[1], u[2], a);
      if (s === 0) throw new RangeError(`${path}: campo singolare al centro, usare softening > 0 m`);
      if (!Number.isFinite(s)) throw new RangeError(`${path}: distanza fuori intervallo numerico`);
      for (let i = 0; i < 3; i++) u[i] /= s;
      if (m) {
        const dot = m[0] * u[0] + m[1] * u[1] + m[2] * u[2];
        const core = 3 * (a / s) ** 2 - 1;
        for (let i = 0; i < 3; i++) accumulate(B, dB, i, M * (3 * u[i] * dot + core * m[i]) / s / s / s);
      } else {
        for (let i = 0; i < 3; i++) accumulate(E, dE, i, (q * u[i] / s / s) * K);
      }
    }
    for (let i = 0; i < 3; i++) {
      E[i] += dE[i];
      B[i] += dB[i];
    }
    if (!E.every(Number.isFinite) || !B.every(Number.isFinite)) {
      throw new RangeError('Campo fuori intervallo numerico, verificare sorgenti e softening');
    }
    return { E, B };
  };
}
