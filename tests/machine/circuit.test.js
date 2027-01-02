import test from 'node:test';
import assert from 'node:assert/strict';
import { compileCircuit } from '../../engine/machine/circuit.js';

const e = (id, kind, a, b, value) => ({ id, kind, a, b, value });
const compile = (elements, dt = .1) => compileCircuit({ elements }, dt);
const source = e('s', 'V', 'in', '0', 10);
const resistor = e('r', 'R', 'in', '0', 2);
const rc = [source, e('r', 'R', 'in', 'out', 2), e('c', 'C', 'out', '0', .5)];
function near(actual, expected, tolerance = 1e-11) {
  assert.ok(Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)),
    `${actual} ≠ ${expected}`);
}

test('partitore in continua, segni, bilancio di potenza e risultati indipendenti', () => {
  const elements = [structuredClone(source), e('r1', 'R', 'in', 'out', 2), e('r2', 'R', 'out', '0', 3)];
  const step = compile(elements);
  elements[0].value = 100;
  const { volts, amps } = step(0);
  assert.deepEqual(volts, { in: 10, out: 6, 0: 0 });
  assert.deepEqual(amps, { s: -2, r1: 2, r2: 2 });
  near(elements.reduce((p, { a, b, id }) => p + (volts[a] - volts[b]) * amps[id], 0), 0);
  volts.out = amps.r1 = 123;
  near(step(1).volts.out, 6);
});

test('sorgenti V e I a tratti, tempo esplicito, generatore tra due nodi', () => {
  const values = [[0, 0], [1, 4], [2, -2]];
  const step = compile([e('i', 'I', '0', 'in', values), resistor, e('v', 'V', 'b', 'in', [[1, 5], [2, 7]])]);
  values[1][1] = 50;
  for (const [t, i, v] of [[0, 0, 5], [.5, 2, 5], [1.5, 1, 6], [3, -2, 7]]) {
    const { volts, amps } = step(t);
    near(volts.in, 2 * i);
    near(volts.b - volts.in, v);
    near(amps.r, i);
    near(amps.i, i);
    near(amps.v, 0);
  }
});

test('transitorio RC, primo passo da zero, ricorrenza e regime', () => {
  const step = compile(rc);
  for (let k = 1; k <= 350; k++) {
    const { volts, amps } = step(k / 10);
    near(volts.out, 10 * (1 - 1.1 ** -k));
    near(amps.c, 5 * 1.1 ** -k);
    near(amps.r, amps.c);
    near(amps.s, -amps.r);
  }
});

test('induttore in serie, segni e limite RL in continua', () => {
  const step = compile([source, e('r', 'R', 'in', 'out', 2), e('l', 'L', 'out', '0', 1)]);
  for (let k = 1; k <= 200; k++) {
    const { volts, amps } = step(k * .1);
    near(amps.l, 5 * (1 - 1.2 ** -k));
    near(volts.out, 10 * 1.2 ** -k);
    near(amps.r, amps.l);
  }
});

test('RLC con elementi tra nodi interni, leggi di ramo e dissipazione numerica', () => {
  const step = compile([e('v', 'V', 'in', '0', [[0, 5], [.1, 0]]),
    e('r', 'R', 'in', 'a', 1), e('l', 'L', 'a', 'b', .05), e('c', 'C', 'b', '0', .002)], .01);
  let i = 0, v = 0, energy = 0;
  for (let k = 0; k < 100; k++) {
    const { amps, volts } = step(k * .01);
    near(amps.l, amps.c);
    near(amps.r, amps.l);
    near(volts.a - volts.b, .05 * (amps.l - i) / .01);
    near(amps.c, .002 * (volts.b - v) / .01);
    i = amps.l;
    v = volts.b;
    const next = .5 * (.05 * i * i + .002 * v * v);
    if (k >= 10) assert.ok(next <= energy);
    energy = next;
  }
});

test('convergenza del primo ordine verso la soluzione continua RC', () => {
  function error(n) {
    const step = compile(rc, 1 / n);
    let result;
    for (let k = 1; k <= n; k++) result = step(k / n);
    return Math.abs(result.volts.out - 10 * (1 - Math.exp(-1)));
  }
  const ratio = error(100) / error(200);
  assert.ok(ratio > 1.98 && ratio < 2.01);
});

test('passo rigido stabile e stato conservato dopo un errore numerico', () => {
  near(compile(rc, 1e8)(0).volts.out, 10, 1e-7);
  const step = compile([e('i', 'I', '0', 'x', [[0, 1], [1, 1e308], [2, 0]]),
    e('c', 'C', 'x', '0', .01)], 1);
  near(step(0).volts.x, 100);
  assert.throws(() => step(NaN), TypeError);
  assert.throws(() => step(1), RangeError);
  near(step(2).volts.x, 100);
});

test('reti singolari, massa mancante, nodo flottante e maglia di tensione', () => {
  assert.throws(() => compile([e('r', 'R', 'x', 'y', 1)]), /singolare.*massa/);
  assert.throws(() => compile([e('i', 'I', '0', 'x', 1), e('r', 'R', 'x', 'y', 1)]), /flottante/);
  assert.throws(() => compile([source, e('s2', 'V', 'in', '0', 10)]), /maglia/);
  assert.throws(() => compile([source, e('a', 'V', 'x', 'in', 2), e('b', 'V', 'x', '0', 4)]), /maglia/);
});

test('limiti inclusivi di 32 nodi con massa e 64 elementi', () => {
  const branches = Array.from({ length: 64 }, (_, i) => e('r' + i, 'R', 'n' + i % 31, '0', 2));
  assert.equal(Object.keys(compile(branches)(0).volts).length, 32);
  assert.throws(() => compile([...branches, source]), /64/);
  assert.throws(() => compile([...branches.slice(0, 31), source]), /32/);
});

test('rifiuta dati non JSON, duplicati, parametri non fisici e segnali malformati', () => {
  for (const dt of [0, -1, NaN, Infinity, '1']) assert.throws(() => compile([source], dt), /dt/);
  for (const bad of [null, {}, { elements: [source], extra: 1 }, { elements: [] }, { elements: [,] }])
    assert.throws(() => compileCircuit(bad, .1));
  assert.throws(() => compile([source, source]), /duplicato/);
  const getter = Object.defineProperty({ ...source }, 'value', { get() { throw Error('getter eseguito'); } });
  assert.throws(() => compile([getter]), TypeError);
  for (const patch of [{ a: '0' }, { id: '' }, { b: 0 }, { kind: 'r' }, { unit: 'Ω' },
    { value: '1' }, { value: NaN }, { value: 0 }, { value: -1 }, { value: [[0, 1]] },
    { kind: 'C', value: -1 }, { kind: 'L', value: 0 }, { kind: 'V', value: [[1, 2], [1, 3]] },
    { kind: 'I', value: [[0, Infinity]] }, { kind: 'V', value: () => 1 }])
    assert.throws(() => compile([{ ...resistor, ...patch }]));
});
