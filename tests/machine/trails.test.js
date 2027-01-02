import test from 'node:test'
import assert from 'node:assert/strict'
import {particleTrails, trailSource} from '../../engine/machine/trails.js'
import {strokeCloud} from '../../engine/stroke-cloud.js'

const particle = (id, x) => ({id, position: [x, -x, 2*x], velocity: [1, -1, 2], mass: 1, charge: -1})
const frame = (time, ...ids) => ({time, particles: ids.map(id => particle(id, time))})

test('stable typed identities, gaps, nonuniform times and XYZ scaling without mutation', () => {
  const input = [frame(0, 'a', 2, '2'), frame(.2), frame(.8, 2, 'a'), frame(3, 'a')]
  const copy = structuredClone(input)
  const result = particleTrails(input, {scale: 10})
  assert.deepEqual(result.map(t => t.id), [2, '2', 'a'])
  assert.deepEqual(result[2].times, [0, .8, 3])
  assert.deepEqual(result[2].points[1], [8, -8, 16])
  assert.deepEqual(result[1].times, [0])
  assert.deepEqual(input, copy)
  for (const f of copy) f.particles.reverse()
  assert.deepEqual(particleTrails(copy, {scale: 10}), result)
  result[2].points[1][0] = 100
  assert.equal(input[2].particles[1].position[0], .8)
  assert.deepEqual(particleTrails([]), [])
})

test('every feasible global budget retains actual samples, endpoints and singletons', () => {
  const input = Array.from({length: 21}, (_, i) => frame(i, 'a', ...(i % 3 ? [] : ['b']), ...(i === 6 ? ['c'] : [])))
  const all = particleTrails(input)
  for (let maxPoints = 5; maxPoints <= 32; maxPoints++) {
    const trails = particleTrails(input, {maxPoints})
    assert.equal(trails.reduce((n, t) => n + t.points.length, 0), Math.min(maxPoints, 29))
    for (const [i, t] of trails.entries()) {
      assert.equal(t.times[0], all[i].times[0])
      assert.equal(t.times.at(-1), all[i].times.at(-1))
      assert.equal(t.times.length, t.points.length)
      t.times.forEach((s, j) => {
        assert.ok(!j || s > t.times[j-1])
        assert.deepEqual(t.points[j], all[i].points[all[i].times.indexOf(s)])
      })
    }
  }
  assert.throws(() => particleTrails(input, {maxPoints: 4}), /maxPoints.*endpoints/)
})

test('default cap is global and keeps first and last samples', () => {
  const input = Array.from({length: 2500}, (_, i) => frame(i, 'x', 'y'))
  for (const t of particleTrails(input)) {
    assert.equal(t.times.length, 2048)
    assert.equal(t.times[0], 0)
    assert.equal(t.times.at(-1), 2499)
  }
})

test('invalid SI samples, duplicate IDs and invalid JSON shapes are rejected', () => {
  for (const change of [{position: [1, 2]}, {position: [1, NaN, 3]}, {velocity: [1, , 2]},
    {velocity: [1, Infinity, 2]}, {velocity: '0'}, {mass: 0}, {mass: null}, {charge: '1'},
    {id: ''}, {id: {}}, {id: 1.5}, {extra: 1}]) {
    const f = frame(0, 'a')
    Object.assign(f.particles[0], change)
    assert.throws(() => particleTrails([f]), /particles\[0\]/)
  }
  assert.throws(() => particleTrails([frame(0, 'a', 'a')]), /duplicate/)
  for (const bad of [null, {}, [null], [frame(1), frame(1)], [frame(3), frame(1)], [frame(NaN)], new Array(1000001)]) {
    assert.throws(() => particleTrails(bad), /frames/)
  }
  for (const options of [null, [], {x: 1}, {scale: 0}, {scale: Infinity}, {maxPoints: 1.1}, {maxPoints: 0}]) {
    assert.throws(() => particleTrails([], options), /particleTrails/)
  }
  assert.throws(() => particleTrails([frame(2, 1)], {scale: Number.MAX_VALUE}), /overflows/)
})

test('native Vision source crosses the stroke boundary without a gap or change of part', () => {
  const [trail] = particleTrails(Array.from({length: 513}, (_, i) => frame(i / 2, 1)))
  const source = trailSource(trail)
  assert.deepEqual(source.strokes.map(s => s.points.length), [512, 2])
  assert.deepEqual(source.strokes[0].points.at(-1), source.strokes[1].points[0])
  const cloud = strokeCloud(source, 128)
  assert.equal(cloud.length, 128 * 12)
  for (let i = 0; i < cloud.length; i += 12) {
    assert.equal(cloud[i+1], -cloud[i])
    assert.equal(cloud[i+2], 2 * cloud[i])
    assert.equal(cloud[i+11], 0)
  }
})

test('stationary samples stay in the trail, Vision requires nonzero length and bounded coordinates', () => {
  const [still] = particleTrails([frame(0, 'a'), {...frame(0, 'a'), time: 1}])
  assert.equal(still.points.length, 2)
  assert.throws(() => trailSource(still), /nonzero/)
  assert.throws(() => trailSource(particleTrails([frame(0, 1), frame(451, 1)])[0]), /900/)
})

test('JSON arrays reject accessors without reading them in either pass or in Vision conversion', () => {
  let reads = 0
  function trap(array) {
    Object.defineProperty(array, 0, {enumerable: true, get() { reads++; return NaN }})
  }
  for (const select of [a => a, a => a[0].particles, a => a[0].particles[0].position, a => a[0].particles[0].velocity]) {
    const input = [frame(0, 'a')]
    trap(select(input))
    assert.throws(() => particleTrails(input), RangeError)
  }
  for (const select of [t => t.points, t => t.points[0], t => t.times]) {
    const [trail] = particleTrails([frame(0, 'a'), frame(1, 'a')])
    trap(select(trail))
    assert.throws(() => trailSource(trail), RangeError)
  }
  assert.equal(reads, 0)
})

test('custom array iterators cannot replace validated particles on the second pass', () => {
  const input = [frame(0, 'a')]
  input[0].particles[Symbol.iterator] = () => { throw Error('iterator executed') }
  assert.throws(() => particleTrails(input), RangeError)
})
