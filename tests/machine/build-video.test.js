import test from 'node:test'
import assert from 'node:assert/strict'
import { buildVideo } from '../../engine/machine/build-video.js'
import { compileBuild } from '../../engine/machine/build.js'
import { designCloud } from '../../engine/design-3d.js'
import { compileParticleMotion, motionPoint, motionRows, writeParticleMotion } from '../../engine/core/particle-motion.js'
import { fn } from '../../engine/formula.js'

const design = { unit: 'm', frame: { center: [.1, .2, .3], span: 2 }, parts: [
  { name: 'base', part: 8, size: [1, .2, .5], at: [0, 0, 0] },
  { name: 'left', part: 7, radius: .15, at: [-.3, .25, 0] },
  { name: 'right', part: 9, radius: .15, at: [.3, .25, 0] },
  { name: 'cap', part: 10, size: [1, .1, .5], at: [0, .45, 0] },
  { name: 'pin', part: 42, radius: .1, at: [0, .6, 0] }
] }
const groups = [
  { parts: [42], start: .5, end: 1, from: [-14, 135, 0] },
  { parts: [10, 7, 9], start: .1, end: .5, from: [0, 85, -30] }
]

const stages = groups
for (const rotate of [false,true]) test('native player matches study and normals, rewind, rotate=' + rotate, () => {
  const stages = rotate ? groups.map(s=>({...s,turn:[33,-120,71]})) : groups
  const options = rotate ? {count:120} : {}
  const saved = structuredClone([design, stages])
  const video = JSON.parse(JSON.stringify(buildVideo(design, stages, options)))
  assert.deepEqual(video.source, { design })
  assert.deepEqual(buildVideo(design, stages, { seconds: 4, fps: 24, ...options }), video)
  const rest = designCloud(video.source, 120)
  const study = compileBuild(rest, stages)
  const joints = compileParticleMotion(video.set.motion)
  assert.deepEqual(joints.map(j => [j.first, j.last]), [[42, 42], [7, 7], [9, 10]])
  const rows = Array.from({ length: motionRows(joints.length) }, () => [0, 0, 0, 0])
  for (const p of [0, .1, .19, .3, .5, .61, .75, 1, .61, .19, 0, 1]) {
    writeParticleMotion(rows, 34, joints, v => typeof v === 'number' ? v : fn(v, ['p'])(p))
    const expected = study(p)
    for (let i = 0; i < rest.length; i += 12) {
      const id = rest[i + 11]
      const joint = joints.find(j => j.first <= id && id <= j.last)
      assert.equal(!!joint, id !== 8)
      const move = v => joint ? motionPoint(rows, joint.slot, v) : v
      const point = Array.from(rest.subarray(i, i + 3))
      const actual = move(point)
      const tip = move(point.map((x, k) => x + rest[i + 4 + k]))
      for (let k = 0; k < 3; k++) {
        assert.ok(Math.abs(actual[k] - expected[i + k]) < 5e-5)
        assert.ok(Math.abs(tip[k] - actual[k] - expected[i + 4 + k]) < 5e-5)
      }
      if (p === 1 || id === 8) assert.deepEqual(actual, point)
    }
  }
  assert.deepEqual([design, stages], saved)
})

test('native ranges and source are independent of later edits', () => {
  const input = structuredClone([design, stages])
  const video = buildVideo(...input)
  input[0].parts[0].part = 0
  input[1][0].from[1] = -1
  assert.deepEqual(video, buildVideo(design, stages))
  assert.deepEqual(buildVideo(design, []).set.motion, [])
  const parts = Array.from({ length: 33 }, (_, i) => ({
    name: 'block' + i, part: 2 * i, size: [1, 1, 1], at: [i, 0, 0]
  }))
  const run = n => buildVideo({ unit: 'mm', parts }, [{ ...stages[0], parts: parts.slice(0, n).map(q => q.part) }])
  assert.equal(compileParticleMotion(run(32).set.motion).length, 32)
  assert.throws(() => run(33), /32/)
})

test('rejects turns without count, invalid stages, clocks and non-JSON data', () => {
  const run = patch => buildVideo(design, [{ ...stages[0], ...patch }])
  assert.throws(() => run({ turn: [0, 0, 90] }), /turn/)
  for (const patch of [{ parts: [5] }, { parts: [7, 7] }, { start: 1 }, { extra: 1 },
    { from: [0, 1] }, { from: [1e9, 0, 0] }, { from: [0, NaN, 0] }]) assert.throws(() => run(patch))
  assert.throws(() => buildVideo(design, [stages[0], stages[0]]), /duplicate/)
  for (const options of [null, [], { fps: 0 }, { seconds: Infinity }, { seconds: -1 }, { fps: '24' },
    { seconds: undefined }, { extra: true }]) assert.throws(() => buildVideo(design, stages, options))
  assert.throws(() => buildVideo({ get parts() { assert.fail() } }, stages), /JSON/)
})
