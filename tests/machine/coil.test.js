import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCoil } from '../../engine/machine/coil.js';

const O = [0, 0, 0];
const base = { center: O, axis: [0, 1, 0], radius: .2, turns: 30 };
const mu0 = 4 * Math.PI * 1e-7;
const mul = (v, s) => v.map(x => x * s);
const add = (a, b) => a.map((x, i) => x + b[i]);
function near(actual, expected, tolerance = 2e-12) {
  assert.equal(actual.length, 3);
  const error = Math.hypot(...add(actual, mul(expected, -1)));
  assert.ok(error <= tolerance * Math.hypot(...expected), `${actual} ≠ ${expected}`);
}

test('formula analitica assiale in tesla, centro traslato e asse obliquo', () => {
  const center = [1, -.4, 3], axis = [2, -3, 6];
  const unit = mul(axis, 1 / 7);
  for (const wireRadius of [0, .003]) {
    const sample = compileCoil({ ...base, center, axis, wireRadius });
    for (const z of [-2, -.2, 0, .05, .2, 5]) {
      const field = mu0 * base.turns * 4 * base.radius ** 2 /
        (2 * (base.radius ** 2 + z ** 2 + wireRadius ** 2) ** 1.5);
      near(sample(add(center, mul(unit, z)), 4), mul(unit, field));
    }
  }
});

// Independent full-circle Cartesian midpoint sum, dl × (p - source).
function reference([x, y, z], current, wireRadius, N = 16384) {
  const step = 2 * Math.PI / N;
  const B = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const a = step * (i + .5);
    const X = base.radius * Math.cos(a), Z = -base.radius * Math.sin(a);
    const gain = 1e-7 * current * base.turns * step / Math.hypot(x - X, y, z - Z, wireRadius) ** 3;
    B[0] += gain * X * y;
    B[1] += gain * (-X * (x - X) - Z * (z - Z));
    B[2] += gain * Z * y;
  }
  return B;
}

test('fuori asse e vicino al filo, confronto con quadratura cartesiana indipendente', () => {
  // Check both sides of the change of variables at near/far = 1/4.
  for (const [p, wireRadius = 0] of [
    [[.06, .08, .03]], [[.5, -.11, .13]], [[.195, .003, 0]], [[.2, 0, 0], .002],
    [[.11999, 0, 0]], [[.12001, 0, 0]], [[-.16, -.003, .12], .001]
  ]) {
    const B = compileCoil({ ...base, wireRadius, segments: 1024 })(p, 2);
    const expected = reference(p, 2, wireRadius);
    near(reference(p, 2, wireRadius, 8192), expected, 1e-10);
    near(B, expected, 1e-10);
    near(compileCoil({ ...base, wireRadius })(p, 2), expected, 1e-6);
  }
});

test('simmetria di rotazione, riflessione e campo equatoriale lontano', () => {
  const field = compileCoil(base);
  const [x, y, z] = field([.1, .08, 0], 1);
  assert.ok(x > 0 && y > 0 && z === 0);
  near(field([0, .08, .1], 1), [0, y, x]);
  near(field([.1, -.08, 0], 1), [-x, y, 0]);
  const r = 1e7;
  near(field([r, 0, 0], 1), [0, -1e-7 * base.turns * Math.PI * base.radius ** 2 / r ** 3, 0]);
});

test('corrente istantanea, verso della mano destra e linearità nelle spire', () => {
  const field = compileCoil(base), p = [.14, .03, -.08];
  const initial = field(p, 3);
  near(field(p, -3), mul(initial, -1));
  assert.deepEqual(field(p, 0), O);
  near(compileCoil({ ...base, axis: [0, -4, 0] })(p, 3), mul(initial, -1));
  near(compileCoil({ ...base, turns: 90 })(p, 3), mul(initial, 3));
  assert.deepEqual(field(p, 3), initial);
});

test('filo ideale singolare anche tra i nodi, raggio finito e corrente nulla', () => {
  const p = [.12, 0, .16];
  const sample = compileCoil({ ...base, segments: 9 });
  assert.throws(() => sample(p, 1), /singolare/);
  assert.deepEqual(sample(p, 0), O);
  const B = compileCoil({ ...base, wireRadius: .01 })(p, 1);
  assert.ok(B.every(Number.isFinite) && B[1] > 0);
});

test('precompilazione indipendente dagli input e discretizzazione predefinita', () => {
  const config = structuredClone(base);
  const sample = compileCoil(config);
  config.center[0] = 100;
  config.axis[1] = -1;
  config.turns = 0;
  const p = [.35, .08, -.01];
  assert.deepEqual(sample(p, 1), compileCoil({ ...base, segments: 64 })(p, 1));
  assert.deepEqual(p, [.35, .08, -.01]);
});

test('validazione JSON e limiti espliciti del modello quasi statico', () => {
  for (const patch of [{ axis: O }, { axis: [1,2] }, { center: [1,,3] }, { center: [0, Infinity, 0] },
    { radius: 0 }, { radius: -1 }, { radius: '1' }, { turns: 0 }, { turns: 2.5 }, { turns: 2 ** 53 },
    { wireRadius: -.1 }, { wireRadius: .2 }, { segments: undefined }, { segments: 7 }, { segments: 8.5 },
    { segments: 4097 }, { frequency: 50 }, { time: 1 }]) assert.throws(() => compileCoil({ ...base, ...patch }), /coil/);
  for (const bad of [undefined, null, [], {}, new Date()]) assert.throws(() => compileCoil(bad), TypeError);
  const sample = compileCoil(base);
  for (const bad of [NaN, '2', Infinity, null]) assert.throws(() => sample(O, bad), /current/);
  assert.throws(() => sample([0, 0, NaN], 0), /position/);
  assert.throws(() => compileCoil({ ...base, radius: 1e-300 })(O, 1e40), RangeError);
});

test('vicino al filamento, la componente radiale tende al campo del filo rettilineo', () => {
  const d = 2e-9;
  for (const segments of [64, 1024]) {
    const [radial] = compileCoil({ ...base, segments })([base.radius, d, 0], 2);
    near([radial, 0, 0], [2e-7 * base.turns * 2 / d, 0, 0], 1e-7);
  }
});

test('la corrente e il raggio molto piccoli mantengono il rapporto al centro', () => {
  const sample = compileCoil({ ...base, radius: 1e-320 });
  near(sample(O, 1e-320), [0, mu0 * base.turns / 2, 0]);
});
