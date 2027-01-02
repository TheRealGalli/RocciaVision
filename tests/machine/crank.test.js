import test from 'node:test'
import assert from 'node:assert/strict'
import { compileCrank } from '../../engine/machine/crank.js'

const radius = .04, length = .15
const halfPi = Math.PI / 2
const near = (x, y, tol = 1e-12) => assert(Math.abs(x - y) <= tol, x + ' != ' + y)

test('dead centres, 2r stroke, direction of rotation and signed piston speed', () => {
  const pose = compileCrank({ radius, length })
  const top = pose(0, 30), bottom = pose(Math.PI, 30)
  assert.deepEqual(top.pin, [0, radius, 0])
  near(top.slider[1], length + radius)
  near(bottom.slider[1], length - radius)
  near(top.slider[1] - bottom.slider[1], 2 * radius)
  near(top.velocity, 0)
  near(bottom.velocity, 0)
  const left = pose(halfPi, 30), right = pose(-halfPi, 30)
  near(left.pin[0], -radius)
  near(right.pin[0], radius)
  near(left.rodAngle, -Math.asin(radius / length))
  near(right.rodAngle, -left.rodAngle)
  near(left.velocity, -1.2)
  near(right.velocity, 1.2)
  near(pose(halfPi, -30).velocity, 1.2)
})

test('rigid lengths and rod orientation through a full turn with phase offset', () => {
  const phase = .37, pose = compileCrank({ radius, length, phase })
  near(pose(-phase, 1).slider[1], length + radius)
  for (let i = -16; i <= 16; i++) {
    const angle = i * Math.PI / 16
    const { pin, slider, rodAngle, velocity } = pose(angle, 0)
    assert.equal(pin[2], 0)
    assert.equal(slider[0], 0)
    assert.equal(slider[2], 0)
    assert.equal(velocity, 0)
    near(Math.hypot(...pin), radius)
    near(Math.hypot(pin[0], slider[1] - pin[1]), length)
    near(pin[0] - length * Math.sin(rodAngle), slider[0])
    near(pin[1] + length * Math.cos(rodAngle), slider[1])
    assert(slider[1] > pin[1])
    near(pose(angle + 2 * Math.PI, 0).slider[1], slider[1])
  }
})

test('velocity agrees with a central difference in seconds in both directions', () => {
  const pose = compileCrank({ radius, length, phase: -.23 })
  const dt = 1e-6
  for (const omega of [-41, 5, 0, 32]) {
    for (const angle of [-7.2, -.5, .23, .6, 2.5, 4.9, 10.1]) {
      const y = t => pose(angle + omega * t, omega).slider[1]
      near(pose(angle, omega).velocity, (y(dt) - y(-dt)) / (2 * dt), 2e-9)
    }
  }
})

test('near singular geometry retains the lower dead centre and finite speed', () => {
  const pose = compileCrank({ radius: 1, length: 1 + Number.EPSILON })
  near(pose(Math.PI, 1).slider[1], Number.EPSILON, 1e-30)
  const quarter = pose(halfPi, 1)
  // The floating-point value of pi/2 leaves a small nonzero pin height.
  near(quarter.pin[1], 0, 1e-16)
  near(quarter.slider[1] - quarter.pin[1], Math.sqrt(2 * Number.EPSILON), 1e-20)
  near(quarter.velocity, -1, 1e-8)
})

test('poses own their coordinates and compilation captures only input values', () => {
  const config = { radius, length, phase: halfPi }
  const pose = compileCrank(config)
  const first = pose(0, 2), saved = structuredClone(first)
  config.radius = 1
  config.phase = 0
  first.pin[0] = 100
  first.slider[1] = -1
  assert.deepEqual(pose(0, 2), saved)
})

test('invalid geometry, non-JSON fields and non-finite motion are rejected', () => {
  for (const config of [null, [], {}, { radius }, { length }, { radius: 0, length },
    { radius: -1, length }, { radius, length: radius }, { radius: 1, length },
    { radius, length, other: 1 }, { radius, length, phase: undefined },
    { radius: '0.04', length }, { radius, length: Infinity }, { radius, length, phase: NaN },
    { radius: 1e308, length: 1.2e308 }]) {
    assert.throws(() => compileCrank(config), /crank/)
  }
  assert.throws(() => compileCrank({ radius, length, get phase() { throw Error('unexpected getter') } }), /crank.phase/)
  const pose = compileCrank({ radius, length })
  for (const bad of [NaN, Infinity, '0', null, undefined]) {
    assert.throws(() => pose(bad, 1), /angle/)
    assert.throws(() => pose(1, bad), /omega/)
  }
  assert.throws(() => compileCrank({ radius: 2, length: 3 })(halfPi, Number.MAX_VALUE), /velocity/)
})
