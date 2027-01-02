// Evidence for completed exports, not a filesystem scan. Match the digest
// written by solid_studio against the normalized source scene (not the media).
import { createHash } from 'node:crypto'
import { filmFrames } from '../../solids/frame-count.js'
import { checkCameraSamples } from '../../solids/camera-check.js'
import { validatePhoto } from '../../solids/photo.js'
import { record, list } from './input.js'

const kinds = {
  photo: ['images','png',['seconds','grade','temporal','shutter']],
  film: ['out','mp4',['grade','temporal','shutter']],
  model: ['assets','rvp',['seconds','points']]
}
const integer = (x,lo,hi) => Number.isSafeInteger(x) && x >= lo && x <= hi
const bytes = x => integer(x,1,Number.MAX_SAFE_INTEGER)
const validBackend = x => x === 'cpu' || x === 'gpu'
const check = (v,reason) => { if (!v) throw new TypeError('revision archive: ' + reason) }

// Result reports can contain nested metrics. Bound all metadata, even fields
// that do not enter a decision. Reject getters without invoking them.
function inspectJSON(value,budget,depth=0) {
  check(depth <= 20 && --budget.nodes >= 0,'metadata exceeds nesting or item limit')
  if (typeof value === 'string') {
    budget.chars -= value.length
    check(budget.chars >= 0,'metadata text limit')
  } else if (value !== null && typeof value === 'object') {
    const array = Array.isArray(value)
    check(array ? Object.getPrototypeOf(value) === Array.prototype :
      [null,Object.prototype].includes(Object.getPrototypeOf(value)),'expected plain JSON')
    if (array) check(value.length <= budget.nodes,'array too long')
    const keys = Reflect.ownKeys(value)
    check(array ? keys.length === value.length+1 : keys.length <= 1024,'invalid collection')
    for (let i=0; i<(array ? value.length : keys.length); i++) {
      const key = array ? String(i) : keys[i]
      check(typeof key === 'string' && key.length <= 128,'invalid key')
      const d = Object.getOwnPropertyDescriptor(value,key)
      check(d?.enumerable && Object.hasOwn(d,'value'),'expected JSON data')
      inspectJSON(d.value,budget,depth+1)
    }
  } else check(value === null || typeof value === 'boolean' || Number.isFinite(value),'invalid JSON value')
}

function settings(op,raw) {
  const keys = kinds[op][2]
  const s = record(raw,keys,'renderSettings')
  check(keys.every(k => k in s),'incomplete renderSettings')
  if (op !== 'film') check(Number.isFinite(s.seconds) && s.seconds>=0 && s.seconds<=300,'invalid seconds')
  if (op === 'model') check(integer(s.points,100,1000000),'invalid points')
  else {
    check(integer(s.temporal,1,8) && Number.isFinite(s.shutter) && s.shutter>=0 && s.shutter<=1,'invalid shutter settings')
    s.grade = validatePhoto(s.grade)
  }
  return s
}

function evidence(r,op,name,scene,digest,revision) {
  if (!r) return 'receipt-missing'
  if (r.schema !== 'roccia.solids.export/1') return 'receipt-schema'
  if (r.name !== name || r.op !== op || r.result?.op !== op) return 'different-export'
  if (!integer(r.revision,1,999999) || r.result.revision !== r.revision ||
      (revision !== null && r.revision !== revision)) return 'revision-mismatch'
  if (r.sceneSha256 !== digest) return 'scene-mismatch'
  const out = r.result
  const [folder,ext] = kinds[op]
  const suffix = typeof out.file === 'string' && /-v(\d{6})\.[a-z0-9]+$/.exec(out.file)
  if (!suffix || !Number(suffix[1]) || out.file !== folder+'/'+name+'-v'+suffix[1]+'.'+ext) return 'invalid-path'
  if (!bytes(out.bytes)) return 'missing-byte-count'
  let s
  try { s = settings(op,r.renderSettings) } catch { return 'invalid-settings' }
  if (op !== 'film' && (s.seconds > scene.duration || out.seconds !== s.seconds)) return 'time-mismatch'
  if (op === 'model') {
    if (s.points < scene.objects.length || out.count !== s.points || out.format !== 'rvp-2' || out.storage !== 'exact')
      return 'invalid-model'
    if ((out.parts !== undefined && out.parts !== scene.objects.length) || !Array.isArray(out.partIds) || out.partIds.length !== scene.objects.length ||
        scene.objects.some((o,i) => o.id !== out.partIds[i])) return 'part-order-mismatch'
  } else {
    if (!validBackend(out.backend)) return 'backend-unknown'
    if (out.width !== scene.size[0] || out.height !== scene.size[1]) return 'size-mismatch'
    if (op === 'film') {
      const n = filmFrames(scene), c = out.container
      if (out.width%2 || out.height%2 || out.fps !== scene.fps || out.frames !== n ||
          out.seconds !== n/scene.fps || (out.reused !== undefined && !integer(out.reused,0,n))) return 'film-mismatch'
      if (c !== undefined && (c?.frames !== n || c.width !== out.width || c.height !== out.height ||
          !Number.isFinite(c.seconds) || c.seconds<=0 || Math.abs(c.seconds*scene.fps-n)>1+1e-8)) return 'container-mismatch'
    }
  }
  return s
}

