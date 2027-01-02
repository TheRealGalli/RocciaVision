import test from 'node:test'
import assert from 'node:assert/strict'
import { designCloud } from '../../engine/design-3d.js'
import { compileBuild } from '../../engine/machine/build.js'

const point = (x, id) => [x, 2, -0, 0.8, 1, 0, 0, 0.5, 0.25, 0.5, 1, id]
const rest = new Float32Array([...point(1, 7), ...point(-3, 0), ...point(5, 42)])
const stage = { parts: [7, 42], start: 0.25, end: 0.75, from: [2, -4, 1], turn: [0, 0, 90] }
const xyz = (cloud, i) => Array.from(cloud.subarray(i, i + 3))
const bits = a => new Uint32Array(a.buffer, a.byteOffset, a.length)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' != ' + b)

test('group pivots about one centroid, rotates normals and keeps fixed rows and attributes', () => {
  const pose = compileBuild(rest, [stage])
  const entry = pose(0)
  assert.deepEqual(entry, pose(0.25))
  assert.deepEqual(xyz(entry, 0), [5, -4, 1])
  assert.deepEqual(xyz(entry, 24), [5, 0, 1])
  assert.deepEqual(xyz(entry, 4), [0, 1, 0])
  assert.deepEqual(bits(entry).slice(12, 24), bits(rest).slice(12, 24))
  for (const i of [0, 24]) {
    for (const k of [3, 7, 8, 9, 10, 11]) assert.equal(bits(entry)[i + k], bits(rest)[i + k])
  }
  for (const p of [0.26, 0.37, 0.5, 0.65, 0.74]) {
    const a = pose(p)
    near(Math.hypot(...xyz(a, 4)), 1)
    near(Math.hypot(...xyz(a, 0).map((v, k) => v - a[24 + k])), 4)
    for (let k = 0; k < 3; k++) near(a[k + 24] - a[k], 4 * a[k + 4])
  }
  near(pose(0.5)[0], 4 - Math.SQRT2)
  assert.deepEqual(bits(pose(0.75)), bits(rest))
})

test('absolute time, overlapping stages, smooth settling, rewind and independent frames', () => {
  const cloud = rest.slice()
  const stages = [structuredClone(stage), { parts: [0], start: 0, end: 0.5, from: [8, 0, 0] }]
  const pose = compileBuild(cloud, stages)
  const frame = pose(0.25)
  assert.equal(frame[12], 1)
  assert.equal(pose(0.5)[12], -3)
  assert.equal(pose(0.4999)[12], -3)
  assert.deepEqual(bits(pose(1)), bits(rest))
  assert.deepEqual(bits(cloud), bits(rest))
  stages[0].from.fill(90)
  stages[0].turn.fill(0)
  cloud.fill(0)
  pose(1).fill(0)
  assert.deepEqual(bits(pose(0.25)), bits(frame))
  assert.deepEqual(bits(pose(1)), bits(rest))
  assert.deepEqual(bits(compileBuild(rest, [])(0.4)), bits(rest))
})

test('right-handed fixed XYZ degrees, including complete revolutions', () => {
  const pose = compileBuild(rest, [{ ...stage, turn: [90, 90, 0] }])
  assert.deepEqual(xyz(pose(0), 4), [0, 0, -1])
  const spin = compileBuild(rest, [{ ...stage, turn: [0, 0, 360] }])
  assert.deepEqual(xyz(spin(0.5), 4), [-1, 0, 0])
})

test('native designCloud from a synthetic two-part design ends bit-identical', () => {
  const cloud = designCloud({ design: { unit: 'm', parts: [
    { name: 'base', part: 0, size: [1, 1, 1], at: [0, 0, 0] },
    { name: 'top', part: 9, radius: 0.25, at: [0, 0.75, 0] }
  ] } }, 128)
  const pose = compileBuild(cloud, [{ ...stage, parts: [9], turn: [-37, 24, 3] }])
  const frame = pose(0.4)
  assert.ok(frame instanceof Float32Array)
  assert.equal(frame.length, 128 * 12)
  assert.notDeepEqual(frame, cloud)
  for (let i = 0; i < frame.length; i += 12) {
    if (frame[i + 11] === 0) assert.deepEqual(frame.slice(i, i + 12), cloud.slice(i, i + 12))
    near(Math.hypot(...xyz(frame, i + 4)), 1)
  }
  assert.deepEqual(bits(pose(1)), bits(cloud))
})

test('invalid input, duplicate and absent parts, nonfinite transforms', () => {
  for (const bad of [[], new Float32Array(), new Float32Array(11), new Float64Array(12),
    rest.with(11, -1), rest.with(11, 0.5), rest.with(3, Infinity), rest.with(5, NaN)]) {
    assert.throws(() => compileBuild(bad, []), /cloud/)
  }
  for (const patch of [{ parts: [] }, { parts: [7, 7] }, { parts: [8] }, { parts: ['7'] },
    { from: [0, 1] }, { turn: [1, 2, Infinity] }, { turn: undefined }, { from: [0, 0, '0'] },
    { start: -1 }, { start: 0.75 }, { end: 2 }, { end: null }, { extra: 1 }]) {
    assert.throws(() => compileBuild(rest, [{ ...stage, ...patch }]))
  }
  for (const bad of [null, Array(1), Array(257).fill(stage), [stage, stage], [null]]) {
    assert.throws(() => compileBuild(rest, bad))
  }
  assert.throws(() => compileBuild(rest, [{ ...stage, get turn() { assert.fail() } }]), /JSON/)
  const pose = compileBuild(rest, [stage])
  for (const p of [NaN, -0.1, 1.1, '1', Infinity]) assert.throws(() => pose(p), /progress/)
  const overflow = compileBuild(rest.with(0, 3e38), [{ parts: [7], from: [3e38, 0, 0], start: 0, end: 1 }])
  assert.throws(() => overflow(0), /Float32/)
})
