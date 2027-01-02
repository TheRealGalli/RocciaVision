import { test } from 'node:test'
import assert from 'node:assert/strict'
import { example, run } from '../../engine/studio11/function.js'

const at = time => run({ ...example, time })
const part = { id: 'arm', states: ['idle','up','down'], initial: 'idle', signals: { y: -2 } }
const move = { id: 'lift', part: 'arm', from: 'idle', to: 'up', duration: 0.1, signals: { y: 2 } }
const lower = { id: 'lower', part: 'arm', from: 'up', to: 'down', duration: 0.2, signals: { y: 0 } }
const arm = (actions, time = 0) => run({ parts: [part], actions, time })

test('industrial example gives assembly order, constraints, timeline and a live sample', () => {
  const saved = structuredClone(example)
  const result = run(example)
  assert.deepEqual(result.sequence, ['anchor','mount','close','spin','stop'])
  assert.deepEqual(result.timeline.map(t => [t.start, t.end]), [[0,1],[1,3],[3,4],[4,6],[6,7]])
  assert.equal(result.duration, 7)
  assert.deepEqual(result.constraints[1], { id: 'mount', after: [], requires: { frame: 'fixed', guard: 'open', drum: 'loose' } })
  assert.deepEqual(result.constraints[2].after, ['mount'])
  assert.deepEqual(result.timeline.at(-1).signals.speed, { from: 1, to: 0 })
  assert.equal(result.active, 'spin')
  assert.equal(result.progress, 0.5)
  assert.deepEqual(result.states, { frame: 'fixed', drum: 'mounted', guard: 'closed' })
  assert.deepEqual(result.signals.drum, { lift: 1, speed: 0.5 })
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)))
  assert.deepEqual(result, run({ ...example, actions: [...example.actions].reverse() }))
  result.signals.drum.lift = 99
  result.constraints[2].after.push('bad')
  assert.deepEqual(example, saved)
})

test('absolute time is reversible, with exact boundaries and held channels', () => {
  const samples = [0,1,2,3,3.5,4,4.5,5,6,6.5,7,9].map(at)
  for (const sample of [...samples].reverse()) assert.deepEqual(at(sample.time), sample)
  assert.equal(samples[0].active, 'anchor')
  assert.equal(samples[2].signals.drum.lift, 0.5)
  assert.equal(samples[3].states.drum, 'mounted')
  assert.equal(samples[4].signals.guard.closure, 0.5)
  assert.equal(samples[6].signals.drum.speed, 0.15625)
  assert.equal(samples[8].states.drum, 'running')
  assert.equal(samples[9].signals.drum.speed, 0.5)
  assert.equal(samples[10].active, null)
  assert.equal(samples[10].states.drum, 'stopped')
  assert.equal(samples[10].signals.drum.lift, 1)
  assert.deepEqual(samples[10], samples[11])
})

test('microsecond clock avoids cumulative decimal drift, step holds the start value', () => {
  const actions = [lower, { ...move, easing: 'step' }]
  assert.equal(arm(actions, 0.099999).signals.arm.y, -2)
  assert.equal(arm(actions, 0.1).active, 'lower')
  assert.equal(arm(actions, 0.1).signals.arm.y, 2)
  assert.equal(arm(actions, 0.3).duration, 0.3)
  assert.equal(arm(actions, 0.3).states.arm, 'down')
  assert.equal(arm([{ ...move, duration: 0.000001 }], 0.000001).signals.arm.y, 2)
})

test('backtracks past an early irreversible choice and breaks ties by ID', () => {
  const lock = { ...move, id: 'aLock', to: 'down' }
  const check = { ...move, id: 'zCheck', to: 'idle' }
  const reset = { ...lower, id: 'reset', to: 'idle' }
  assert.deepEqual(arm([lock,check,reset,move]).sequence, ['lift','reset','zCheck','aLock'])
  assert.deepEqual(arm([check,{ ...check, id: 'b' }]).sequence, ['b','zCheck'])
  assert.deepEqual(arm([check,{ ...check, id: 'b', after: ['zCheck'] }]).sequence, ['zCheck','b'])
})

test('rejects unknown, cyclic, contradictory and unreachable prerequisites', () => {
  assert.throws(() => arm([lower]), /no sequence/)
  assert.throws(() => arm([move, { ...lower, after: ['missing'] }]), /unknown prerequisite/)
  assert.throws(() => arm([{ ...move, after: ['lower'] }, { ...lower, after: ['lift'] }]), /cycle/)
  assert.throws(() => arm([move, { ...lower, after: ['lift','lift'] }]), /duplicate/)
  assert.throws(() => arm([{ ...move, requires: { arm: 'up' } }]), /contradictory/)
  assert.throws(() => arm([{ ...move, requires: { base: 'idle' } }]), /unknown/)
  assert.throws(() => arm([{ ...move, after: ['lower'] }, lower]), /no sequence/)
})

test('strict JSON, unique IDs, bounded quantities and closed fields', () => {
  for (const duration of [0,-1,0.0000001,86401,Infinity,NaN,'2',{}]) assert.throws(() => arm([{ ...move, duration }]))
  for (const time of [-1,1e9+1,Infinity,'2',null]) assert.throws(() => at(time))
  for (const patch of [{ signals: { x: 1 } }, { signals: { y: 1e9+1 } }, { part: 'foo' }, { id: 'constructor' },
    { from: 'unknown' }, { easing: 'code' }, { script: 'ignored' }, { path: 'example' }]) {
    assert.throws(() => arm([{ ...move, ...patch }]))
  }
  assert.throws(() => arm([move,move]), /duplicate action/)
  assert.throws(() => run({ parts: [part,part], actions: [move] }), /duplicate part/)
  assert.throws(() => run({ parts: [{ ...part, states: ['idle','idle'] }], actions: [move] }), /duplicate states/)
  assert.throws(() => run({ ...example, write: 'file' }), /unknown field/)
  assert.throws(() => arm(Array(129).fill(move)), /128/)
  assert.throws(() => arm(new Array(2)), /container/)
  assert.throws(() => run(JSON.parse('{"__proto__":{}}')), /invalid ID/)
  assert.throws(() => run(new Proxy({}, {})), /JSON/)
  const loop = {}
  loop.self = loop
  assert.throws(() => run(loop), /depth/)
  const raw = { ...move, get duration() { assert.fail('getter accessed') } }
  assert.throws(() => arm([raw]), /plain JSON/)
})

test('128 serial actions remain finite and ambiguous impossible searches are bounded', () => {
  const holds = Array.from({ length: 128 }, (_,i) => ({ ...move, id: 'a'+i, to: 'idle', duration: 86400 }))
  const result = arm(holds, 1e9)
  assert.equal(result.duration, 128 * 86400)
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)))
  assert.throws(() => arm([...holds.slice(0,9), lower]), /search limit/)
})
