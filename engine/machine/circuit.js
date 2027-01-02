import { compileSignal } from './controls.js';

// Only own, enumerable JSON data properties. Never evaluate an accessor.
function data(obj, key, path) {
  const d = Object.getOwnPropertyDescriptor(obj, key);
  if (!d?.enumerable || !('value' in d)) throw new TypeError(`${path}: dato JSON mancante o non valido`);
  return d.value;
}

function record(obj, keys, path) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(obj)) ||
      Reflect.ownKeys(obj).length !== keys.length)
    throw new TypeError(`${path}: atteso un oggetto JSON con ${keys.join(', ')}`);
  return Object.fromEntries(keys.map(k => [k, data(obj, k, path + '.' + k)]));
}

function list(input, min, max, path) {
  if (!Array.isArray(input)) throw new TypeError(`${path}: atteso un array JSON`);
  if (input.length < min || input.length > max)
    throw new RangeError(`${path}: numero di voci richiesto ${min}–${max}`);
  if (Reflect.ownKeys(input).length !== input.length + 1)
    throw new TypeError(`${path}: array JSON con lacune o proprietà aggiunte`);
  return Array.from({ length: input.length }, (_, i) => data(input, i, `${path}[${i}]`));
}

function name(s, path) {
  if (typeof s !== 'string' || !s.trim() || s !== s.trim() || /[\x00-\x1f]/.test(s))
    throw new TypeError(`${path}: atteso un nome non vuoto senza spazi esterni`);
  return s;
}

function finite(x, label) {
  if (!Number.isFinite(x)) throw new TypeError(`${label}: atteso un numero finito`);
  return x;
}

// Positive R, C and L give finite impedances at each backward Euler step.
// A loop of ideal voltage sources or a current-only cut makes MNA singular.
function topology(nodes, branches) {
  for (const voltageOnly of [true, false]) {
    const parent = nodes.map((_, i) => i);
    function root(i) {
      while (parent[i] !== i) i = parent[i];
      return i;
    }
    for (const { kind, id, a, b } of branches) {
      if (voltageOnly ? kind !== 'V' : kind === 'I') continue;
      const x = root(a), y = root(b);
      if (voltageOnly && x === y)
        throw new RangeError(`Rete singolare: maglia di generatori ideali di tensione presso ${id}`);
      parent[x] = y;
    }
    if (!voltageOnly) {
      const floating = nodes.findIndex((_, i) => root(i) !== root(nodes.length - 1));
      if (floating >= 0) throw new RangeError(`Rete singolare: nodo ${nodes[floating]} flottante rispetto a massa 0`);
    }
  }
}

// LU with partial pivoting. The matrix and row permutation are fixed for dt.
function factor(A) {
  const n = A.length, order = A.map((_, i) => i);
  for (let k = 0; k < n; k++) {
    let pivot = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[pivot][k])) pivot = i;
    [A[k], A[pivot]] = [A[pivot], A[k]];
    [order[k], order[pivot]] = [order[pivot], order[k]];
    if (!A[k][k] || !Number.isFinite(A[k][k]))
      throw new RangeError('Rete singolare o fuori precisione numerica: verificare dt e valori dei componenti');
    for (let i = k + 1; i < n; i++) {
      if (!A[i][k]) continue;
      const multiplier = A[i][k] /= A[k][k];
      for (let j = k + 1; j < n; j++) A[i][j] -= multiplier * A[k][j];
    }
  }
  return rhs => {
    const x = order.map(i => rhs[i]);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < i; j++) x[i] -= A[i][j] * x[j];
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) x[i] -= A[i][j] * x[j];
      x[i] /= A[i][i];
      if (!Number.isFinite(x[i])) throw new RangeError('Soluzione del circuito fuori intervallo numerico');
    }
    return x;
  };
}

/**
 * Linear MNA, 1..64 branches, at most 32 nodes including ground '0'.
 * dt and signal times in s. R in Ω, C in F, L in H, V in V, I in A.
 * Positive drop Va−Vb and current a→b. Initially zero capacitor voltage
 * and inductor current. Each call advances one fixed dt, sampling V and I
 * at the supplied time. To restart from rest, compile a new circuit.
 */
export function compileCircuit(config, dt) {
  return compile(config, dt, false);
}

