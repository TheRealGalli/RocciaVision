import { isProxy } from 'node:util/types'

// Serial actions for a fictional indexing machine. Times are seconds.
export const example = {
  parts: [
    { id: 'frame', states: ['loose','fixed'], initial: 'loose' },
    { id: 'drum', states: ['loose','mounted','running','stopped'], initial: 'loose',
      signals: { lift: 0, speed: 0 } },
    { id: 'guard', states: ['open','closed'], initial: 'open', signals: { closure: 0 } }
  ],
  actions: [
    { id: 'spin', part: 'drum', from: 'mounted', to: 'running', requires: { guard: 'closed' },
      duration: 2, signals: { speed: 1 }, easing: 'smooth' },
    { id: 'mount', part: 'drum', from: 'loose', to: 'mounted',
      requires: { frame: 'fixed', guard: 'open' }, duration: 2, signals: { lift: 1 } },
    { id: 'anchor', part: 'frame', from: 'loose', to: 'fixed', duration: 1 },
    { id: 'close', part: 'guard', from: 'open', to: 'closed', after: ['mount'],
      duration: 1, signals: { closure: 1 } },
    { id: 'stop', part: 'drum', from: 'running', to: 'stopped', duration: 1, signals: { speed: 0 } }
  ],
  time: 5
}

function check(ok, path, message) {
  if (!ok) throw new TypeError('function: ' + path + ' — ' + message)
}

const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const safe = key => key !== 'prototype' && !Object.hasOwn(Object.prototype, key)
function name(key, path) {
  check(typeof key === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(key) && safe(key), path, 'invalid ID')
}

// Copy data descriptors before reading fields. Count shared branches on each use.
function snapshot(input) {
  let budget = 20000
  function copy(value, path, depth) {
    check(--budget >= 0 && depth <= 8, path, 'JSON size or depth limit')
    if (typeof value === 'number') {
      check(Number.isFinite(value) && Math.abs(value) <= 1e9, path, 'expected finite number within ±1e9')
      return value || 0
    }
    if (typeof value === 'string') {
      check(value.length <= 48, path, 'string too long')
      return value
    }
    check(value !== null && typeof value === 'object' && !isProxy(value), path, 'expected JSON data')
    const array = Array.isArray(value), proto = Object.getPrototypeOf(value)
    check(array ? proto === Array.prototype && value.length <= 128 : proto === Object.prototype || proto === null,
      path, 'invalid container or array exceeds 128 entries')
    const keys = Reflect.ownKeys(value)
    check(array ? keys.length === value.length + 1 : keys.length <= 64, path, 'invalid container size')
    if (!array) {
      for (const k of keys) name(k, path)
      keys.sort()
    }
    const result = array ? [] : {}
    for (let i = 0; i < (array ? value.length : keys.length); i++) {
      const k = array ? String(i) : keys[i]
      const d = Object.getOwnPropertyDescriptor(value, k)
      check(d?.enumerable && Object.hasOwn(d, 'value'), path, 'expected plain JSON properties')
      result[k] = copy(d.value, path + '.' + k, depth + 1)
    }
    return result
  }
  return copy(input, 'input', 0)
}

function fields(data, path, required, optional = []) {
  check(record(data), path, 'expected object')
  for (const k of required) check(Object.hasOwn(data, k), path, 'missing ' + k)
  for (const k of Object.keys(data)) check(required.includes(k) || optional.includes(k), path, 'unknown field ' + k)
}

function list(data, path, min, max) {
  check(Array.isArray(data) && data.length >= min && data.length <= max, path, 'expected ' + min + '..' + max + ' entries')
}

function channels(values, path, initial) {
  check(record(values) && Object.keys(values).length <= 8, path, 'expected up to 8 channels')
  for (const [k,v] of Object.entries(values)) {
    check(Number.isFinite(v) && (!initial || Object.hasOwn(initial,k)), path + '.' + k, 'unknown channel or invalid value')
  }
}

