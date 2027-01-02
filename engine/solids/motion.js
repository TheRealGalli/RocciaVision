// Absolute keyframes in seconds. Only the closed set below can be addressed.
// No generic traversal, property assignment via a user-supplied path, or scripts.
import {checkCamera, checkObject, list, number, value} from './schema-values.js'

const fields = {
  camera:['eye','target','fov','focus','aperture'],
  objects:['center','rotation','size'],
  materials:['color','roughness','metalness','emission'],
  lights:['position','power','color','radius']
}

function destination(path, base, indices, where) {
  if (path === 'ambient' || path === 'exposure') return {group:'scene', field:path}
  if (typeof path === 'string' && path.length <= 96) {
    const parts = path.split('.')
    const group = parts[0], field = parts.at(-1), id = parts[1]
    if (Object.hasOwn(fields,group) && fields[group].includes(field)) {
      if (group === 'camera' && parts.length === 2) return {group,field}
      if (parts.length === 3 && group !== 'camera') {
        value('id',id,where)
        if (group === 'lights' && /^(0|[1-9]\d?)$/.test(id) && Number(id) < base.lights.length)
          return {group,field,key:Number(id)}
        if (group === 'objects' && indices.has(id)) return {group,field,key:indices.get(id)}
        if (group === 'materials' && Object.hasOwn(base.materials,id)) return {group,field,key:id}
      }
    }
  }
  throw new TypeError(where + ': unsupported path or missing target')
}

function trackRecord(v, where) {
  if (!v || typeof v !== 'object' || ![null,Object.prototype].includes(Object.getPrototypeOf(v)) ||
      !Object.hasOwn(v,'path') || !Object.hasOwn(v,'keys')) throw new TypeError(where + ': expected path and keys')
  for (const k of Reflect.ownKeys(v)) {
    const d = Object.getOwnPropertyDescriptor(v,k)
    if (!['path','keys','ease'].includes(k) || !d.enumerable || !Object.hasOwn(d,'value'))
      throw new TypeError(where + ': expected JSON fields path, keys, ease')
  }
}

// Interpolate decoded light, then round just once to the scene's sRGB8 format.
const linear = Array.from({length:256}, (_,i) => {
  const s = i/255
  return s <= .04045 ? s/12.92 : ((s+.055)/1.055)**2.4
})
function mixColor(a,b,t) {
  let color = '#'
  for (let i=1; i<7; i+=2) {
    const x = linear[parseInt(a.slice(i,i+2),16)], y = linear[parseInt(b.slice(i,i+2),16)]
    const v = mix(x,y,t)
    const s = v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4)-.055
    color += Math.round(255*s).toString(16).padStart(2,'0')
  }
  return color
}

const mix = (a,b,t) => a + (b-a)*t
function sample({keys,ease}, seconds) {
  let lo=0, hi=keys.length-1
  if (seconds <= keys[lo][0]) return keys[lo][1]
  if (seconds >= keys[hi][0]) return keys[hi][1]
  while (hi-lo>1) {
    const mid = (lo+hi)>>1
    if (keys[mid][0] <= seconds) lo=mid
    else hi=mid
  }
  const [start,left] = keys[lo], [end,right] = keys[hi]
  if (ease === 'hold' || seconds === start || left === right) return left
  // Both easings are symmetric. Measuring from the nearer endpoint avoids
  // precision loss in 1-u at the end of a long segment.
  const forward = seconds-start <= end-seconds
  const a = forward ? left : right, b = forward ? right : left
  const u = (forward ? seconds-start : end-seconds)/(end-start)
  const t = ease === 'smooth' ? u*u*(3-2*u) : u
  if (Array.isArray(a)) return Object.freeze(a.map((x,i) => mix(x,b[i],t)))
  return typeof a === 'string' ? mixColor(a,b,t) : mix(a,b,t)
}

