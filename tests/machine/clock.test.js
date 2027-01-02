import test from 'node:test'
import assert from 'node:assert/strict'
import { compileClock } from '../../engine/machine/clock.js'

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
}

for (const fps of [30, 60, 144]) {
  test(`120 Hz physics at ${fps} Hz display stays aligned for one minute`, () => {
    const tick = compileClock({ hz: 120 })
    let count = 0
    for (let frame = 1; frame <= fps * 60; frame++) {
      const { steps, alpha, droppedSeconds } = tick(1 / fps)
      count += steps
      assert.equal(count, Math.floor(frame * 120 / fps))
      assert.equal(droppedSeconds, 0)
      assert.ok(alpha >= 0 && alpha < 1)
      near(count + alpha, frame * 120 / fps)
    }
    assert.equal(count, 7200)
    assert.deepEqual(tick(0), { steps: 0, alpha: 0, droppedSeconds: 0 })
  })
}

test('overload discards only complete excess steps, once per call', () => {
  const tick = compileClock({ hz: 8, maxSteps: 2 })
  assert.equal(tick(1/16).alpha, 0.5)
  assert.deepEqual(tick(1 + 3/32), { steps: 2, alpha: 0.25, droppedSeconds: 7/8 })
  assert.deepEqual(tick(0), { steps: 0, alpha: 0.25, droppedSeconds: 0 })
  assert.deepEqual(tick(3/32), { steps: 1, alpha: 0, droppedSeconds: 0 })
  assert.deepEqual(tick(0.25), { steps: 2, alpha: 0, droppedSeconds: 0 })
})

test('default cap, independent closures and a pause spanning 2^51 steps', () => {
  const options = { hz: 64 }
  const tick = compileClock(options), other = compileClock(options)
  options.hz = 1
  tick(1/512)
  const pause = 2 ** 45
  assert.deepEqual(tick(pause), { steps: 8, alpha: 0.125, droppedSeconds: pause - 8/64 })
  assert.deepEqual(other(1), { steps: 8, alpha: 0, droppedSeconds: 56/64 })
})

test('fractional Hz and jitter conserve elapsed seconds including lost time', () => {
  const hz = 59.94, tick = compileClock({ hz, maxSteps: 3 })
  let elapsed = 0, simulated = 0, dropped = 0
  for (const dt of [0, 0.001, 0.06, 0.2, 0.017, 5, 0, 1/hz, 1e-6]) {
    const result = tick(dt)
    elapsed += dt
    simulated += result.steps
    dropped += result.droppedSeconds
    near(elapsed, (simulated + result.alpha)/hz + dropped)
    assert.ok(result.steps <= 3 && result.alpha >= 0 && result.alpha < 1)
  }
})

test('substeps, near-boundary roundoff and legitimate fractions', () => {
  const tick = compileClock({ hz: 1 })
  for (let i = 0; i < 9999; i++) assert.equal(tick(1e-4).steps, 0)
  assert.deepEqual(tick(1e-4), { steps: 1, alpha: 0, droppedSeconds: 0 })
  assert.equal(tick(1 - 1e-10).steps, 0)
  assert.equal(tick(1e-10).steps, 1)
  assert.equal(compileClock({ hz: 49 })(1/49).steps, 1)
})

test('invalid settings and elapsed time fail without changing the residue', () => {
  let accessed = false
  for (const invalid of [null, [], {}, Object.create({ hz: 60 }), { hz: 60, extra: true },
    { hz: 60, maxSteps: undefined }, { get hz() { accessed = true; return 60 } }]) {
    assert.throws(() => compileClock(invalid), TypeError)
  }
  assert.equal(accessed, false)
  for (const hz of [0, -1, 1e-8, 1e7, Infinity, NaN, '60', null]) {
    assert.throws(() => compileClock({ hz }), /hz/)
  }
  for (const maxSteps of [0, -1, 2.5, 65537, '8', Infinity, null]) {
    assert.throws(() => compileClock({ hz: 60, maxSteps }), /maxSteps/)
  }
  const tick = compileClock({ hz: 2 })
  tick(0.25)
  for (const dt of [-1, Infinity, NaN, Number.MAX_VALUE, '1', null, undefined]) {
    assert.throws(() => tick(dt), /elapsedSeconds/)
  }
  assert.deepEqual(tick(0.25), { steps: 1, alpha: 0, droppedSeconds: 0 })
})

test('fractional ticks at 960 Hz agree with a single advance on both sides of a boundary', () => {
  const options = { hz: 960, maxSteps: 128 }
  for (const ms of [20, 30]) {
    const tick = compileClock(options)
    let steps = 0, last
    for (let i = 0; i < 5; i++) {
      last = tick(ms / 1000)
      steps += last.steps
    }
    const once = compileClock({ ...options, maxSteps: 256 })(5 * ms / 1000)
    assert.deepEqual({ ...last, steps }, once)
  }
  const tick = compileClock(options)
  const justBefore = tick((96 - 1e-10) / 960)
  assert.equal(justBefore.steps, 95)
  near(justBefore.alpha, 1 - 1e-10)
})
