import test from 'node:test'
import assert from 'node:assert/strict'
import { compileDrive, driveEnergy } from '../../engine/machine/drive.js'

const motor = Object.freeze({ resistance: 2, inductance: 0.02, k: 0.2, inertia: 0.004 })
const zero = Object.freeze({ angle: 0, omega: 0, current: 0 })
const initial = Object.freeze({ angle: -3, omega: 7, current: -1 })
function near(actual, expected, tol = 1e-11) {
  assert.ok(Math.abs(actual - expected) <= tol*Math.max(1, Math.abs(expected)), `${actual} ≠ ${expected}`)
}

test('strict SI records, physical limits, no getters or numeric coercion', () => {
  for (const key of ['resistance', 'inductance', 'k', 'inertia']) {
    for (const value of [0, -1, 1e16, undefined, '1', Infinity, NaN]) {
      assert.throws(() => compileDrive({ ...motor, [key]: value }), new RegExp(key))
    }
  }
  for (const bad of [null, [], { ...motor, friction: -1 }, { ...motor, friction: undefined }, { ...motor, extra: 0 }]) {
    assert.throws(() => compileDrive(bad))
    assert.throws(() => driveEnergy(bad, zero))
  }
  const step = compileDrive(motor)
  let calls = 0
  for (const bad of [{}, { ...zero, angle: null }, { ...zero, current: Infinity }, { ...zero, omega: '3' },
    { ...zero, get angle() { calls++ } }, { ...zero, rpm: 3 }, Object.create(zero)]) {
    assert.throws(() => step(bad, 1, 1))
    assert.throws(() => driveEnergy(motor, bad))
  }
  assert.equal(calls, 0)
  for (const args of [[-1, 1], [1e10, 0], [NaN, 1], [1, '12'], [1, 0, Infinity], [1, 0, null]]) {
    assert.throws(() => step(zero, ...args))
  }
})

test('determinism, parameter snapshot, zero step and initial torque', () => {
  const input = { ...motor }
  const step = compileDrive(input)
  const result = step(initial, 0.1, 5)
  input.k = 2
  assert.deepEqual(step(initial, 0.1, 5, 0), result)
  assert.deepEqual(step(initial, 0, 0), initial)
  assert.notEqual(step(initial, 0, 0), initial)
  const dt = 1e-9
  const start = step(zero, dt, 12)
  near(start.current/dt, 12/motor.inductance, 1e-7)
  near(start.omega/(dt**2), 12*motor.k/(2*motor.inertia*motor.inductance), 1e-7)
  near(start.angle/(dt**3), 12*motor.k/(6*motor.inertia*motor.inductance), 1e-7)
  near(step(zero, dt, 0, 0.8).omega/dt, -0.8/motor.inertia)
})

test('no load, stall, viscous equilibrium and generating under a signed load', () => {
  const step = compileDrive(motor)
  const noLoad = step(zero, 20, 12)
  near(noLoad.omega, 60)
  near(noLoad.current, 0)
  const stall = step(zero, 20, 12, 1.2)
  near(stall.omega, 0)
  near(stall.current, 6)
  const driven = step(zero, 20, 12, -0.2)
  near(driven.current, -1)
  near(driven.omega, 70)
  const equilibrium = compileDrive({ ...motor, friction: 0.01 })(zero, 20, 12, 0.3)
  near(equilibrium.omega, 30)
  near(equilibrium.current, 3)
})

test('oscillatory and repeated roots match analytic speed, current and angle', () => {
  const parameters = { inductance: 1, inertia: 1, k: 1, resistance: 2 }
  const start = { ...zero, current: 1 }
  for (const t of [0.01, 0.5, 1, 10]) {
    const critical = compileDrive(parameters)(start, t, 0)
    near(critical.omega, t*Math.exp(-t))
    near(critical.current, (1-t)*Math.exp(-t))
    near(critical.angle, 1-(1+t)*Math.exp(-t))
    const oscillatory = compileDrive({ ...parameters, resistance: 1, friction: 1 })(start, t, 0)
    near(oscillatory.omega, Math.exp(-t)*Math.sin(t))
    near(oscillatory.current, Math.exp(-t)*Math.cos(t))
    near(oscillatory.angle, (1-Math.exp(-t)*(Math.sin(t)+Math.cos(t)))/2)
  }
})

test('stiff electrical transient and near-critical damping agree across time subdivisions', () => {
  for (const m of [{ ...motor, inductance: 1e-12 }, motor, { resistance: 2+1e-12, inductance: 1, k: 1, inertia: 1 },
    { resistance: 2-1e-12, inductance: 1, k: 1, inertia: 1 }]) {
    const step = compileDrive(m)
    const expected = step(initial, 1, -3, 0.125)
    let s = initial
    for (let n = 0; n < 128; n++) s = step(s, 1/128, -3, 0.125)
    for (const key of Object.keys(zero)) near(s[key], expected[key], 1e-10)
    assert.ok(driveEnergy(m, step(initial, 1e5, 0)) <= driveEnergy(m, initial))
  }
})

test('energy balance in joules includes signed shaft work, copper and friction heat', () => {
  const m = { ...motor, friction: 0.01 }
  const step = compileDrive(m)
  near(driveEnergy(m, initial), 0.108)
  const voltage = 8, load = 0.15, dt = 0.5, n = 4096
  const final = step(initial, dt, voltage, load)
  let work = 0, heat = 0
  for (let j = 0; j <= n; j++) {
    const { omega, current } = step(initial, j*dt/n, voltage, load)
    const weight = (j === 0 || j === n ? 1 : j%2 ? 4 : 2)*dt/(3*n)
    work += weight*voltage*current
    heat += weight*(m.resistance*current**2 + m.friction*omega**2)
  }
  assert.ok(heat > 0)
  near(driveEnergy(m, final) - driveEnergy(m, initial), work - load*(final.angle - initial.angle) - heat, 1e-9)
})