// The normalized scene is frozen by schema.js. Keep compiled indices outside
// the serializable scene, and never cache a plan for a mutable input.
const programs = new WeakMap()
function prepare(tracks,base) {
  list(tracks,0,4096,'tracks')
  const ids = new Map(base.objects.map((obj,i) => [obj.id,i]))
  const seen = new Set(), ops = [], poses = [], times = new Set()
  let budget = 65536
  const normalized = tracks.map((track,i) => {
    const where = 'tracks[' + i + ']'
    trackRecord(track,where)
    const {path} = track
    const ease = Object.hasOwn(track,'ease') ? track.ease : 'linear'
    if (!['linear','smooth','hold'].includes(ease)) throw new TypeError(where + '.ease: expected linear, smooth or hold')
    const target = destination(path,base,ids,where + '.path')
    if (seen.has(path)) throw new TypeError(where + '.path: duplicate ' + path)
    seen.add(path)
    const pose = path === 'camera.eye' || path === 'camera.target'
    let previous = -1
    const keys = list(track.keys,1,Math.min(budget,18001),where + '.keys').map((pair,j) => {
      const label = where + '.keys[' + j + ']'
      const [at,raw] = list(pair,2,2,label)
      number(at,0,base.duration,label + '[0]')
      if (at <= previous) throw new RangeError(label + ': times must increase strictly')
      previous = at
      const v = value(target.field,raw,label + '[1]')
      if (target.field === 'size') checkObject({...base.objects[target.key], size:v},label)
      if (pose) times.add(at)
      return [at,Array.isArray(v)?Object.freeze(v):v]
    })
    budget -= keys.length
    const entry = {path,keys,ease}
    ops.push({...target,entry})
    if (pose) poses.push({field:target.field,entry})
    return entry
  })
  // Both camera tracks can move together. Validate the composed pose, including
  // times present in only one of the two channels.
  for (const at of times) {
    const camera = {...base.camera}
    for (const {field,entry} of poses) camera[field] = sample(entry,at)
    checkCamera(camera,'camera @ '+at+'s')
  }
  return {normalized, ops}
}

export function validateTracks(tracks,base) {
  const {normalized,ops} = prepare(tracks,base)
  programs.set(base,{normalized,ops})
  return normalized
}

/** Sample a normalized scene without mutating it or advancing a clock. */
export function sceneAt(scene,seconds) {
  return poseAt(scene,seconds,false)
}

// A point cloud has no lens or viewpoint. A transient crossing between eye
// and target must not prevent sampling object geometry for that cloud.
export function modelAt(scene,seconds) {
  return poseAt(scene,seconds,true)
}

function poseAt(scene,seconds,skipCamera) {
  if (!Number.isFinite(seconds)) throw new TypeError('seconds: expected a finite number')
  if (Array.isArray(scene.tracks) && !scene.tracks.length) return scene
  const time = Math.max(0,Math.min(scene.duration,seconds))
  const frozen = Object.isFrozen(scene) && Object.isFrozen(scene.tracks)
  let program = frozen && programs.get(scene)
  if (!program || program.normalized !== scene.tracks) {
    program = prepare(scene.tracks,scene)
    if (frozen) programs.set(scene,{normalized:scene.tracks,ops:program.ops})
  }
  // Copy on write. Preserve identity for all untouched objects and groups.
  const frame = {...scene}, changed = [], groups = []
  for (const {group,key,field,entry} of program.ops) {
    if (skipCamera && group === 'camera') continue
    const v = sample(entry,time)
    if (group === 'scene') { frame[field] = v; continue }
    if (frame[group] === scene[group]) {
      frame[group] = Array.isArray(scene[group]) ? scene[group].slice() : {...scene[group]}
      groups.push(frame[group])
    }
    if (group === 'camera') { frame.camera[field] = v; continue }
    const items = frame[group]
    if (items[key] === scene[group][key]) {
      items[key] = {...items[key]}
      changed.push(items[key])
    }
    items[key][field] = v
    if (field === 'size') checkObject(items[key],entry.path+' @ '+time+'s')
  }
  if (frame.camera !== scene.camera) checkCamera(frame.camera,'camera @ '+time+'s')
  for (const item of changed) Object.freeze(item)
  for (const group of groups) Object.freeze(group)
  return Object.freeze(frame)
}

export {sample as sampleTrack}
