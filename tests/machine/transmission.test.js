import test from 'node:test'
import assert from 'node:assert/strict'
import { compileTransmission, gearRatio } from '../../engine/machine/transmission.js'

test('external gears reverse speed, internal gears preserve direction', () => {
  assert.equal(gearRatio(12, 48), -0.25)
  assert.equal(gearRatio(12, 48, true), 0.25)
  assert.equal(gearRatio(48, 12, true), 4)
  assert.equal(gearRatio(12, 24) * gearRatio(24, 48), 0.25)
  for (const n of [0, -3, 5.5, '20', null, Infinity, NaN, 2 ** 53]) {
    assert.throws(() => gearRatio(n, 12), /driverTeeth/)
    assert.throws(() => gearRatio(12, n), /drivenTeeth/)
  }
  assert.throws(() => gearRatio(12, 24, 1), /internal/)
})

test('angle is unwrapped, offset is local, speeds refer directly to the motor', () => {
  const inputs = [{ id: 'wheel', ratio: -2, offset: 0.5 }, { id: 'ring', ratio: 0.5 }]
  const tx = compileTransmission(inputs)
  inputs[0].ratio = 10
  const expected = [{ id: 'wheel', angle: -19.5, omega: 6 }, { id: 'ring', angle: 5, omega: -1.5 }]
  const first = tx.pose(10, -3)
  assert.deepEqual(first, expected)
  first[0].angle = 0
  assert.deepEqual(tx.pose(10, -3), expected)
  assert.deepEqual(tx.pose(0, 0)[0], { id: 'wheel', angle: 0.5, omega: 0 })
  assert.equal(tx.inertia, 0)
  assert.equal(tx.friction, 0)
})

test('reflected energy and dissipated power agree with all loads in both directions', () => {
  const shafts = [
    { id: 'slow', ratio: gearRatio(16, 64), inertia: 8, friction: 4 },
    { id: 'fast', ratio: 2, inertia: 0.5, friction: 0.25 }
  ]
  const tx = compileTransmission(shafts)
  assert.equal(tx.inertia, 2.5)
  assert.equal(tx.friction, 1.25)
  for (const w of [-16, 0, 0.5, 24]) {
    const outputs = tx.pose(1, w)
    const sum = key => outputs.reduce((s, p, i) => s + shafts[i][key] * p.omega ** 2, 0)
    assert.equal(sum('inertia') / 2, tx.inertia * w ** 2 / 2)
    assert.equal(sum('friction'), tx.friction * w ** 2)
  }
})

test('empty transmission and exact shaft limit', () => {
  assert.deepEqual(compileTransmission().pose(0, 0), [])
  const shafts = Array.from({ length: 32 }, (_, i) => ({ id: 'gear-' + i, ratio: 1 }))
  assert.equal(compileTransmission(shafts).pose(0, 1).length, 32)
  assert.throws(() => compileTransmission([...shafts, { id: 'extra', ratio: 1 }]), /32/)
})

test('rejects duplicate, ambiguous, reserved and malformed identifiers', () => {
  const output = id => ({ id, ratio: 1 })
  for (const id of ['gear', 'Gear', 'gear ', ' gear', '', 'motor', 'MOTOR', 'A.B', '__proto__',
    'prototype', 'constructor', 'toString', 'a/b', '42', 42, null, 'A'.repeat(65)]) {
    assert.throws(() => compileTransmission([output('gear'), output(id)]), /id/)
  }
})

test('requires strict JSON records and finite physical quantities', () => {
  const good = { id: 'out', ratio: 1 }
  for (const bad of [null, {}, Array(1), [null], [[]], [Object.create(good)], [{ ...good, typo: 1 }],
    [{ id: 'out' }], [{ ...good, ratio: 0 }], [{ ...good, inertia: -1 }], [{ ...good, friction: -1 }]]) {
    assert.throws(() => compileTransmission(bad), /transmission/)
  }
  for (const key of ['ratio', 'offset', 'inertia', 'friction']) {
    for (const value of [null, undefined, '1', false, NaN, Infinity, -Infinity]) {
      assert.throws(() => compileTransmission([{ ...good, [key]: value }]), new RegExp(key))
    }
  }
  const getter = { ...good, get offset() { assert.fail('getter invoked') } }
  assert.throws(() => compileTransmission([getter]), /JSON/)
  const array = [good]
  Object.defineProperty(array, 0, { get() { assert.fail('getter invoked') } })
  assert.throws(() => compileTransmission(array), /JSON/)
})

test('rejects unsafe squared ratios, reflected load overflow and nonfinite poses', () => {
  for (const ratio of [1e-200, 1e200]) assert.throws(() => compileTransmission([{ id: 'x', ratio }]), /ratio/)
  const huge = { id: 'x', ratio: 1, inertia: Number.MAX_VALUE }
  assert.throws(() => compileTransmission([huge, { ...huge, id: 'y' }]), /inertia/)
  const tx = compileTransmission([{ id: 'x', ratio: 2 }])
  for (const bad of [Number.MAX_VALUE, Infinity, NaN, '3', null]) {
    assert.throws(() => tx.pose(bad, 0), /angle/)
    assert.throws(() => tx.pose(0, bad), /omega/)
  }
})
