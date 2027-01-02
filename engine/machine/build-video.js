import { isProxy } from 'node:util/types'
import { compileBuild } from './build.js'
import { validateDesignSource, designCloud } from '../design-3d.js'
import { MAX_JOINTS } from '../core/particle-motion.js'

function check(ok, message) {
  if (!ok) throw new TypeError('buildVideo: ' + message)
}

// Inspect descriptors before reading data, including nested design formulas.
function json(value, path, stack = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)) return
  check(typeof value === 'object' && !isProxy(value), path + ' requires finite JSON data')
  const array = Array.isArray(value), proto = Object.getPrototypeOf(value)
  check(array ? proto === Array.prototype : proto === Object.prototype || proto === null,
    path + ' requires plain JSON data')
  check(stack.size < 32 && !stack.has(value), path + ' is cyclic or exceeds 32 levels')
  stack.add(value)
  const keys = Reflect.ownKeys(value)
  if (array) check(keys.length === value.length + 1, path + ' requires a dense array')
  for (const [i, key] of keys.entries()) {
    if (array && key === 'length') continue
    const d = Object.getOwnPropertyDescriptor(value, key)
    check(typeof key === 'string' && (!array || key === String(i)) && d.enumerable && Object.hasOwn(d, 'value'),
      path + ' contains a non-JSON property')
    json(d.value, path + '.' + key, stack)
  }
  stack.delete(value)
}

/**
 * Same stages as compileBuild. XYZ from is a displacement in normalized
 * cloud units (+Y up), i.e. metres / frame.metresPerUnit.
 * The shot supplies p in [0,1] at its own seconds and fps. Absolute shifts
 * from the assembled source need no initial rigid key or playback state.
 */
export function buildVideo(design, stages, options = {}) {
  json(options, 'options')
  check(options && typeof options === 'object' && !Array.isArray(options), 'expected options object')
  for (const key of Object.keys(options)) check(['seconds', 'fps', 'count'].includes(key), 'unknown option ' + key)
  const { seconds = 2, fps = 30 } = options
  check(Number.isFinite(seconds) && seconds > 0 && seconds <= 900, 'expected 0 < seconds <= 900')
  check(Number.isFinite(fps) && fps >= 1 && fps <= 480, 'expected fps in 1..480')
  json(design, 'design')
  json(stages, 'stages')
  // The study validator runs compileBuild on one row per resolved part.
  const source = { design: structuredClone(design) }
  validateDesignSource({ design, study: { progress: 0, stages } }, options.count)
  const { count } = options
  const rotate = stages.some(s => s.turn)
  if (rotate || count !== undefined)
    check(Number.isInteger(count) && count >= 1 && count <= 262144, 'turn requires count from the part count to 262144')
  // Use exactly the same sampled centroids as study. Keep this count at playback.
  const centers = rotate ? compileBuild(designCloud(source, count), stages).centers : null
  const motion = []
  for (const [i, stage] of stages.entries()) {
    const { start, end, from } = stage
    check(from.every(v => Math.abs(v) <= 1e8), 'stages[' + i + '].from exceeds native limit 1e8')
    // Quintic easing identical to build.js, including the holds at both ends.
    const t = 'clamp((' + end + '-p)/' + (end - start) + ',0,1)'
    const weight = 'min(1,' + t + '^3*(10+' + t + '*(6*' + t + '-15)))'
    const eased = v => v === 0 ? 0 : '(' + v + ')*' + weight
    const shift = from.map(eased)
    const rotation = stage.turn ? {pivot: centers[i], rotate: stage.turn.map(eased)} : {}
    if (stage.turn) check(stage.turn.every(v => Math.abs(v) <= 1e6), 'turn exceeds angular limit')
    const sorted = [...stage.parts].sort((a, b) => a - b)
    for (let j = 0; j < sorted.length; j++) {
      const firstPart = sorted[j]
      while (sorted[j + 1] === sorted[j] + 1) j++
      motion.push({ firstPart, lastPart: sorted[j], shift: [...shift], ...rotation })
      check(motion.length <= MAX_JOINTS, 'expected at most ' + MAX_JOINTS + ' native part ranges')
    }
  }
  return { source, set: { motion }, ...(count === undefined ? {} : { count }) }
}
