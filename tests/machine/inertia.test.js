import test from 'node:test'
import assert from 'node:assert/strict'
import { axisInertia } from '../../engine/machine/inertia.js'

const origin = [0, 0, 0]
const box = { name: 'box', size: [2, 4, 6], density: 1, at: [10, 23, 34] }
const design = { unit: 'm', parts: [box] }

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 1e-12, `${actual} ≠ ${expected}`)
}

test('rotated box tensor, absolute pivot and invariance along the axis', () => {
  const model = { ...design, parts: [{ ...box, rotate: [0, 0, 30] }] }
  // Principal moments 208, 160, 80 kg·m². Rotation mixes only X and Y.
  for (const [axis, expected] of [['x', 196], ['y', 172], ['z', 80]]) {
    const load = axisInertia(model, ['box'], axis, box.at)
    assert.equal(load.massKg, 48)
    near(load.inertia, expected)
  }
  for (const x of [10, -1e9]) {
    near(axisInertia(model, ['box'], 'x', [x, 20, 30]).inertia, 196 + 48 * 25)
  }
})

test('solid sphere in mm, orientation and preview frame do not affect inertia', () => {
  const part = { name: 'ball', radius: 100, density: 2700, at: [1300, 0, 400], rotate: [23, 57, 91] }
  const model = { unit: 'mm', parts: [part], frame: { center: [1000, 0, 0], span: 2000 } }
  const mass = 2700 * 4 * Math.PI * 0.1 ** 3 / 3
  const load = axisInertia(model, ['ball'], 'y', [1000, 0, 0])
  near(load.massKg, mass)
  near(load.inertia, mass * (0.4 * 0.1 ** 2 + 0.5 ** 2))
})

test('solid and hollow cylinders in cm, local Y axis tilted toward Z', () => {
  for (const r of [0, 0.06]) {
    const tube = { name: 'tube', radius: 10, innerRadius: r * 100, height: 40,
      density: 7800, at: origin, rotate: [30, 0, 0] }
    const model = { unit: 'cm', parts: [tube] }
    const mass = 7800 * Math.PI * (0.1 ** 2 - r ** 2) * 0.4
    const axial = mass * (0.1 ** 2 + r ** 2) / 2
    const transverse = mass * (3 * (0.1 ** 2 + r ** 2) + 0.4 ** 2) / 12
    const load = axisInertia(model, ['tube'], 'z', origin)
    near(load.massKg, mass)
    near(load.inertia, 0.25 * axial + 0.75 * transverse)
    near(axisInertia(model, ['tube'], 'x', origin).inertia, transverse)
  }
})

test('resolved repeats, constraints and density formulas, explicit subset only', () => {
  const model = { unit: 'mm', params: { side: 100, rho: 1000 }, parts: [
    { name: 'base', size: [100, 100, 100], at: [1000, 0, 0] },
    { name: 'weight', repeat: 2, size: ['side', 'side', 'side'], density: 'rho' }
  ], constraints: [{ a: 'weight[*]', b: 'base', offset: ['200*(i+1)', 0, 0] }] }
  const before = structuredClone(model)
  const names = ['weight[0]', 'weight[1]']
  const load = axisInertia(model, names, 'z', [1000, 0, 0])
  near(load.massKg, 2)
  near(load.inertia, 2 * 0.1 ** 2 / 6 + 0.2 ** 2 + 0.4 ** 2)
  assert.deepEqual(axisInertia(model, names.toReversed(), 'z', [1000, 0, 0]), load)
  assert.deepEqual(model, before)
  assert.throws(() => axisInertia(model, ['base'], 'y', origin), /density.*base/)
  assert.throws(() => axisInertia(model, ['weight[*]'], 'y', origin), /unknown part/)
})

test('rejects invalid selection, axis, coordinates and non-finite results', () => {
  for (const parts of [[], 'box', ['box', 'box'], ['box', 'other'], [0], [' '], new Array(1)]) {
    assert.throws(() => axisInertia(design, parts, 'x', origin), /part/i)
  }
  for (const axis of ['X', 'xy', ['x'], 0]) {
    assert.throws(() => axisInertia(design, ['box'], axis, origin), /axis must/)
  }
  for (const pivot of [null, [0, 0], [1, 2, 3, 4], [NaN, 0, 0], [0, '0', 0], [0, , 0]]) {
    assert.throws(() => axisInertia(design, ['box'], 'x', pivot), /pivot/)
  }
  assert.throws(() => axisInertia(design, ['box'], 'x', [0, 1e300, 0]), RangeError)
})

test('rejects unresolved or unsupported geometry, invalid density and non-JSON data', () => {
  for (const patch of [{ at: [null, 0, 0] }, { mesh: 'shape' }, { density: 0 }, { density: Infinity }]) {
    const model = { unit: 'm', parts: [{ ...box, ...patch }] }
    assert.throws(() => axisInertia(model, ['box'], 'x', origin), /unresolved|unknown field|density/)
  }
  const unsafe = { ...design, get params() { assert.fail('getter called') } }
  assert.throws(() => axisInertia(unsafe, ['box'], 'x', origin), /invalid JSON/)
  const cycle = { ...design }
  cycle.params = cycle
  assert.throws(() => axisInertia(cycle, ['box'], 'x', origin), /invalid JSON/)
})
