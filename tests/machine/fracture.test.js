import test from 'node:test'
import assert from 'node:assert/strict'
import { fracture } from '../../engine/machine/fracture.js'

const zero = [0, 0, 0]
const move = x => [zero, zero, [x, 0, 0]]
const base = {
  nodes: [zero, [0.1, 0, 0], [0.2, 0, 0]], bonds: [[0, 1], [1, 2]],
  area: 0.0001, young: 1e9, strength: 1e6, toughness: 1000, frames: [move(0.003)]
}
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, actual + ' != ' + expected)
}

test('energy governs the example, excessive step length does not create extra work', () => {
  const input = structuredClone(base)
  const result = fracture(input)
  assert.deepEqual(input, base)
  assert.deepEqual(fracture(input), result)
  assert.deepEqual(result.groups, [[0, 1], [2]])
  assert.deepEqual(result.broken, [1])
  assert.deepEqual(result.frames[0].newlyBroken, [1])
  near(result.dissipated, 0.1)
  near(result.frames[0].elastic, 0)
  near(result.frames[0].work, 0.1)
  near(result.frames[0].nodes[2][0], 0.203)
  const fine = fracture({ ...base, frames: Array(30).fill(move(0.0001)) })
  // 0.4 mm passes the strength threshold but stores only 0.08 J.
  near(fine.frames[3].elastic, 0.08)
  assert.deepEqual(fine.frames[3].broken, [])
  assert.deepEqual(fine.frames[4].newlyBroken, [1])
  near(fine.dissipated, result.dissipated)
  assert.deepEqual(fine.groups, result.groups)
})

test('strength governs, unloading before fracture is reversible and compression cannot break a bond', () => {
  const result = fracture({ ...base, strength: 1e7, frames: [
    move(-0.02), move(0.02), move(0.0008), move(0.0002), move(-0.001), move(0.004)
  ] })
  const [compression, rest, tension, failure, unloaded, reloaded] = result.frames
  assert.deepEqual(compression.broken, [])
  near(compression.elastic, 200)
  near(rest.work, 0)
  near(tension.elastic, 0.32)
  assert.deepEqual(tension.groups, [[0, 1, 2]])
  assert.deepEqual(failure.newlyBroken, [1])
  near(failure.dissipated, 0.5)
  for (const f of [unloaded, reloaded]) {
    assert.deepEqual(f.newlyBroken, [])
    assert.deepEqual(f.broken, [1])
    near(f.dissipated, 0.5)
    near(f.elastic, 0)
  }
  assert.deepEqual(tension.broken, [])
})

test('3D lattice preserves a rigid rotation and translation, then separates multiple islands', () => {
  const result = fracture({ ...base,
    nodes: [zero, [1, 0, 0], [0, 1, 0], [0, 0, 1], [3, 0, 0]],
    bonds: [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]],
    frames: [
      [[1, 2, 3], [0, 3, 3], [0, 1, 3], [1, 2, 3], [1, 2, 3]],
      [zero, zero, zero, [0, 0, 0.1], zero],
      [zero, [0, 0.1, 0], zero, zero, zero]
    ]
  })
  const [rigid, split, end] = result.frames
  near(rigid.work, 0)
  assert.deepEqual(rigid.groups, [[0, 1, 2, 3], [4]])
  assert.deepEqual(split.newlyBroken, [2, 4, 5])
  assert.deepEqual(split.groups, [[0, 1, 2], [3], [4]])
  near(split.dissipated, 0.3)
  assert.deepEqual(end.newlyBroken, [0, 3])
  assert.deepEqual(result.groups, [[0, 2], [1], [3], [4]])
  near(result.dissipated, 0.5)
})

test('empty sequence, unconnected nodes and cross-section scaling', () => {
  assert.deepEqual(fracture({ ...base, frames: [] }).groups, [[0, 1, 2]])
  assert.deepEqual(fracture({ ...base, bonds: [] }).groups, [[0], [1], [2]])
  const result = fracture({ ...base, area: 2 * base.area })
  near(result.dissipated, 0.2)
  assert.deepEqual(result.broken, [1])
})

test('rejects invalid topology, materials, singular geometry, non-JSON input and overflow', () => {
  for (const patch of [
    { nodes: [] }, { nodes: [zero, zero, [1, 0, 0]] }, { nodes: [[0, 0, Infinity], zero] },
    { bonds: [[0, 1], [1, 0]] }, { bonds: [[0, 0]] }, { bonds: [[0, 3]] }, { bonds: [[1.5, 2]] },
    { bonds: [[1, 2, 0]] }, { area: 0 }, { young: -1 }, { strength: '3' }, { toughness: NaN },
    { frames: Array(1) }, { frames: [[zero]] }, { frames: [move(null)] }, { frames: [move(1e308), move(1e308)] },
    { frames: Array(4097).fill(move(0)) }, { nodes: Array(300).fill(zero), frames: Array(4000).fill([]) },
    { unexpected: true }
  ]) assert.throws(() => fracture({ ...base, ...patch }))
  assert.throws(() => fracture({ ...base, get strength() { assert.fail() } }), /JSON/)
})

test('the exact tensile energy threshold breaks the bond, even at very small strain', () => {
  const extension = Math.sqrt(2 * base.toughness * 0.1 / base.young)
  assert.deepEqual(fracture({ ...base, frames: [move(extension)] }).broken, [1])
  const tiny = fracture({
    nodes: [zero, [1, 0, 0]], bonds: [[0, 1]], area: 1, young: 1e17,
    strength: 1, toughness: 5e-18, frames: [[zero, [9e-18, 0, 0]], [zero, [1e-18, 0, 0]]]
  })
  assert.deepEqual(tiny.frames[0].broken, [])
  assert.deepEqual(tiny.frames[1].broken, [0])
  near(tiny.dissipated / 5e-18, 1)
})
