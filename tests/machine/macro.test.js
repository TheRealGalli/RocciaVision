import test from 'node:test';
import assert from 'node:assert/strict';
import { compileFocus, partCentroid } from '../../engine/machine/macro.js';

const key = (time, eye = [0, 0, 0.05], target = [0, 0, 0]) => ({ time, eye, target });
const near = (x, y, tolerance = 1e-10) => assert.ok(Math.abs(x - y) < tolerance, `${x} vs ${y}`);

test('single key holds, independent of mutations to input and output', () => {
  const k = key(1, [0.003, 0.004, 0]);
  const focus = compileFocus([k]);
  k.eye[0] = 8;
  focus(1).target[0] = 9;
  for (const t of [-1, 1, 10]) {
    const p = focus(t);
    assert.deepEqual(p.eye, [0.003, 0.004, 0]);
    assert.deepEqual(p.target, [0, 0, 0]);
    near(p.distance, 0.005);
  }
});

test('nonuniform knots share nonzero velocities in m/s, including focus distance', () => {
  const keys = [0, 0.25, 2, 2.5].map(t => key(t, [2*t, t, 3+t], [2*t, t, t/2]));
  const focus = compileFocus(keys);
  for (const { time, eye, target } of keys) {
    assert.deepEqual(focus(time), { eye, target, distance: 3 + time/2 });
    const h = 1e-7;
    const values = t => { const p = focus(t); return [...p.eye, ...p.target, p.distance]; };
    const velocity = time === 0 || time === 2.5 ? Array(7).fill(0) : [2, 1, 1, 2, 1, 0.5, 0.5];
    const centre = values(time);
    for (const dt of [-h, h]) {
      values(time + dt).forEach((value, i) => near((value - centre[i]) / dt, velocity[i], 3e-6));
    }
  }
  assert.deepEqual(focus(3), focus(2.5));
  assert.deepEqual(focus(-1), focus(0));
});

test('a changing speed uses time-weighted slopes and preserves a stationary detail', () => {
  const focus = compileFocus([0, 1, 5, 5, 2].map((x, i) => key([0, 1, 3, 4, 5][i], [x, 0, 1])));
  near((focus(1.000001).eye[0] - focus(0.999999).eye[0]) / 0.000002, 9 / 7, 3e-6);
  assert.deepEqual(focus(3.21), focus(3));
  assert.ok(focus(4.5).eye[0] < 5);
  assert.deepEqual(focus(4.5), focus(4.5));
});

test('short orbit through an intermediate view stays finite and follows its target', () => {
  const focus = compileFocus([key(0, [0.01, 0, 0]), key(0.3, [0, 0, 0.01], [0, 0.001, 0]),
    key(1, [-0.01, 0, 0])]);
  for (let i = 0; i <= 100; i++) {
    const { eye, target, distance } = focus(i / 100);
    assert.ok(distance > 0 && distance < 0.02);
    near(distance, Math.hypot(...eye.map((x, j) => x - target[j])));
  }
});

test('rejects coincident keys and detects an off-centre collision between keys', () => {
  assert.throws(() => compileFocus([key(0, [0, 0, 0])]), /separation/);
  assert.throws(() => compileFocus([key(0, [1, 0, 0]), key(1, [-2, 0, 0])]), /segment/);
  const passage = compileFocus([key(0, [1, 1, 0]), key(1, [-2, -1, 0])]);
  near(passage(0.5).distance, 0.5);
});

test('strict JSON shapes, chronological keys, finite sampling and count boundaries', () => {
  for (const bad of [null, [], Array(2), [null], [key(0), key(0)], [key(2), key(1)],
    [key('1')], [key(Infinity)], [key(0, [1, 2])], [key(1, [0, 1, NaN])],
    [key(1, [0, 1, 0], Array(3))], [key(1, [1, 2, 3], [0, '0', 0])],
    [{...key(0), extra: 1}], Array(257).fill(key(0))]) assert.throws(() => compileFocus(bad));
  const focus = compileFocus(Array.from({ length: 256 }, (_, i) => key(i)));
  for (const t of ['1', null, Infinity, NaN]) assert.throws(() => focus(t), /time/);
  assert.equal(focus(125.1).distance, 0.05);
});

test('RVP stride 12, noncontiguous part, offset view and conversion to metres', () => {
  const data = new Float32Array(48).subarray(12);
  data.set([1, 2, 3, 100, 1, 0, 0, 0, 0, 0, 0, 7]);
  data.set([100, 101, 102, 7, 0, 1, 0, 0, 0, 0, 7, 0], 12);
  data.set([3, 4, 7, 200, 1, 0, 0, 0, 0, 0, 0, 7], 24);
  const before = data.slice();
  assert.deepEqual(partCentroid(data, 7, 0.001), [0.002, 0.003, 0.005]);
  assert.deepEqual(partCentroid(data, 0), [100, 101, 102]);
  assert.deepEqual(data, before);
  assert.throws(() => partCentroid(data, 8), /Missing/);
});

test('rejects malformed clouds, invalid scale, coordinates and part IDs', () => {
  const cloud = new Float32Array(12);
  for (const bad of [[], new Float32Array(11), new Float64Array(12), new Float32Array(0)])
    assert.throws(() => partCentroid(bad, 0), /Float32/);
  for (const id of [-1, 0.5, '0', 2**24]) assert.throws(() => partCentroid(cloud, id), /ID/);
  for (const scale of [0, Infinity, -1, '1']) assert.throws(() => partCentroid(cloud, 0, scale), /metres/);
  cloud[1] = NaN;
  assert.throws(() => partCentroid(cloud, 0), /centroid/);
  cloud[11] = 1.5;
  assert.throws(() => partCentroid(cloud, 0), /ID/);
});