// Extra series voltage drop on the last branch, the actuator's equivalent
// resistor. Its impedance is fixed for dt, so the same LU factors can be reused.
export function compileLoadedCircuit(elements, dt, output, impedance) {
  list(elements, 1, 63, 'elements');
  const port = {id:'@actuator', kind:'R', a:output, b:'0', value:impedance};
  return compile({elements:[...elements, port]}, dt, true);
}

function compile(config, dt, loaded) {
  if (finite(dt, 'dt (s)') <= 0) throw new RangeError('dt deve essere > 0 s');
  const { elements } = record(config, ['elements'], 'circuit');
  const ids = new Set(), names = new Set();
  const branches = list(elements, 1, 64, 'elements').map((raw, i) => {
    const path = `elements[${i}]`;
    const { id, kind, a, b, value } = record(raw, ['id', 'kind', 'a', 'b', 'value'], path);
    name(id, path + '.id');
    if (ids.has(id)) throw new TypeError(`ID duplicato: ${id}`);
    ids.add(id);
    names.add(name(a, path + '.a'));
    names.add(name(b, path + '.b'));
    if (a === b) throw new TypeError(`${id}: i terminali a e b devono essere distinti`);
    if (!['R', 'C', 'L', 'V', 'I'].includes(kind)) throw new TypeError(`${id}.kind: ammessi R, C, L, V, I`);

    // Each branch gets a current unknown, avoiding current reconstruction
    // by subtracting large history terms. Stamp α(Va−Vb) − βI = rhs.
    let alpha = 1, beta = 1, signal;
    if (kind === 'V' || kind === 'I') {
      const input = typeof value === 'number' ? value : list(value, 1, 256, id + '.value')
        .map((pair, j) => list(pair, 2, 2, `${id}.value[${j}]`));
      signal = compileSignal(input);
      if (kind === 'V') beta = 0;
      else alpha = 0;
    } else {
      if (finite(value, id + '.value') <= 0) throw new RangeError(`${id}: ${kind} deve essere positivo`);
      const numerator = kind === 'C' ? dt : value;
      const denominator = kind === 'L' ? dt : kind === 'C' ? value : 1;
      const norm = Math.max(numerator, denominator);
      alpha = denominator / norm;
      beta = numerator / norm;
      if (!alpha || !beta) throw new RangeError(`${id}: impedenza fuori intervallo numerico`);
    }
    return { id, kind, a, b, alpha, beta, signal };
  });
  if (!names.has('0')) throw new RangeError('Rete singolare: manca la massa 0');
  if (names.size > 32) throw new RangeError('Massimo 32 nodi inclusa la massa 0');
  names.delete('0');
  const nodes = [...names, '0'], ground = nodes.length - 1;
  const n = ground + branches.length;
  const matrix = Array.from({ length: n }, () => new Float64Array(n));
  branches.forEach((e, i) => {
    e.a = nodes.indexOf(e.a);
    e.b = nodes.indexOf(e.b);
    const row = ground + i;
    matrix[row][row] = -e.beta;
    for (const [j, sign] of [[e.a, 1], [e.b, -1]]) {
      if (j === ground) continue;
      matrix[j][row] = sign;
      matrix[row][j] = sign * e.alpha;
    }
  });
  topology(nodes, branches);
  const solve = factor(matrix);
  let history = new Float64Array(n);
  return function step(timeSeconds, drop) {
    finite(timeSeconds, 'timeSeconds (s)');
    const rhs = history.slice();
    branches.forEach(({ signal, kind }, i) => {
      if (signal) rhs[ground + i] = (kind === 'I' ? -1 : 1) * signal(timeSeconds);
    });
    if (loaded) rhs[n-1] = branches.at(-1).alpha * finite(drop, 'actuator drop');
    const x = solve(rhs);
    const voltage = i => i === ground ? 0 : x[i];
    const volts = Object.fromEntries(nodes.map((node, i) => [node, voltage(i) || 0]));
    const amps = Object.fromEntries(branches.map(({ id, kind, alpha, beta, a, b }, i) => {
      const j = ground + i;
      if (kind === 'C') rhs[j] = alpha * (voltage(a) - voltage(b));
      if (kind === 'L') rhs[j] = -beta * x[j];
      if (!Number.isFinite(rhs[j])) throw new RangeError(`${id}: stato fuori intervallo numerico`);
      return [id, x[j] || 0];
    }));
    history = rhs;
    return { volts, amps };
  };
}