function differentGrade(a,b) {
  return Object.keys(a).some(key => a[key] !== b[key])
}

export function archivePlan(pair, before, after, changed) {
  inspectJSON(pair.archive,{nodes:131072,chars:2097152})
  const archive = record(pair.archive,['name','sameEnvironment','entries'],'archive')
  const {name,sameEnvironment} = archive
  check(typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(name),'invalid scene name')
  check(sameEnvironment === undefined || typeof sameEnvironment === 'boolean','invalid sameEnvironment')
  const digest = createHash('sha256').update(JSON.stringify(before)).digest('hex')
  const checkedFilms = new Set()
  const counts = {reuse:0,regenerate:0,unknown:0}
  const entries = list(archive.entries,'archive.entries',16).map((raw,index) => {
    const path = 'archive.entries[' + index + ']'
    const {op,receipt,media,target={}} = record(raw,['op','receipt','media','target'],path)
    check(typeof op === 'string' && Object.hasOwn(kinds,op),'invalid op')
    const keys = kinds[op][2]
    const patch = record(target,op === 'model' ? keys : [...keys,'backend'],path+'.target')
    if ('backend' in patch) check(validBackend(patch.backend) || patch.backend === 'auto','invalid backend')
    const file = media === undefined ? null : record(media,['file','status','bytes'],path+'.media')
    if (file) check(typeof file.file === 'string' && ['verified','unknown','missing','invalid'].includes(file.status)
      && (!('bytes' in file) || integer(file.bytes,0,Number.MAX_SAFE_INTEGER)),'invalid media evidence')
    const row = {index,op}
    const decide = (action,reason) => {
      counts[action]++
      return {...row,action,reason}
    }
    const unknown = reason => decide('unknown',reason)
    const regenerate = reason => decide('regenerate',reason)
    const original = evidence(receipt,op,name,before,digest,pair.before.revision)
    if (typeof original === 'string') return unknown(original)
    const result = receipt.result
    row.file = result.file
    row.revision = receipt.revision
    if (op === 'film') row.previousCacheHits = result.reused ?? null
    const desired = {...original}
    for (const k of keys) desired[k] = k in patch ? patch[k] : pair.requested[k] ?? original[k]
    const next = settings(op,desired)
    if (next.seconds > after.duration || next.points < after.objects.length ||
        (op === 'film' && after.size.some(n=>n%2))) return unknown('target-out-of-range')
    if (file && file.file !== result.file) return unknown('file-mismatch')
    if (op === 'film') {
      const key = next.temporal + ':' + next.shutter
      if (!checkedFilms.has(key)) {
        try { checkCameraSamples(after,next) } catch { return unknown('invalid-camera') }
        checkedFilms.add(key)
      }
    }
    if (keys.some(k => k==='grade' ? differentGrade(original.grade,next.grade) : original[k]!==next[k]))
      return regenerate('export-settings-changed')
    if (patch.backend === 'auto') return unknown('backend-unknown')
    if (patch.backend && result.backend !== patch.backend) return regenerate('backend-changed')
    try {
      if (changed(op,next)) return regenerate('scene-impact')
    } catch (error) {
      if (error instanceof RangeError) return unknown('sampling-unavailable')
      throw error
    }
    if (!file || file.status === 'unknown') return unknown('media-unverified')
    if (file.status !== 'verified') return regenerate('media-'+file.status)
    if (file.bytes === undefined) return unknown('media-unverified')
    if (file.bytes !== result.bytes) return regenerate('byte-count-mismatch')
    if (sameEnvironment !== true) return unknown('environment-unconfirmed')
    return decide('reuse','verified-match')
  })
  return {name,entries,counts}
}
