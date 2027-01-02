import test from 'node:test'
import assert from 'node:assert/strict'
import { compileThermal } from '../../engine/machine/thermal.js'

const spec = { capacity: 100, conductance: 5, ambient: 300 }
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * 1e-13, `${actual} ≠ ${expected}`)

test('Newton, metà dello scarto dopo tau ln(2) da entrambi i lati', () => {
  const step = compileThermal(spec)
  near(step(400, 0, 20 * Math.LN2), 350)
  near(step(200, 0, 20 * Math.LN2), 250)
  assert.equal(step(undefined, 0, 50), 300)
})

test('potenza costante, equilibrio e composizione dei passi', () => {
  const step = compileThermal({ ...spec, initial: 290 })
  near(step(undefined, 100, 20), 320 - 30 / Math.E)
  near(step(step(290, 100, 7), 100, 13), step(290, 100, 20))
  assert.equal(step(320, 100, 20), 320)
  assert.equal(step(290, 100, 1e12), 320)
})

test('corpo isolato, energia P dt e stato iniziale indipendente dalle chiamate', () => {
  const options = { ...spec, conductance: 0, initial: 250 }
  const step = compileThermal(options)
  options.initial = 100
  assert.equal(step(undefined, 150, 8), 262)
  assert.equal(step(270, 0, 100), 270)
  assert.equal(step(undefined, 150, 0), 250)
  assert.equal(step(undefined, 150, 8), 262)
})

test('scambio quasi nullo, tempi brevissimi e coda di raffreddamento', () => {
  const step = compileThermal({ capacity: 1, conductance: 1, ambient: 0 })
  near(step(0, 1, 1e-20), 1e-20)
  near(step(1, 0, 40), Math.exp(-40))
  const weak = compileThermal({ capacity: 1, conductance: Number.MIN_VALUE, ambient: 0 })
  near(weak(0, 1, 0.6), 0.6)
  near(compileThermal({ ...spec, conductance: 1e-310 })(300, 100, 1), 301)
})

test('prodotti intermedi estremi e risultato non rappresentabile', () => {
  const hot = compileThermal({ capacity: 1e300, conductance: 1e200, ambient: 0 })
  near(hot(0, 1e200, 1e100), 1 - 1 / Math.E)
  const isolated = compileThermal({ capacity: 1e-300, conductance: 0, ambient: 0 })
  near(isolated(0, 1e-200, 1e-150), 1e-50)
  assert.throws(() => isolated(0, 1e100, 1), RangeError)
})

test('solo campi JSON previsti, senza conversioni o esecuzione di getter', () => {
  for (const bad of [null, [], 1, {}, { ...spec, extra: 1 }, Object.create(spec),
    { ...spec, initial: undefined }, { ...spec, get ambient() { assert.fail() } }]) {
    assert.throws(() => compileThermal(bad), TypeError)
  }
  for (const field of ['capacity', 'conductance', 'ambient', 'initial']) {
    for (const bad of [NaN, Infinity, '300', null, -1]) {
      assert.throws(() => compileThermal({ ...spec, [field]: bad }), new RegExp(field))
    }
  }
  assert.throws(() => compileThermal({ ...spec, capacity: 0 }), /capacity/)
})

test('temperatura, potenza e durata valide anche con passo nullo', () => {
  const step = compileThermal(spec)
  for (const bad of [-1, Infinity, NaN, '0', null, false]) {
    assert.throws(() => step(bad, 0, 0), /temperature/)
    assert.throws(() => step(300, bad, 0), /power/)
    assert.throws(() => step(300, 0, bad), /dt/)
  }
})
