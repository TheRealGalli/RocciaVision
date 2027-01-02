import { isProxy } from 'node:util/types'

export function check(ok, path, message) {
  if (!ok) throw new TypeError(`recipes: ${path}: ${message}`)
}

export const record = v => v !== null && typeof v === 'object' && !Array.isArray(v)
export function fields(value, path, required, optional = []) {
  check(record(value), path, 'expected an object')
  for (const key of required) check(Object.hasOwn(value, key), path, 'missing ' + key)
  for (const key of Object.keys(value)) {
    check(required.includes(key) || optional.includes(key), path, 'unexpected field ' + key)
  }
}

export function name(value, path) {
  check(typeof value === 'string' && /^[A-Za-z][A-Za-z0-9_-]{0,47}$/.test(value) &&
    value !== 'prototype' && !Object.hasOwn(Object.prototype, value), path, 'expected a safe identifier')
  return value
}

// Snapshot before inspecting any field. Count repeated references each time,
// so even a shared input graph cannot expand beyond the JSON budget.
export function snapshot(input) {
  let remaining = 20000, chars = 262144
  const parents = new Set()
  function copy(v, path, depth) {
    check(--remaining >= 0 && depth <= 16, path, 'JSON node or depth limit')
    if (v === null || typeof v === 'boolean') return v
    if (typeof v === 'number') {
      check(Number.isFinite(v) && Math.abs(v) <= 1e9, path, 'expected a finite number within ±1e9')
      return v === 0 ? 0 : v
    }
    if (typeof v === 'string') {
      check(v.length <= 128 && (chars -= v.length) >= 0, path, 'string limit')
      return v
    }
    check(typeof v === 'object' && !isProxy(v) && !parents.has(v), path, 'expected acyclic JSON data')
    const array = Array.isArray(v), proto = Object.getPrototypeOf(v)
    check(array ? proto === Array.prototype && v.length <= 256 : proto === Object.prototype || proto === null,
      path, 'expected plain JSON containers of at most 256 entries')
    const keys = Reflect.ownKeys(v)
    check(array ? keys.length === v.length + 1 : keys.length <= 256, path, 'container limit or sparse array')
    parents.add(v)
    const result = array ? [] : {}
    if (!array) {
      check(keys.every(key => typeof key === 'string' && key.length <= 64 &&
        !['__proto__','prototype','constructor'].includes(key)), path, 'unsafe key')
      keys.sort()
    }
    for (let i = 0; i < (array ? v.length : keys.length); i++) {
      const key = array ? String(i) : keys[i]
      const d = Object.getOwnPropertyDescriptor(v, key)
      check(d?.enumerable && Object.hasOwn(d, 'value') && (chars -= key.length) >= 0,
        path, 'expected JSON data properties within text budget')
      result[key] = copy(d.value, path + '.' + key, depth + 1)
    }
    parents.delete(v)
    return result
  }
  return copy(input, 'input', 0)
}

function map(value, path, limit) {
  check(record(value) && Object.keys(value).length <= limit, path, 'expected a map of at most ' + limit)
  for (const key of Object.keys(value)) name(key, path)
  return value
}

export function accepts(def, value) {
  if (def.type === 'boolean') return typeof value === 'boolean'
  if (def.type === 'enum') return def.choices.includes(value)
  return Number.isFinite(value) && value >= def.min && value <= def.max &&
    (def.type !== 'integer' || Number.isInteger(value))
}

export function overrides(values, params, path) {
  for (const [k,v] of Object.entries(map(values, path, 32))) {
    check(Object.hasOwn(params, k) && accepts(params[k], v), path + '.' + k, 'unknown parameter or invalid value')
  }
  return values
}

function definitions(params) {
  for (const [key,def] of Object.entries(map(params, 'params', 32))) {
    const path = 'params.' + key
    check(record(def), path, 'expected a parameter definition')
    if (def.type === 'number' || def.type === 'integer') {
      fields(def, path, ['type','min','max','default'])
      const numeric = def.type === 'integer' ? Number.isInteger : Number.isFinite
      check(numeric(def.min) && numeric(def.max) && def.min <= def.max, path, 'invalid range')
    } else if (def.type === 'enum') {
      fields(def, path, ['type','choices','default'])
      const a = def.choices
      check(Array.isArray(a) && a.length >= 1 && a.length <= 32 && new Set(a).size === a.length,
        path, 'expected 1..32 distinct choices')
      for (const entry of a) {
        if (typeof entry !== 'string' || !/^#[0-9a-f]{6}$/i.test(entry)) name(entry, path)
      }
      a.sort()
    } else {
      check(def.type === 'boolean', path, 'expected number, integer, boolean or enum')
      fields(def, path, ['type','default'])
    }
    check(accepts(def, def.default), path + '.default', 'outside declared domain')
  }
  return params
}

export const current = 'vision.recipe/2'
export function normalize(source) {
  check(record(source) && [current, 'vision.recipe/1'].includes(source.schema), 'recipe.schema', 'unsupported schema')
  const legacy = source.schema === 'vision.recipe/1'
  fields(source, 'recipe', ['schema','id',legacy ? 'objects' : 'scene'],
    legacy ? ['params','variants','camera','lights'] : ['params','variants'])
  const { id, params = {}, variants = {} } = source
  name(id, 'recipe.id')
  definitions(params)
  for (const [key, values] of Object.entries(map(variants, 'variants', 16))) {
    overrides(values, params, 'variants.' + key)
  }
  // Match snapshot's sorted v2 keys so migration preserves serialized order on rerun.
  const scene = legacy ? Object.fromEntries(['camera','lights','objects']
    .filter(k => Object.hasOwn(source, k)).map(k => [k, source[k]])) : source.scene
  fields(scene, 'scene', ['objects'], ['camera','lights'])
  return { schema: current, id, params, variants, scene }
}
