import { types } from 'node:util'

// A module is itself a scene. Only instance.mesh, .material and .parent are edges.
export const example = {
  scene: {
    meshes: { bar: { type: 'box', size: [2, 0.1, 0.1] }, pin: { type: 'sphere', radius: 0.1 } },
    materials: { metal: { color: '#b2bdc7' } },
    instances: [
      { id: 'rail', mesh: 'bar', material: 'metal' },
      { id: 'end', mesh: 'pin', material: 'metal', parent: 'rail', position: [1, 0, 0] }
    ]
  },
  ids: ['rail'], includeChildren: true, prefix: 'left-'
}

const MAX = 4096
const reserved = new Set([...Object.getOwnPropertyNames(Object.prototype), 'prototype'])

function check(ok, message) {
  if (!ok) throw new TypeError('reuse: ' + message)
}

function record(value, label) {
  check(value !== null && typeof value === 'object' && !Array.isArray(value), label + ' must be an object')
}

function fields(value, allowed, label) {
  record(value, label)
  for (const key of Object.keys(value)) check(allowed.includes(key), label + ': unknown field ' + key)
}

// Bound the expanded tree, including repeated references. Never invoke getters or toJSON.
function snapshot(input) {
  let values = 250000, chars = 4000000
  const path = new Set()
  function text(s) {
    chars -= s.length
    check(s.length <= 65536 && chars >= 0, 'JSON text limit exceeded')
  }
  function copy(value, depth) {
    check(--values >= 0 && depth <= 24, 'JSON size or depth limit exceeded')
    if (typeof value === 'string') text(value)
    if (value === null || typeof value === 'boolean' || typeof value === 'string' || Number.isFinite(value)) return value
    check(typeof value === 'object' && !types.isProxy(value), 'expected finite JSON data')
    check(!path.has(value), 'cyclic JSON data')
    path.add(value)
    const array = Array.isArray(value)
    const proto = Object.getPrototypeOf(value)
    check(array ? proto === Array.prototype && value.length <= values : proto === null || proto === Object.prototype,
      'expected plain JSON object or bounded array')
    const keys = Reflect.ownKeys(value)
    check(array ? keys.length === value.length + 1 : keys.length <= values, 'invalid or oversized JSON container')
    const out = array ? [] : {}
    for (let i = 0; i < (array ? value.length : keys.length); i++) {
      const key = array ? String(i) : keys[i]
      check(typeof key === 'string' && !reserved.has(key), 'unsafe JSON key')
      if (!array) text(key)
      const d = Object.getOwnPropertyDescriptor(value, key)
      check(d?.enumerable && Object.hasOwn(d, 'value'), 'expected dense JSON data properties')
      out[key] = copy(d.value, depth + 1)
    }
    path.delete(value)
    return out
  }
  return copy(input, 0)
}

function id(value, label) {
  check(typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value) && !reserved.has(value),
    label + ': invalid ID (1..64 characters)')
  return value
}

const libraries = ['meshes', 'materials']

function inspect(scene, label) {
  fields(scene, [...libraries, 'instances'], label)
  for (const table of libraries) {
    record(scene[table], label + '.' + table)
    const keys = Object.keys(scene[table])
    check(keys.length <= MAX, table + ' limit exceeded')
    for (const key of keys) {
      id(key, table)
      record(scene[table][key], table + '.' + key)
    }
  }
  const rows = scene.instances
  check(Array.isArray(rows) && rows.length <= MAX, label + '.instances must be an array of at most ' + MAX)
  const nodes = new Map(), order = []
  for (const row of rows) {
    record(row, label + ' instance')
    const key = id(row.id, label + ' instance')
    check(!nodes.has(key), label + ': duplicate instance ' + key)
    check(Object.hasOwn(scene.meshes, id(row.mesh, key + '.mesh')), key + ': missing mesh ' + row.mesh)
    check(Object.hasOwn(scene.materials, id(row.material, key + '.material')), key + ': missing material ' + row.material)
    nodes.set(key, { row, children: [] })
  }
  for (const row of rows) {
    if (row.parent === undefined) order.push(row)
    else {
      const parent = nodes.get(id(row.parent, row.id + '.parent'))
      check(parent, row.id + ': missing parent ' + row.parent)
      parent.children.push(row)
    }
  }
  // With at most one parent, every acyclic component is reachable from a root.
  for (let i = 0; i < order.length; i++) {
    for (const child of nodes.get(order[i].id).children) order.push(child)
  }
  check(order.length === rows.length, label + ': parent cycle')
  return { nodes, order }
}

export function run(input) {
  const request = snapshot(input)
  fields(request, ['scene', 'target', 'ids', 'includeChildren', 'prefix'], 'input')
  const { scene, target = { meshes: {}, materials: {}, instances: [] },
    ids, includeChildren = false, prefix = '' } = request
  check(typeof includeChildren === 'boolean', 'includeChildren must be boolean')
  check(typeof prefix === 'string' && /^(?:[A-Za-z][A-Za-z0-9_-]{0,31})?$/.test(prefix), 'invalid prefix')
  const { nodes, order } = inspect(scene, 'scene')
  const existing = inspect(target, 'target').nodes
  const selected = new Set()
  if (ids === undefined) {
    for (const key of nodes.keys()) selected.add(key)
  } else {
    check(Array.isArray(ids) && ids.length > 0 && ids.length <= MAX, 'ids must contain 1..4096 instance IDs')
    for (const key of ids) {
      check(nodes.has(id(key, 'ids')), 'unknown instance ' + key)
      check(!selected.has(key), 'duplicate selection ' + key)
      selected.add(key)
    }
  }
  // Expand descendants first so an implicit ancestor never pulls in siblings.
  if (includeChildren) {
    for (const row of order) if (selected.has(row.parent)) selected.add(row.id)
  }
  for (let i = order.length - 1; i >= 0; i--) {
    const row = order[i]
    if (selected.has(row.id) && row.parent !== undefined) selected.add(row.parent)
  }
  check(existing.size + selected.size <= MAX, 'merged instances limit exceeded')
  const remap = { meshes: {}, materials: {}, instances: {} }
  function rename(table, key) {
    if (Object.hasOwn(remap[table], key)) return remap[table][key]
    const next = id(prefix + key, table + ' after prefix')
    const collision = table === 'instances' ? existing.has(next) : Object.hasOwn(target[table], next)
    check(!collision, table + ' collision on ' + next + ', choose another prefix')
    remap[table][key] = next
    if (table !== 'instances') target[table][next] = scene[table][key]
    return next
  }
  for (const row of scene.instances) {
    if (!selected.has(row.id)) continue
    const added = { ...row, id: rename('instances', row.id),
      mesh: rename('meshes', row.mesh), material: rename('materials', row.material) }
    if (row.parent !== undefined) added.parent = rename('instances', row.parent)
    target.instances.push(added)
  }
  for (const table of libraries) check(Object.keys(target[table]).length <= MAX, 'merged ' + table + ' limit exceeded')
  return { scene: target, remap }
}
