import test from 'node:test'
import assert from 'node:assert/strict'
import { gearMesh } from '../../engine/machine/mesh.js'

const spec = { module: .002, driver: 20, driven: 40, pressureDeg: 20, torque: 1, phase: .25 }
const pi = Math.PI, alpha = pi / 9
const near = (x, y, tol = 1e-11) => assert.ok(Math.abs(x - y) <= tol, x + ' != ' + y)
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))

test('20/40 reference geometry, addendum intersections, SI forces and phase handover', () => {
  const g = gearMesh(Object.freeze({ ...spec }))
  near(g.centerDistance, .06)
  near(g.ratio, -.5)
  near(g.basePitch, .002 * pi * Math.cos(alpha))
  near(g.contactRatio, 1.6352, .0001)
  near(g.normalForce, 53.20888862, 1e-8)
  near(g.tangentialForce, 50)
  near(g.radialForce, 18.19851171, 1e-8)
  const { start, end, pitchPoint, direction } = g.lineOfAction
  near(distance(start, [.06, 0, 0]), .042)
  near(distance(end, [0, 0, 0]), .022)
  near(distance(start, end), g.contactRatio * g.basePitch)
  near(distance(pitchPoint, [.02, 0, 0]), 0)
  near(Math.hypot(...direction), 1)
  assert.deepEqual(g.warnings, [])
  assert.equal(g.contacts.length, 2)
  near(distance(...g.contacts.map(c => c.point)), g.basePitch)
  const single = gearMesh({ ...spec, phase: .8 })
  assert.equal(single.contacts.length, 1)
  near(single.contacts[0].normalForce, g.normalForce)
  near((single.angleB - g.angleB) / (single.angleA - g.angleA), g.ratio)
  assert.deepEqual(JSON.parse(JSON.stringify(g)), gearMesh(spec))
})

test('closed CCW outlines include both pitch flanks and the standard tip and root', () => {
  for (const n of [6, 20, 40, 256]) {
    const { profileA: xy } = gearMesh({ ...spec, driver: n })
    assert.ok(xy.length < 12000)
    assert.deepEqual(xy[0], xy.at(-1))
    const radii = xy.map(([x, y]) => Math.hypot(x, y))
    near(Math.min(...radii), .001 * n - .0025)
    near(Math.max(...radii), .001 * n + .002)
    const pitch = xy.filter((_, i) => Math.abs(radii[i] - .001 * n) < 1e-12)
    assert.equal(pitch.length, 2 * n)
    near(distance(...pitch.slice(0, 2)), .002 * n * Math.sin(pi / (2 * n)))
    for (let i = 1; i < xy.length; i++) {
      const [x, y] = xy[i - 1], [u, v] = xy[i]
      assert.ok(x * v - y * u >= -1e-16 && distance(xy[i], xy[i - 1]) > 0)
    }
  }
})

test('contact on both indexed involutes and torque balance in both directions', () => {
  for (const torque of [1, -2, 0]) for (const phase of [-.7, 0, .35, .9, 41.25]) {
    const g = gearMesh({ ...spec, torque, phase })
    let momentA = 0, momentB = 0, total = 0
    for (const c of g.contacts) {
      const [x, y, z] = c.point, [fx, fy] = c.forceOnB
      near(z, 0)
      for (const [dx, n, tooth, angle] of [[x, 20, c.toothA, g.angleA], [x - .06, 40, c.toothB, g.angleB]]) {
        const pressure = Math.acos(.001 * n * Math.cos(alpha) / Math.hypot(dx, y))
        const flank = pi / (2 * n) + Math.tan(alpha) - alpha - Math.tan(pressure) + pressure
        const world = angle + tooth * 2 * pi / n + (torque < 0 ? -flank : flank)
        near(Math.cos(world), dx / Math.hypot(dx, y))
        near(Math.sin(world), y / Math.hypot(dx, y))
      }
      near(c.normalForce, g.normalForce / g.contacts.length)
      near(c.tangentialForce, fy)
      total += c.share
      momentA += x * fy - y * fx
      momentB += (x - .06) * fy - y * fx
    }
    near(total, 1)
    near(momentA, torque)
    near(momentB, -2 * torque)
  }
})

test('interference clips the path and identifies periods without contact', () => {
  const g = gearMesh({ ...spec, driver: 6, driven: 6, pressureDeg: 10, phase: .95 })
  assert.ok(g.warnings.some(s => s.includes('undercut')))
  assert.ok(g.warnings.some(s => s.includes('interference')))
  assert.ok(g.contactRatio < 1)
  assert.deepEqual(g.contacts, [])
  near(Math.hypot(...g.lineOfAction.start), g.baseRadiusA)
  near(distance(g.lineOfAction.end, [g.centerDistance, 0, 0]), g.baseRadiusB)
})

test('strict finite inputs and bounded sampling', () => {
  for (const key of Object.keys(spec)) {
    const data = { ...spec }
    delete data[key]
    assert.throws(() => gearMesh(data), new RegExp(key))
  }
  for (const bad of [null, [], { ...spec, driver: '20' }, { ...spec, driven: 257 }, { ...spec, driver: 7.5 },
    { ...spec, module: 0 }, { ...spec, pressureDeg: 90 }, { ...spec, torque: Number.MAX_VALUE },
    { ...spec, phase: NaN }, { ...spec, extra: true }]) assert.throws(() => gearMesh(bad))
  assert.throws(() => gearMesh({ ...spec, get torque() { assert.fail() } }), /torque/)
})
