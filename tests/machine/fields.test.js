import test from 'node:test';
import assert from 'node:assert/strict';
import { compileField } from '../../engine/machine/fields.js';

const O = [0, 0, 0];
const charge = { at: O, q: 1e-9 };
const dipole = { at: O, moment: [0, 2, 0] };
const scale = (v, k) => v.map(x => x * k);
const add = (a, b) => a.map((x, i) => x + b[i]);
function near(actual, expected, tolerance = 1e-12) {
  assert.equal(actual.length, 3);
  const maxError = tolerance * Math.max(...expected.map(Math.abs));
  actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) <= maxError, `${actual} ≠ ${expected}`));
}

test('campi nulli, uniformi e copie indipendenti', () => {
  assert.deepEqual(compileField()(O), { E: O, B: O });
  const field = { electric: [1, 2, 3], magnetic: [4, 5, 6] };
  const sample = compileField(field);
  field.electric[0] = 90;
  sample(O).B[1] = 0;
  assert.deepEqual(sample([4, -2, 1]), { E: [1, 2, 3], B: [4, 5, 6] });
});

test('Coulomb in V/m, segno, traslazione, parità dispari e legge 1/r²', () => {
  const at = [5, -2, 3];
  const sample = compileField({ charges: [{ at, q: -1e-9 }] });
  const E = sample(add(at, [3, 4, 0])).E;
  near(E, scale([.6, .8, 0], -8.9875517923 / 25));
  near(sample(add(at, [-3, -4, 0])).E, scale(E, -1));
  near(sample(add(at, [6, 8, 0])).E, scale(E, .25));
});

test('dipolo in T, asse +Y, piano equatoriale, parità pari e legge 1/r³', () => {
  const sample = compileField({ dipoles: [dipole] });
  near(sample([0, 1, 0]).B, [0, 4e-7, 0]);
  near(sample([1, 0, 0]).B, [0, -2e-7, 0]);
  near(sample([0, 0, 1]).B, [0, -2e-7, 0]);
  const B = sample([1, 1, 1]).B;
  near(B, scale([1, 0, 1], 2e-7 / Math.sqrt(27)));
  near(sample([-1, -1, -1]).B, B);
  near(sample([2, 2, 2]).B, scale(B, .125));
});

test('sovrapposizione E e B, sorgenti opposte e configurazione immutata', () => {
  const field = {
    charges: [structuredClone(charge), { at: [2,0,0], q: -1e-9 }],
    dipoles: [structuredClone(dipole), { at: [2,0,0], moment: [0,-2,0] }],
    electric: [0, 3, 0], magnetic: [0, 0, 4e-7]
  };
  const sample = compileField(field);
  const p = [1, 0, 0];
  const before = sample(p);
  near(before.E, [17.9751035846, 3, 0]);
  near(before.B, [0, 0, 4e-7]);
  field.charges[0].at[0] = 1;
  field.dipoles[0].moment[1] = 5;
  assert.deepEqual(sample(p), before);
  assert.deepEqual(p, [1, 0, 0]);
});

test('sorgenti ideali singolari, sorgenti nulle inerti e raggio positivo', () => {
  assert.throws(() => compileField({ charges: [charge] })(O), /charges\[0\].*singolare/);
  assert.throws(() => compileField({ dipoles: [dipole], softening: 0 })(O), /dipoles\[0\].*singolare/);
  assert.deepEqual(compileField({ charges: [{ at: O, q: 0 }], dipoles: [{ at: O, moment: O }] })(O), { E: O, B: O });
  const sample = compileField({ charges: [charge], dipoles: [dipole], softening: 2 });
  near(sample(O).E, O);
  near(sample(O).B, [0, 5e-8, 0]);
  near(sample([2, 0, 0]).E, [8.9875517923 * 2 / Math.sqrt(8) ** 3, 0, 0]);
  near(sample([2, 0, 0]).B, [0, 1e-7 / Math.sqrt(8) ** 3, 0]);
});

test('il campo magnetico regolarizzato conserva divergenza nulla entro errore numerico', () => {
  const sample = compileField({ dipoles: [dipole], softening: .7 });
  const p = [.4, .3, -.1], h = 1e-5;
  let div = 0;
  for (let i = 0; i < 3; i++) {
    const delta = [0, 0, 0];
    delta[i] = h;
    div += (sample(add(p, delta)).B[i] - sample(add(p, scale(delta, -1))).B[i]) / (2 * h);
  }
  assert.ok(Math.abs(div) < 1e-14);
});

test('input JSON rigorosi, limiti ed errori numerici espliciti', () => {
  for (const bad of [null, [], 1, new Date(), { extra: 1 }, { charges: null }, { dipoles: [,] },
    { electric: [1, 2] }, { magnetic: null }, { softening: undefined }, { softening: '1' },
    { charges: [{ at: O }] }, { charges: [{ ...charge, q: Infinity }] }, { charges: [{ ...charge, unit: 'C' }] },
    { dipoles: [{ at: [1, 2, NaN], moment: O }] }, { dipoles: [{ at: O, moment: 1 }] }]) {
    assert.throws(() => compileField(bad), TypeError);
  }
  for (const p of [undefined, {}, [1, 2, '0'], [0,,0], [1,2,3,4], [Infinity, 0, 0]]) {
    assert.throws(() => compileField()(p), /position/);
  }
  assert.throws(() => compileField({ softening: -1 }), RangeError);
  assert.throws(() => compileField({ charges: Array(4096).fill(charge), dipoles: [dipole] }), /4096/);
  assert.throws(() => compileField({ charges: [charge] })([1e-200, 0, 0]), RangeError);
});

test('la cancellazione di sorgenti intense conserva i campi uniformi deboli', () => {
  const sample = compileField({
    electric: [1e-15, 0, 0], magnetic: [0, 1e-16, 0],
    charges: [{ at: O, q: 1 }, { at: O, q: -1 }],
    dipoles: [{ at: O, moment: [0, 1e3, 0] }, { at: O, moment: [0, -1e3, 0] }]
  });
  assert.deepEqual(sample([.001, 0, 0]), { E: [1e-15, 0, 0], B: [0, 1e-16, 0] });
});
