// Memory-only adapter for av_score.read + av_score.verify and the timing snapshot.
import { createHash } from 'node:crypto'
import { goodName } from '../../formula.js'

export function check(ok, message) {
  if (!ok) throw new Error('sync: ' + message)
}
export function number(x, min, max, label) {
  check(Number.isFinite(x) && x >= min && x <= max, label + ' outside ' + min + '..' + max)
  return x
}
export function integer(x, min, max, label) {
  check(Number.isInteger(x), label + ' must be an integer')
  return number(x, min, max, label)
}
export function record(o, label, fields) {
  check(o && typeof o === 'object' && !Array.isArray(o), label + ' must be an object')
  if (fields) for (const k of Object.keys(o)) check(fields.includes(k), label + ': unknown field ' + k)
}
export function json(value) {
  let nodes = 0, chars = 0
  function visit(v, depth) {
    check(depth <= 20 && ++nodes <= 300000, 'JSON exceeds node or depth budget')
    if (v === null || typeof v === 'boolean' || Number.isFinite(v)) return
    if (typeof v === 'string') {
      check((chars += v.length) <= 6_000_000, 'JSON exceeds text budget')
      return
    }
    check(typeof v === 'object', 'expected finite JSON data')
    const array = Array.isArray(v)
    check(Object.getPrototypeOf(v) === (array ? Array.prototype : Object.prototype), 'invalid JSON prototype')
    if (array) check(v.length <= 262144, 'array too large')
    const keys = Reflect.ownKeys(v)
    check(array ? keys.length === v.length + 1 : keys.length <= 1024, 'sparse or excessive JSON structure')
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i]
      if (array && k === 'length') continue
      check(typeof k === 'string' && k.length <= 128 && !['__proto__','prototype','constructor'].includes(k)
        && (!array || k === String(i)), 'invalid JSON key')
      const d = Object.getOwnPropertyDescriptor(v,k)
      check(d.enumerable && Object.hasOwn(d,'value'), 'expected plain JSON data')
      visit(d.value, depth + 1)
    }
  }
  visit(value, 0)
}
export const digest = data => createHash('sha256').update(data, 'utf8').digest('hex')

function snapshot(value, limit, label) {
  const raw = typeof value === 'string' ? value : JSON.stringify(value)
  check(raw && Buffer.byteLength(raw) <= limit, label + ' missing or too large')
  if (typeof value !== 'string') return { data:value, raw }
  let data
  try { data = JSON.parse(raw) } catch { throw new Error('sync: invalid inline ' + label + ' JSON') }
  json(data)
  return { data, raw }
}

function validateClock(c,t) {
  record(c,'score.clock',['start','duration','fps','frames','samples','sampleRate','bpm','offset','beatsPerBar'])
  number(t.bpm,30,300,'bpm')
  integer(t.beatsPerBar ?? 4,1,12,'beatsPerBar')
  number(t.offset ?? 0,-36000,36000,'offset')
  const seconds = number(t.seconds ?? t.duration,0.001,36000,'seconds')
  number(c.start,0,36000,'start')
  number(c.duration,0.001,Math.min(36000,seconds-c.start+1e-8),'duration')
  number(c.fps,1,240,'fps')
  integer(c.sampleRate,8000,384000,'sampleRate')
  check(c.frames > 0 && c.frames === Math.round(c.duration*c.fps)
    && c.samples === Math.round(c.duration*c.sampleRate) && c.bpm === t.bpm
    && c.beatsPerBar === (t.beatsPerBar ?? 4) && c.offset === (t.offset ?? 0), 'inconsistent AV clock')
}

// Decide which clip owns the source instant before rounding to nanoseconds.
// Adjacent decimal cuts may differ by an ulp (e.g. 0.1 + 0.2 versus 0.3).
export function clipTime(when, {start,duration}) {
  const end = start + duration
  if (when < start - 2*Number.EPSILON*start || when >= end - 2*Number.EPSILON*end) return null
  const local = Math.max(0,when-start)
  const rounded = +local.toFixed(9)
  return rounded < duration ? rounded : Math.floor(local*1e9)/1e9
}

