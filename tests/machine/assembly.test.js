import test from 'node:test'
import assert from 'node:assert/strict'
import { poseDesign } from '../../engine/machine/assembly.js'
import { design3d, designCloud } from '../../engine/design-3d.js'
import { compileParticleMotion, motionPoint, motionRows, writeParticleMotion } from '../../engine/core/particle-motion.js'
import { fn } from '../../engine/formula.js'

const shaft = { id: 'motor', angle: Math.PI / 2, omega: -3 }
const binding = { part: 'arm', shaft: 'motor', axis: 'z', pivot: 'hub.center' }
function fixture(unit = 'mm', k = 1) {
  const xyz = v => v.map(n => n * k)
  return { unit, frame: { center: xyz([4, 5, 6]), span: 100 * k }, parts: [
    { name: 'hub', part: 7, radius: 2 * k, at: xyz([10, 0, 0]) },
    { name: 'arm', part: 81, size: xyz([16, 2, 2]) }
  ], constraints: [{ a: 'arm', b: 'hub', offset: xyz([10, 0, 0]) }] }
}

function at(pose, p) {
  const joints = compileParticleMotion(pose.set.motion)
  const rows = Array.from({ length: motionRows(joints.length) }, () => [0, 0, 0, 0])
  writeParticleMotion(rows, 34, joints, v => typeof v === 'number' ? v : fn(v, ['p'])(p))
  return (id, point) => motionPoint(rows, joints.find(j => j.first === id).slot, point)
}
function near(actual, expected) {
  expected.forEach((v, i) => assert(Math.abs(actual[i] - v) < 1e-4, actual + ' != ' + expected))
}

test('the full right-handed pose survives JSON, independent of shot progress and speed', () => {
  for (const [unit, k] of [['mm', 1], ['cm', .1], ['m', .001]]) {
    const design = fixture(unit, k)
    const inputs = [design, [binding], [shaft]]
    const saved = structuredClone(inputs)
    const pose = JSON.parse(JSON.stringify(poseDesign(...inputs)))
    const { parts, source, frame } = design3d({ design })
    assert.deepEqual(pose.source, source)
    assert.deepEqual(pose.set.motion.map(j => j.firstPart), [81])
    assert.deepEqual(poseDesign(design, [binding], [{ ...shaft, omega: 0 }]), pose)
    const [hub, arm] = parts.map(q => q.pivot)
    const length = 10 * k * frame.scale
    const points = designCloud(pose.source, 100)
    const i = Array.from({ length: 100 }, (_, j) => j * 12).find(i => points[i + 11] === 81)
    assert.notEqual(i, undefined)
    const [x, y, z] = points.slice(i, i + 3)
    for (const p of [0, .35, 1]) {
      const move = at(pose, p)
      near(move(81, hub), hub)
      near(move(81, arm), [hub[0], hub[1] + length, hub[2]])
      near(move(81, [x, y, z]), [hub[0] - (y - hub[1]), hub[1] + (x - hub[0]), z])
    }
    assert.deepEqual(inputs, saved)
  }
})

test('centre pivots, shared shafts, negative angles and multiple turns preserve part IDs', () => {
  const design = fixture()
  const bindings = [{ part: 'arm', shaft: 'motor', axis: 'x' }, { part: 'hub', shaft: 'motor', axis: 'y' }]
  const pose = poseDesign(design, bindings, [{ ...shaft, angle: -4 * Math.PI - Math.PI / 2 }])
  const [hub, arm] = design3d({ design }).parts.map(q => q.pivot)
  const move = at(pose, 1)
  near(move(81, arm), arm)
  near(move(7, hub), hub)
  near(move(81, [arm[0], arm[1] + 10, arm[2]]), [arm[0], arm[1], arm[2] - 10])
  near(move(7, [hub[0] + 10, hub[1], hub[2]]), [hub[0], hub[1], hub[2] + 10])
})

test('rejects invalid joints, unknown references and unresolved rest designs', () => {
  const run = bindings => poseDesign(fixture(), bindings, [shaft])
  assert.throws(() => run([]), /bindings/)
  assert.throws(() => run(Array(33).fill(binding)), /32/)
  assert.throws(() => run([binding, binding]), /unique part/)
  for (const [change, why] of [
    [{ part: 'absent' }, /unknown part/], [{ pivot: 'arm.missing' }, /anchor/],
    [{ pivot: null }, /pivot/], [{ pivot: [0, 0, 0] }, /pivot/],
    [{ shaft: 'absent' }, /shaft/], [{ axis: 'xy' }, /axis/],
    [{ drive: 'p' }, /unknown field/]
  ]) assert.throws(() => run([{ ...binding, ...change }]), why)
  const design = fixture()
  design.constraints = []
  assert.throws(() => poseDesign(design, [binding], [shaft]), /constraints/)
  design.parts[1].at = [20, 0, 0]
  design.checks = [{ kind: 'distance', a: 'hub', b: 'arm', min: 11 }]
  assert.throws(() => poseDesign(design, [binding], [shaft]), /checks/)
})

test('rejects duplicate shafts and non-JSON inputs without evaluating getters', () => {
  const run = shafts => poseDesign(fixture(), [binding], shafts)
  assert.throws(() => run([shaft, shaft]), /duplicate/)
  for (const bad of [null, { ...shaft, angle: Infinity }, { ...shaft, omega: NaN },
    { ...shaft, angle: '90' }, { id: 'motor', angle: 1 }, { ...shaft, rpm: 1 }])
    assert.throws(() => run([bad]), /shafts/)
  assert.throws(() => run(new Array(1)), /dense/)
  const design = fixture()
  Object.defineProperty(design.parts[0], 'radius', { get() { throw Error('unexpected getter') } })
  assert.throws(() => poseDesign(design, [binding], [shaft]), /non-JSON/)
})

test('shaft lookup is by ID even with reversed input and a stationary output', () => {
  const design = fixture()
  const bindings = [binding, { part: 'hub', shaft: 'brake', axis: 'x' }]
  const shafts = [{ id: 'brake', angle: 0, omega: 2 }, shaft]
  const pose = poseDesign(design, bindings, shafts)
  assert.deepEqual(poseDesign(design, bindings, shafts.slice().reverse()), pose)
  const [hub, arm] = design3d({ design }).parts.map(q => q.pivot)
  const move = at(pose, 1)
  const marker = [hub[0], hub[1] + 8, hub[2]]
  near(move(7, marker), marker)
  near(move(81, arm), [hub[0], hub[1] + arm[0] - hub[0], hub[2]])
})