function compile(input) {
  fields(input, 'input', ['parts','actions'], ['time'])
  const { parts, actions, time = 0 } = input
  check(Number.isFinite(time) && time >= 0, 'time', 'expected nonnegative seconds')
  list(parts, 'parts', 1, 64)
  list(actions, 'actions', 1, 128)
  const byPart = new Map(), byAction = new Map()
  for (const [i,p] of parts.entries()) {
    const path = 'parts.' + i
    fields(p, path, ['id','states','initial'], ['signals'])
    name(p.id, path)
    check(!byPart.has(p.id), path, 'duplicate part ' + p.id)
    list(p.states, path + '.states', 1, 32)
    for (const state of p.states) name(state, path + '.states')
    check(new Set(p.states).size === p.states.length && p.states.includes(p.initial), path, 'duplicate states or unknown initial state')
    p.signals ??= {}
    channels(p.signals, path + '.signals')
    byPart.set(p.id, p)
  }
  for (const [i,a] of actions.entries()) {
    const path = 'actions.' + i
    fields(a, path, ['id','part','from','to','duration'], ['after','requires','signals','easing'])
    name(a.id, path)
    check(!byAction.has(a.id), path, 'duplicate action ' + a.id)
    const p = byPart.get(a.part)
    check(p && p.states.includes(a.from) && p.states.includes(a.to), path, 'unknown part or state transition')
    check(Number.isFinite(a.duration) && a.duration > 0 && a.duration <= 86400 &&
      Math.round(a.duration * 1e6) / 1e6 === a.duration,
      path + '.duration', 'expected 0.000001..86400 seconds in whole microseconds')
    a.ticks = Math.round(a.duration * 1e6)
    a.easing ??= 'linear'
    check(['linear','smooth','step'].includes(a.easing), path, 'invalid easing')
    a.signals ??= {}
    channels(a.signals, path + '.signals', p.signals)
    a.after ??= []
    list(a.after, path + '.after', 0, 16)
    check(new Set(a.after).size === a.after.length, path, 'duplicate prerequisite')
    a.requires ??= {}
    check(record(a.requires) && Object.keys(a.requires).length <= 16, path + '.requires', 'expected up to 16 state conditions')
    for (const [part,state] of Object.entries(a.requires)) {
      check(byPart.get(part)?.states.includes(state) && (part !== a.part || state === a.from),
        path + '.requires.' + part, 'unknown or contradictory state')
    }
    a.conditions = Object.entries({ ...a.requires, [a.part]: a.from })
    byAction.set(a.id,a)
  }
  const visiting = new Set(), checked = new Set()
  function visit(id) {
    if (checked.has(id)) return
    check(byAction.has(id), 'after', 'unknown prerequisite action')
    check(!visiting.has(id), 'after', 'dependency cycle at ' + id)
    visiting.add(id)
    for (const other of byAction.get(id).after) visit(other)
    visiting.delete(id)
    checked.add(id)
  }
  for (const id of byAction.keys()) visit(id)
  return { parts, actions: [...byAction.keys()].sort().map(id => byAction.get(id)), time }
}

// Search lexicographically, undoing choices that would strand a later action.
function sequence(parts, actions) {
  const states = new Map(parts.map(p => [p.id, p.initial]))
  const done = new Set(), order = []
  let budget = 4096
  function search() {
    if (order.length === actions.length) return true
    check(--budget >= 0, 'actions', 'search limit reached, add explicit after constraints')
    for (const a of actions) {
      if (done.has(a.id) || !a.after.every(id => done.has(id)) ||
          !a.conditions.every(([id,state]) => states.get(id) === state)) continue
      done.add(a.id)
      states.set(a.part, a.to)
      order.push(a)
      if (search()) return true
      order.pop()
      states.set(a.part, a.from)
      done.delete(a.id)
    }
    return false
  }
  check(search(), 'actions', 'no sequence satisfies all prerequisites and states')
  return order
}

export function run(input) {
  const { parts, actions, time } = compile(snapshot(input))
  const order = sequence(parts, actions)
  const states = Object.fromEntries(parts.map(p => [p.id, p.initial]))
  const signals = Object.fromEntries(parts.map(p => [p.id, { ...p.signals }]))
  const targets = Object.fromEntries(parts.map(p => [p.id, { ...p.signals }]))
  const timeline = [], constraints = []
  let ticks = 0, active = null, progress = 1
  for (const a of order) {
    const { id, part, from, to, easing } = a
    const start = ticks / 1e6
    ticks += a.ticks
    const end = ticks / 1e6
    const ramps = {}
    for (const [key,target] of Object.entries(a.signals)) {
      ramps[key] = { from: targets[part][key], to: target }
      targets[part][key] = target
    }
    timeline.push({ id, part, from, to, start, end, easing, signals: ramps })
    constraints.push({ id, after: a.after, requires: Object.fromEntries(a.conditions) })
    if (time >= end) {
      states[part] = to
      Object.assign(signals[part], a.signals)
    } else if (time >= start) {
      active = id
      progress = (time - start) / (end - start)
      const u = easing === 'step' ? 0 : easing === 'smooth' ? progress ** 2 * (3 - 2 * progress) : progress
      for (const [key,ramp] of Object.entries(ramps)) {
        signals[part][key] = ramp.from + (ramp.to - ramp.from) * u
      }
    }
  }
  const duration = ticks / 1e6
  return { sequence: order.map(a => a.id), duration, timeline, constraints,
    time: Math.min(time, duration), active, progress, states, signals }
}