export function readAV({score, verification, timing, version}) {
  check(typeof version === 'string' && /^v[1-9]\d{0,15}$/.test(version), 'expected version vN')
  const { data:s, raw } = snapshot(score, 2_000_000, 'score')
  record(s,'score')
  record(verification,'verification')
  check(s.schema === 'roccia.av/1' && typeof s.name === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(s.name), 'invalid AV score')
  integer(s.revision,1,Number.MAX_SAFE_INTEGER,'revision')
  const v = verification
  check(v.ok === true && Array.isArray(v.issues) && v.issues.length === 0, 'AV verification failed')
  check(v.name === s.name && v.revision === s.revision && v.version === version && s.version === version,
    'AV name, revision or version mismatch')
  // read adds sha256 and file to the persisted revision. Raw JSON preserves exact bytes.
  const { sha256, file, ...persisted } = s
  const dir = 'av/'+s.name+'/'
  if (file !== undefined)
    check(file === dir+String(s.revision).padStart(8,'0')+'.json','AV revision file mismatch')
  const hash = digest(typeof score === 'string' ? raw : JSON.stringify(persisted))
  check(hash === v.sha256 && (sha256 === undefined || sha256 === hash), 'score SHA-256 mismatch')
  const map = snapshot(timing, 4_000_000, 'timing')
  check(digest(map.raw) === s.timingSha256, 'timing SHA-256 mismatch')
  const t = map.data
  record(t,'timing')
  check((t.schema ?? t.format) === 'roccia.timing/1' && t.source?.version === version,
    'timing schema or source version mismatch')
  validateClock(s.clock,t)
  if (s.music !== undefined) {
    record(s.music,'score.music')
    if ('timing' in s.music) check(s.music.timing === dir+'timing-'+s.timingSha256+'.json','AV timing reference mismatch')
    if ('start' in s.music) check(s.music.start === s.clock.start,'AV start mismatch')
  }
  const sections=t.sections ?? [], moments=t.moments ?? []
  check(Array.isArray(sections) && Array.isArray(moments),'expected sections and moments arrays')
  for (const section of sections) {
    record(section,'section')
    check(typeof section.name === 'string' && section.name.trim() && section.name.length <= 128,'section name')
    number(section.from,-36000,36000,'section start')
    check(number(section.to,section.from,36000,'section end') > section.from,'empty section')
  }
  for (const moment of moments) {
    record(moment,'moment')
    number(moment.second,-36000,36000,'moment time')
  }
  const hits=t.hits ?? {}, signals=t.signals ?? {}
  record(hits,'hits')
  record(signals,'signals')
  check(Object.keys(hits).length + Object.keys(signals).length <= 128, 'too many channels')
  const events = new Map()
  let count = 0
  for (const [k,list] of Object.entries(hits)) {
    goodName(k,'hits')
    check(Array.isArray(list) && (count += list.length) <= 50000, 'expected at most 50000 hits')
    const rows = []
    let last = -36000
    for (const hit of list) {
      check(typeof hit === 'number' || (Array.isArray(hit) && hit.length === 2), 'invalid hit')
      const [when,level] = Array.isArray(hit) ? hit : [hit,1]
      last = number(when,last,36000,'ordered hit time')
      number(level,0,1e6,'hit level')
      const at = clipTime(when,s.clock)
      if (at !== null) rows.push([Math.round(at*1e9),level])
    }
    events.set(k, rows)
  }
  for (const [k,curve] of Object.entries(signals)) {
    goodName(k,'signals')
    record(curve,'curve')
    number(curve.fps,0.01,96000,'signal fps')
    check(Array.isArray(curve.values) && curve.values.length, 'empty signal')
    for (const x of curve.values) number(x,-1e9,1e9,'signal value')
  }
  return { clock:s.clock, signals, events, identity:{ name:s.name, revision:s.revision, version,
    sha256:hash, timingSha256:s.timingSha256, synthetic:t.source.by === 'synthetic' } }
}
