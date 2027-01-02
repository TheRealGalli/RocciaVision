import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSignal, envelopeSignal } from '../../engine/machine/controls.js';

test('constants and single points hold for all finite times', () => {
  for (const signal of [compileSignal(-4), compileSignal([[3, -4]]), envelopeSignal([-4], 20)]) {
    assert.deepEqual([-10, 0, 3, 10].map(signal), [-4, -4, -4, -4]);
  }
});

test('irregular knots, exact endpoints, reverse seeks and input snapshot', () => {
  const keys = [[-1, 2], [1, -6], [1.5, 0], [5, 7]];
  const signal = compileSignal(keys);
  keys[1][1] = 100;
  keys.length = 0;
  assert.deepEqual([6, 5, 3, 1.5, 1.25, 1, 0, -1, -2, 1.25].map(signal),
    [7, 7, 3, 0, -3, -6, -2, 2, 2, -3]);
});

test('all 256 knots and their midpoints are addressable', () => {
  const keys = Array.from({ length: 256 }, (_, i) => [i / 2, i * i]);
  const signal = compileSignal(keys);
  for (let i = 0; i < keys.length; i++) {
    assert.equal(signal(i / 2), i * i);
    if (i) assert.equal(signal(i / 2 - 0.25), (i * i + (i - 1) ** 2) / 2);
  }
  assert.throws(() => compileSignal([...keys, [128, 0]]), RangeError);
});

test('rejects non-JSON numbers, sparse arrays, bad pairs and unordered times', () => {
  for (const bad of [null, false, '1', {}, undefined, NaN, Infinity, -Infinity, [], Array(2),
    [0, 1], [[0]], [[0, 1, 2]], [[0, '2']], [[0, null]], [[NaN, 1]], [[0, Infinity]],
    [[0, 1], [0, 2]], [[1, 1], [0, 2]]]) assert.throws(() => compileSignal(bad));
  for (const signal of [compileSignal(0), compileSignal([[0, 0]]), envelopeSignal([1], 1)]) {
    for (const bad of [null, '0', undefined, Infinity, -Infinity, NaN])
      assert.throws(() => signal(bad), /Time/);
  }
});

test('interpolation stays finite across extreme values and time spans', () => {
  const max = Number.MAX_VALUE;
  const signal = compileSignal([[-max, -max], [max, max]]);
  assert.equal(signal(0), 0);
  assert.equal(signal(-max), -max);
  assert.equal(signal(max), max);
  assert.ok(Number.isFinite(signal(max / 2)));
  assert.equal(envelopeSignal([max, -max], 2)(0.25), 0);
  assert.equal(compileSignal([[0, max], [1, max]])(0.7), max);
});

test('long ramps preserve small offsets on both sides of a knot', () => {
  const ramp = compileSignal([[-1e16, 1e16], [1, 0], [1e16, -1e16]]);
  assert.deepEqual([0, 0.5, 1, 1.5, 2].map(ramp), [1, 0.5, 0, -0.5, -1]);
  const crossing = compileSignal([[-1e16, -1e16], [1, 0.25]]);
  assert.ok(Math.abs(crossing(0) + 0.75) < 1e-14);
  assert.equal(crossing(1), 0.25);
});

test('external envelope uses Hz, preserves scale and copies samples', () => {
  const samples = [0, 4, -2];
  const signal = envelopeSignal(samples, 4);
  samples.fill(9);
  assert.deepEqual([-1, 0, 0.125, 0.25, 0.375, 0.5, 10].map(signal), [0, 0, 2, 4, 1, -2, -2]);
  const dense = Array(301).fill(0);
  dense[29] = 1;
  assert.equal(envelopeSignal(dense, 100)(29 / 100), 1);
});

test('sample bounds, invalid rates and non-finite durations', () => {
  for (const bad of [[], null, '1', [Infinity], [NaN], ['0'], [false], Array(2), Array(1_000_001)])
    assert.throws(() => envelopeSignal(bad, 10), /Envelope/);
  for (const rate of [0, -2, NaN, Infinity, '10', null, undefined])
    assert.throws(() => envelopeSignal([1, 2], rate), /rate/);
  assert.throws(() => envelopeSignal([0, 1], Number.MIN_VALUE), /duration/);
});
