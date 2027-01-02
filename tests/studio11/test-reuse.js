import test from 'node:test'
import assert from 'node:assert/strict'
import { example, run } from '../../engine/studio11/reuse.js'

function fixture() {
  const scene = structuredClone(example.scene)
  scene.meshes.spare = { shape: 'sphere', radius: 2 }
  scene.materials.paint = { color: '#000000' }
  scene.instances.unshift(
    { id: 'tip', mesh: 'pin', material: 'metal', parent: 'end' },
    { id: 'other', mesh: 'spare', material: 'paint', parent: 'rail' },
    { id: 'nut', mesh: 'pin', material: 'metal', parent: 'tip' }
  )
  return scene
}

const keys = scene => scene.instances.map(row => row.id)

test('exported example is repeatable, finite and serializable', () => {
  const out = run(example)
  assert.deepEqual(out, JSON.parse(JSON.stringify(out)))
  assert.deepEqual(out, run(example))
  assert.deepEqual(out.remap, {
    meshes: { bar: 'left-bar', pin: 'left-pin' },
    materials: { metal: 'left-metal' },
    instances: { rail: 'left-rail', end: 'left-end' }
  })
  assert.deepEqual(out.scene.instances[1], {
    id: 'left-end', mesh: 'left-pin', material: 'left-metal', parent: 'left-rail', position: [1, 0, 0]
  })
})

test('child selection retains all ancestors, excludes descendants by default', () => {
  const { scene, remap } = run({ scene: fixture(), ids: ['tip'] })
  assert.deepEqual(keys(scene), ['tip', 'rail', 'end'])
  assert.deepEqual(Object.keys(scene.meshes).sort(), ['bar', 'pin'])
  assert.deepEqual(remap.materials, { metal: 'metal' })
  assert.deepEqual(run({ scene }).scene, scene)
})

test('recursive children of overlapping roots exclude implicit siblings, preserve source order', () => {
  const scene = fixture()
  const out = run({ scene, ids: ['tip', 'end'], includeChildren: true, prefix: 'a-' })
  assert.deepEqual(keys(out.scene), ['a-tip', 'a-nut', 'a-rail', 'a-end'])
  assert.equal(out.scene.instances[0].parent, 'a-end')
  assert.deepEqual(out.scene.materials, { 'a-metal': scene.materials.metal })
  assert.deepEqual(Object.keys(out.scene.meshes).sort(), ['a-bar', 'a-pin'])
  assert.deepEqual(run({ scene, ids: ['end'], includeChildren: true, prefix: 'a-' }), out)
})

test('merge two modules without aliasing, including metadata and unused target assets', () => {
  const scene = fixture()
  const target = structuredClone(example.scene)
  target.materials.unused = { color: 'blue' }
  scene.meshes.pin.data = { labels: ['end'] }
  const input = { scene, ids: ['end'], prefix: 'new-', target }
  const before = structuredClone(input)
  const out = run(input).scene
  assert.deepEqual(keys(out), ['rail', 'end', 'new-rail', 'new-end'])
  assert.deepEqual(out.materials.unused, { color: 'blue' })
  assert.equal(out.instances[3].parent, 'new-rail')
  assert.deepEqual(out.meshes['new-pin'].data.labels, ['end'])
  out.meshes['new-pin'].data.labels.push('x')
  out.instances[3].position[0] = 50
  out.materials.unused.color = 'red'
  assert.deepEqual(input, before)
})

test('reimport with a different prefix, keep only used dependencies', () => {
  const module = run({ scene: fixture(), ids: ['end'] }).scene
  const left = run({ scene: module, prefix: 'L-' }).scene
  const pair = run({ scene: module, prefix: 'R-', target: left }).scene
  assert.deepEqual(keys(pair), ['L-rail', 'L-end', 'R-rail', 'R-end'])
  assert.deepEqual(run({ scene: pair, ids: ['L-end'] }).scene, left)
})

test('refuse collisions in every namespace, even on identical data', () => {
  for (const [table, key, value] of [['meshes', 'x-bar', {}], ['materials', 'x-metal', {}], ['instances', 0,
    { id: 'x-rail', mesh: 'bar', material: 'metal' }]]) {
    const target = structuredClone(example.scene)
    target.instances = []
    target[table][key] = value
    const saved = structuredClone(target)
    assert.throws(() => run({ scene: fixture(), ids: ['rail'], target, prefix: 'x-' }), new RegExp(table + ' collision'))
    assert.deepEqual(target, saved)
  }
  assert.throws(() => run({ ...example, target: run(example).scene }), /collision/)
})

test('detect disconnected cycles and self-parenting in both scenes', () => {
  const bad = fixture()
  bad.instances[0].parent = 'nut'
  assert.throws(() => run({ scene: bad, ids: ['rail'] }), /scene: parent cycle/)
  assert.throws(() => run({ ...example, target: bad }), /target: parent cycle/)
  bad.instances[0].parent = 'tip'
  assert.throws(() => run({ scene: bad }), /parent cycle/)
})

test('reject dangling references, malformed descriptions, duplicate or absent IDs', () => {
  for (const field of ['mesh', 'material', 'parent']) {
    const scene = fixture()
    scene.instances[0][field] = 'not-found'
    assert.throws(() => run({ scene, ids: ['rail'] }), new RegExp('missing ' + field))
  }
  const scene = fixture()
  scene.instances.push(scene.instances[0])
  assert.throws(() => run({ scene }), /duplicate instance/)
  for (const change of [{ ids: [] }, { ids: ['end', 'end'] }, { ids: ['absent'] }, { ids: [3] },
    { includeChildren: 1 }, { prefix: '../' }, { prefix: 'a'.repeat(33) }, { target: null },
    { scene: { ...scene, meshes: { bad: null } } }, { typo: true }]) {
    assert.throws(() => run({ ...example, ...change }), /reuse:/)
  }
  const long = fixture()
  long.instances[1].id = 'a'.repeat(64)
  assert.throws(() => run({ scene: long, prefix: 'x-' }), /after prefix/)
})

test('reject non-JSON, sparse, cyclic or unsafe data without calling accessors', () => {
  const cyclic = {}
  cyclic.self = cyclic
  let called = false
  const getter = { get hidden() { called = true; return 3 } }
  for (const value of [cyclic, getter, new Proxy({}, { ownKeys() { called = true; return [] } }), new Array(2), undefined, NaN, Infinity, 1n, new Date(), () => 1,
    Symbol('x'), JSON.parse('{"__proto__":{}}'), { constructor: {} }, 'a'.repeat(65537),
    Array.from({ length: 25 }).reduce(x => [x], 0), new Array(250001)]) {
    const scene = fixture()
    scene.materials.paint.extra = value
    assert.throws(() => run({ scene, ids: ['rail'] }), /reuse:/)
  }
  assert.equal(called, false)
})

test('iterative traversal handles 4096 reversed nodes and checks merged limits', () => {
  const scene = {
    meshes: { m: {} }, materials: { m: {} },
    instances: Array.from({ length: 4096 }, (_, i) =>
      ({ id: 'n' + i, mesh: 'm', material: 'm', ...(i ? { parent: 'n' + (i - 1) } : {}) })).reverse()
  }
  assert.deepEqual(run({ scene, ids: ['n4095'] }).scene, scene)
  assert.deepEqual(run({ scene, ids: ['n0'], includeChildren: true }).scene, scene)
  assert.throws(() => run({ scene, target: example.scene, prefix: 'z' }), /merged instances limit/)
  scene.instances.push({ id: 'extra', mesh: 'm', material: 'm' })
  assert.throws(() => run({ scene }), /4096/)
})
