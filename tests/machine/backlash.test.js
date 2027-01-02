import test from 'node:test'
import assert from 'node:assert/strict'
import { backlash } from '../../engine/machine/backlash.js'

const base = Object.freeze({
  r1: 0.02, r2: 0.04, J1: 0.0001, J2: 0.0004,
  stiffness: 10000, damping: 2, gap: 0.0001,
  torque: 0.05, load: 0.02, hz: 12000, steps: 1200, every: 12
})

function near(actual, expected, tolerance = 1e-12) {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≠ ${expected}`)
}

test('external gears, load work, sample times and action-reaction', () => {
  const result = backlash(base)
  const { frames, final, energy } = result
  assert.deepEqual(result, backlash(base))
  assert.equal(frames.length, 101)
  assert.equal(frames[0].time, 0)
  assert.equal(frames[0].force, 0)
  assert.equal(final.time, 0.1)
  assert.ok(final.angle1 > 0 && final.angle2 < 0 && energy.load > 0)
  assert.ok(energy.loss > 0)
  near(energy.input, base.torque*final.angle1)
  near(energy.load, -base.load*final.angle2)
  near(energy.residual, 0)
  for (const f of frames) {
    near(f.displacement, base.r1*f.angle1 + base.r2*f.angle2)
    near((base.J1*f.omega1 - base.torque*f.time)/base.r1,
      (base.J2*f.omega2 - base.load*f.time)/base.r2)
  }
  const short = backlash({ ...base, steps: 25 })
  assert.deepEqual(short.frames.map(f => f.time), [0, 12/12000, 24/12000, 25/12000])
})

test('no contact in the clearance, compression-only damping on either flank', () => {
  const free = backlash({ ...base, gap: 1, load: 0 })
  near(free.final.angle1, base.torque*free.final.time**2/(2*base.J1))
  assert.equal(free.final.angle2, 0)
  assert.equal(free.energy.loss, 0)
  const positive = backlash({ ...base, every: 1 })
  const negative = backlash({ ...base, every: 1, torque: -base.torque, load: -base.load })
  let closing = 0, opening = 0
  for (const [j, f] of positive.frames.entries()) {
    const mirror = negative.frames[j]
    near(mirror.force, -f.force)
    near(mirror.angle2, -f.angle2)
    const p = Math.max(0, Math.abs(f.displacement) - base.gap/2)
    if (!p) {
      assert.equal(f.force, 0)
      continue
    }
    const sign = Math.sign(f.displacement)
    const speed = sign*(base.r1*f.omega1 + base.r2*f.omega2)
    if (speed > 0) closing++
    else opening++
    near(sign*f.force, base.stiffness*p + base.damping*Math.max(0, speed))
  }
  assert.ok(closing && opening)
})

test('conservative repeated engagement and separation with zero damping', () => {
  const options = { ...base, load: 0, damping: 0, steps: 6000, every: 1 }
  const { frames, energy } = backlash(options)
  assert.equal(energy.loss, 0)
  assert.ok(frames.some(f => f.force > 0))
  assert.ok(frames.some(f => f.force === 0 && f.time > 0.03))
  for (const f of frames) {
    const stored = 0.5*(base.J1*f.omega1**2 + base.J2*f.omega2**2 + base.stiffness*f.penetration**2)
    near(stored, base.torque*f.angle1, 2e-11)
  }
})

test('zero clearance reproduces the linear normal mode and resolves stiff contacts', () => {
  const options = { ...base, damping: 0, gap: 0, hz: 120000, steps: 12000 }
  const { final } = backlash(options)
  const omega = Math.sqrt(base.stiffness*(base.r1**2/base.J1 + base.r2**2/base.J2))
  const a = base.r1*base.torque/base.J1 + base.r2*base.load/base.J2
  near(final.displacement, a/omega**2*(1 - Math.cos(omega*final.time)), 3e-9)
  const stiff = backlash({ ...base, stiffness: 1e7, damping: 400, hz: 60, steps: 6, every: 1 })
  assert.ok(stiff.substeps > 1)
  near(stiff.energy.residual, 0, 1e-10)
  assert.ok(stiff.frames.every(f => Number.isFinite(f.force)))
})

test('strict SI records, finite work and sample limits, no accessor invocation', () => {
  let accessed = false
  for (const data of [null, [], {}, Object.create(base), { ...base, extra: 1 },
    { ...base, get load() { accessed = true; return 0 } }]) assert.throws(() => backlash(data), TypeError)
  assert.equal(accessed, false)
  for (const [key, value] of Object.entries({ r1: 0, r2: Infinity, J1: -1, J2: null, stiffness: 0,
    gap: -1, damping: -1, torque: '2', load: NaN, hz: 0, every: 0, steps: 1.2 })) {
    assert.throws(() => backlash({ ...base, [key]: value }), new RegExp(key))
  }
  assert.throws(() => backlash({ ...base, steps: 100001, every: 1 }), /frames/)
  assert.throws(() => backlash({ ...base, stiffness: 1e15, hz: 1 }), /internal steps/)
})
