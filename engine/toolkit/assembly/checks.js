import { apply, euler } from './rotation.js';

const coaxialAngleDeg = 1e-6;
const fields = new Set(['kind', 'a', 'b', 'target', 'tolerance']);
const axisY = object => apply(euler(object.rotation), [0, 1, 0]);
const crossLength = ([x, y, z], [u, v, w]) =>
  Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u);

// atan2 conserva anche gli scarti molto piccoli. Il verso di Y non conta.
function parallelError(a, b) {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return Math.atan2(crossLength(a, b), Math.abs(dot)) * (180 / Math.PI);
}

// Il foro di sleeve è l'intersezione dei semipiani interni dei settori.
// Con assi paralleli, il gioco è la minima distanza del disco da un lato.
function bore(a, b, ring, shaft, target, tolerance) {
  const axis = ring.axis;
  const angleDeg = parallelError(axis, axisY(shaft));
  const result = {kind:'bore', a, b, value:null, target, tolerance, angleDeg, overlap:null, pass:false};
  if (angleDeg > 1e-10) return {...result, status:'unresolved'};
  const delta = shaft.center.map((v, k) => v - ring.center[k]);
  const dot = v => delta[0]*v[0] + delta[1]*v[1] + delta[2]*v[2];
  const y = dot(axis), half = shaft.size[1]/2, h = ring.height/2;
  result.overlap = Math.max(0, Math.min(h, y+half) - Math.max(-h, y-half));
  if (result.overlap <= tolerance) return {...result, status:'noOverlap'};
  const offset = Math.max(...ring.normals.map(dot));
  const gap = ring.radius - offset - shaft.size[0]/2;
  const pass = gap >= target - tolerance;
  const status = gap < -tolerance ? 'interference' : !pass ? 'belowMinimum'
    : gap <= tolerance ? 'touching' : 'clear';
  return {...result, value:gap, status, pass};
}

// Gli oggetti sono le primitive già risolte nel sistema mondo di assembly.
// Solo parallel misura in gradi, distance e coaxial usano le unità dei centri.
export function verify(checks, objects, sleeves = new Map()) {
  if (!Array.isArray(checks) || checks.length > 128)
    throw new TypeError('checks richiede un array di massimo 128 controlli');
  if (!checks.length) return [];
  const byId = new Map(objects.map(o => [o.id, o]));
  if (byId.size !== objects.length) throw new RangeError('ID duplicati negli oggetti da verificare');
  return Array.from(checks, (check, i) => {
    const path = 'checks[' + i + ']';
    if (!check || typeof check !== 'object' || Array.isArray(check))
      throw new TypeError(path + ' richiede un oggetto');
    for (const key of Object.keys(check))
      if (!fields.has(key)) throw new TypeError(path + '.' + key + ' non previsto');
    const { kind, a, b, target = 0, tolerance = 1e-8 } = check;
    if (!['distance', 'parallel', 'coaxial', 'bore'].includes(kind))
      throw new TypeError(path + '.kind richiede distance, parallel, coaxial o bore');
    for (const key of ['a', 'b']) {
      const id = check[key];
      if (typeof id !== 'string' || !id.trim()) throw new TypeError(path + '.' + key + ' richiede un ID');
      const ids = kind === 'bore' && key === 'a' ? sleeves : byId;
      if (!ids.has(id)) throw new RangeError(path + '.' + key + ' non trova ' +
        (ids === sleeves ? 'sleeve ' : 'l’oggetto ') + id);
    }
    if (kind !== 'distance' && kind !== 'bore' && Object.hasOwn(check, 'target'))
      throw new TypeError(path + '.target ammesso solo per distance e bore');
    if (!Number.isFinite(target) || target < 0 || !Number.isFinite(tolerance) || tolerance < 0)
      throw new RangeError(path + ' richiede target e tolerance finiti e non negativi');

    const A = byId.get(a), B = byId.get(b);
    if (kind === 'bore') {
      if (B.shape !== 'cylinder') throw new TypeError(path + '.b richiede cylinder');
      return bore(a, b, sleeves.get(a), B, target, tolerance);
    }
    const delta = B.center.map((v, j) => v - A.center[j]);
    let value, angleDeg;
    if (kind === 'distance') value = Math.hypot(...delta);
    else {
      const axis = axisY(A);
      angleDeg = parallelError(axis, axisY(B));
      value = kind === 'parallel' ? angleDeg : crossLength(axis, delta) / Math.hypot(...axis);
    }
    if (!Number.isFinite(value)) throw new RangeError(path + ' misura fuori intervallo numerico');
    const result = { kind, a, b, value, target, tolerance, pass: Math.abs(value - target) <= tolerance };
    if (kind === 'coaxial') {
      result.angleDeg = angleDeg;
      result.angleToleranceDeg = coaxialAngleDeg;
      result.pass &&= angleDeg <= coaxialAngleDeg;
    }
    return result;
  });
}
