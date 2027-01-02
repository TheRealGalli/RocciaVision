import test from 'node:test'
import assert from 'node:assert/strict'
import { compileActuator } from '../../engine/machine/actuator.js'

const coil = Object.freeze({ mass: 0.12, spring: 35, friction: 0.8, k: 3, resistance: 4, inductance: 0.015 })
const rest = Object.freeze({ position: 0, velocity: 0, current: 0 })
const initial = Object.freeze({ position: 0.015, velocity: -0.5, current: 0.25 })
const energy = (p, s) => (p.mass*s.velocity**2 + p.spring*s.position**2 + p.inductance*s.current**2)/2

function near(actual, expected, tolerance = 1e-11) {
  assert.ok(Math.abs(actual - expected) <= tolerance*Math.max(1, Math.abs(expected)), `${actual} ≠ ${expected}`)
}

test('midpoint obeys all three equations and the energy balance under signed forcing', () => {
  for (const spring of [0, coil.spring]) for (const friction of [0, coil.friction]) {
    const p = { ...coil, spring, friction }
    const step = compileActuator(p)
    let s = initial
    for (let n = 0; n < 300; n++) {
      const dt = [1e-6, 0.002, 0.01, 0.1][n % 4]
      const voltage = 5*Math.sin(n/10), load = 2*Math.cos(n/13)
      const next = step(s, dt, voltage, load)
      const x = (s.position + next.position)/2, v = (s.velocity + next.velocity)/2
      const i = (s.current + next.current)/2
      near(next.position - s.position, dt*v)
      near(p.mass*(next.velocity - s.velocity), dt*(p.k*i - friction*v - spring*x - load))
      near(p.inductance*(next.current - s.current), dt*(voltage - p.resistance*i - p.k*v))
      const heat = dt*(p.resistance*i*i + friction*v*v)
      near(energy(p, next) - energy(p, s), dt*(voltage*i - load*v) - heat)
      s = next
    }
  }
})

test('spring equilibrium and cancellation at stall remain stationary', () => {
  const step = compileActuator({ ...coil, mass: 1e-15, inductance: 1e-15 })
  const held = { position: 0.25, velocity: 0, current: 3 }
  assert.deepEqual(step(held, 1, 12, 0.25), held)
  const free = compileActuator({ ...coil, spring: 0, friction: 0 })
  const running = { position: 1, velocity: 4, current: 0 }
  assert.deepEqual(free(running, 0.25, 12), { ...running, position: 2 })
  assert.ok(free(rest, 0.001, 0, 1).velocity < 0)
  assert.ok(free(running, 0.001, 0).current < 0)
})

test('passive motion loses energy even at long time steps', () => {
  const step = compileActuator(coil)
  for (const dt of [1e-6, 0.002, 1, 1000]) {
    let s = initial
    for (let n = 0; n < 100; n++) {
      const next = step(s, dt, 0)
      assert.ok(energy(coil, next) <= energy(coil, s) + 1e-13)
      s = next
    }
  }
})

test('small electrical impedance does not destroy finite midpoint current', () => {
  const step = compileActuator({ mass: 1, spring: 0, friction: 0, k: 1, resistance: 1e-15, inductance: 1e-15 })
  const s = step(rest, 2, 1)
  near(s.current, 2/(1 + 2e-15))
  near(s.velocity, s.current)
  near(s.position, s.velocity)
})

test('independent outputs, constant parameters and zero time', () => {
  const config = { ...coil }
  const step = compileActuator(config)
  const first = step(initial, 0.02, 0)
  config.mass = 100
  assert.deepEqual(step(initial, 0.02, 0, 0), first)
  assert.deepEqual(step(initial, 0, 3), initial)
  assert.notEqual(step(initial, 0, 3), initial)
  assert.deepEqual(Object.keys(first), Object.keys(rest))
})

test('strict finite SI inputs reject malformed records and never invoke getters', () => {
  let accessed = false
  for (const key of Object.keys(coil)) {
    const incomplete = { ...coil }
    delete incomplete[key]
    assert.throws(() => compileActuator(incomplete), new RegExp(key))
    for (const val of [NaN, Infinity, -1, 1e16, null, '1']) {
      assert.throws(() => compileActuator({ ...coil, [key]: val }), new RegExp(key))
    }
    if (!['friction', 'spring'].includes(key)) assert.throws(() => compileActuator({ ...coil, [key]: 0 }))
  }
  for (const invalid of [null, [], { ...coil, unknown: 1 }, Object.create(coil),
    { ...coil, get k() { accessed = true; return 3 } }]) assert.throws(() => compileActuator(invalid))
  const step = compileActuator(coil)
  for (const state of [null, [], {}, { ...rest, position: NaN }, { ...rest, current: '2' },
    { ...rest, velocity: Infinity }, { ...rest, extra: true }, { ...rest, get current() { accessed = true } }]) {
    assert.throws(() => step(state, 1, 0))
  }
  for (const args of [[-1, 0], [1e10, 0], [NaN, 0], [1, null], [0, 0, Infinity], [1, 0, '1']]) {
    assert.throws(() => step(rest, ...args))
  }
  assert.equal(accessed, false)
})
