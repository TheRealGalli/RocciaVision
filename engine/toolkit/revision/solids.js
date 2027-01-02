// Only the native, data-only parser and sampler. Never load the renderer or store.
import { archivePlan } from './archive.js'
import { exposureTime } from '../../solids/camera-check.js'
import { filmFrames as frameCount } from '../../solids/frame-count.js'
import { normalizeScene } from '../../solids/schema.js'
import { sceneAt, modelAt } from '../../solids/motion.js'
import { plan, different, changedFields, merge, complement } from './plan.js'

const sorted = rows => new Map(rows.sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  .map(row => [row.id,row]))
const direct = (a,b) => plan(a,b,b.keys(),() => []).result
const order = s => s.objects.map(o => o.id)

function index(input, label) {
  let scene
  try { scene = normalizeScene(input.scene) }
  catch (error) { throw new TypeError('revision ' + label + ' ' + error.message) }
  const tracks = sorted(scene.tracks.map(({path,keys,ease}) => ({id:path,keys,ease})))
  const objects = sorted(scene.objects.map(o => ({...o,tracks:[]})))
  const materials = sorted(Object.entries(scene.materials).map(([id,m]) => ({id,...m,tracks:[]})))
  for (const track of tracks.values()) {
    const [group,id] = track.id.split('.')
    if (group === 'objects') objects.get(id).tracks.push(track)
    if (group === 'materials') materials.get(id).tracks.push(track)
  }
  const implicit = scene.objects.filter((_,i) => !Object.hasOwn(input.scene.objects[i],'id')).map(o => o.id)
  return {scene,tracks,objects,materials,implicit}
}

// Absolute tracks override base values over the whole scene. Between two
// consecutive knots compare interpolation rules, including clamped endpoints.
// Changed slopes conservatively invalidate the segment even at a shared knot.
function channel(track, base) {
  if (!track) return () => base
  const {keys,ease} = track
  let i = 0
  return t => {
    while (i+1 < keys.length && keys[i+1][0] <= t) i++
    const left = keys[i], right = keys[i+1]
    if (t < left[0] || !right || ease === 'hold' || !different(left[1],right[1])) return left[1]
    return {ease,left,right}
  }
}

function influence(a,b,globals) {
  const end = b.scene.duration
  const ranges = []
  const all = [[0,end]]
  if (globals.some(k => ['size','fps','samples','seed','background','objectOrder'].includes(k)) ||
      a.scene.lights.length !== b.scene.lights.length) return all
  function compare(path, x, y) {
    const left = a.tracks.get(path), right = b.tracks.get(path)
    if (!left && !right) {
      if (different(x,y)) ranges.push([0,end])
      return
    }
    if (!different(left,right)) return
    const times = new Set([0,end])
    for (const t of [left,right]) if (t) for (const [at] of t.keys) if (at < end) times.add(at)
    const knots = [...times].sort((x,y) => x-y)
    const before = channel(left,x), after = channel(right,y)
    for (let i=0; i+1<knots.length; i++) {
      const t = knots[i]
      if (different(before(t),after(t))) ranges.push([t,knots[i+1]])
    }
  }
  function fields(prefix, x, y) {
    // Optical fields may first appear when an opaque material becomes glass.
    for (const key of new Set([...Object.keys(x),...Object.keys(y)])) compare(prefix + key, x[key], y[key])
  }
  for (const k of ['ambient','exposure']) compare(k,a.scene[k],b.scene[k])
  fields('camera.',a.scene.camera,b.scene.camera)
  a.scene.lights.forEach((light,i) => fields('lights.'+i+'.', light,b.scene.lights[i]))
  const used = new Set()
  for (let i=0; i<a.scene.objects.length; i++) {
    const x = a.scene.objects[i], y = b.scene.objects[i]
    if (x.material !== y.material) return all
    fields('objects.' + x.id + '.', x, y)
    used.add(x.material)
  }
  for (const id of used) fields('materials.' + id + '.',a.scene.materials[id],b.scene.materials[id])
  if (a.scene.duration < end) ranges.push([a.scene.duration,end])
  return merge(ranges,end)
}

function times(scene, seconds, {temporal,shutter}) {
  const samples = shutter ? temporal : 1
  return Array.from({length:samples}, (_,k) =>
    exposureTime(seconds,k,samples,shutter,scene.fps,scene.duration))
}

// Compare resolved values for the requested instant. The native RVP contains
// position, normal, part index, color and metalness, independent of lighting.
function snapshot(scene,t,model) {
  const s = model ? modelAt(scene,t) : sceneAt(scene,t)
  const objects = s.objects.map(({material,...obj}) => {
    const m = s.materials[material]
    return {...obj,material:model ? [m.color,m.metalness] : m}
  })
  if (model) return {objects,seed:s.seed}
  const {size,samples,seed,background,ambient,exposure,camera,lights} = s
  return {objects,size,samples,seed,background,ambient,exposure,camera,lights}
}

function exposureChanged(a,b,seconds,settings) {
  const oldTimes = times(a,seconds,settings)
  return times(b,seconds,settings).some((t,i) => different(snapshot(a,oldTimes[i],false),snapshot(b,t,false)))
}

// Test the actual shutter samples, not a whole frame-width approximation.
// A monotone cursor per shutter sample bounds work even with 65,536 keys.
function film(a,b,ranges,settings) {
  const count = frameCount(b), previous = frameCount(a)
  const regenerate = [], cursors = new Uint32Array(settings.temporal)
  let start = null
  for (let i=0; i<count; i++) {
    const dirty = i >= previous || a.fps !== b.fps || times(b,i/b.fps,settings).some((t,k) => {
      // A sub-frame film always has one frame. A clamped sample at its
      // endpoint may coincide with a final hold key of zero interval length.
      if (t === b.duration || t >= a.duration) return exposureChanged(a,b,i/b.fps,settings)
      while (cursors[k] < ranges.length && ranges[cursors[k]][1] <= t) cursors[k]++
      const range = ranges[cursors[k]]
      return range && t >= range[0]
    })
    if (dirty && start === null) start = i
    if (!dirty && start !== null) { regenerate.push([start,i]); start = null }
  }
  if (start !== null) regenerate.push([start,count])
  return {count, regenerate, reuse:complement(regenerate,count), removed:previous>count ? [[count,previous]] : []}
}

export function compareSolids(pair) {
  const a = index(pair.before,'before'), b = index(pair.after,'after')
  const x = a.scene, y = b.scene
  const {seconds,temporal,shutter} = pair
  if (seconds > Math.min(x.duration,y.duration)) throw new RangeError('seconds exceeds the shorter scene')
  const globals = changedFields(x,y,['camera','lights','size','fps','duration','samples','seed','ambient','exposure','background'])
  if (different(order(x),order(y))) globals.push('objectOrder')
  const materials = direct(a.materials,b.materials)
  const dirty = new Set(materials.regenerate)
  const objects = plan(a.objects,b.objects,b.objects.keys(),
    o => dirty.has(o.material) ? ['material:'+o.material] : []).result
  const geometry = {regenerate:[],reuse:[]}
  for (const [id,next] of b.objects) {
    const prev = a.objects.get(id), path = 'objects.'+id+'.size'
    const rebuild = !prev || changedFields(prev,next,['shape','size','round']).length ||
      different(a.tracks.get(path),b.tracks.get(path))
    geometry[rebuild ? 'regenerate' : 'reuse'].push(id)
  }
  const ranges = influence(a,b,globals)
  const frames = film(x,y,ranges,pair)
  const {duration,fps} = y
  const timeline = {duration,fps,edits:[],regenerate:ranges,reuse:complement(ranges,duration),
    removed:x.duration>duration ? [[duration,x.duration]] : [],frames}
  const action = frames.regenerate.length ? 'regenerate' : frames.removed.length ? 'trim' : 'reuse'
  const modelChanged = different(snapshot(x,seconds,true),snapshot(y,seconds,true))
  const photoChanged = exposureChanged(x,y,seconds,pair)
  const report = {source:y.schema,id:null,before:pair.before.revision,after:pair.after.revision,globals,
    output:{kind:'video',action}, dependencies:materials, objects, geometry,
    shots:direct(new Map(),new Map()), tracks:direct(a.tracks,b.tracks), timeline,
    solids:{seconds,temporal,shutter,model:modelChanged?'regenerate':'reuse',photo:photoChanged?'regenerate':'reuse',
      partIds:order(y),implicitIds:{before:a.implicit,after:b.implicit},evenForFilm:y.size.every(d => d%2===0)}}
  if (pair.archive !== undefined) {
    // Re-evaluate the exact pose/shutter of each export. Never apply the
    // summary at seconds=0 to a photograph taken elsewhere in the scene.
    const filmPlans = new Map([[temporal + ':' + shutter, frames]])
    report.archive = archivePlan(pair, x, y, (op, settings) => {
      if (op === 'model') return different(snapshot(x,settings.seconds,true),snapshot(y,settings.seconds,true))
      if (op === 'photo') return exposureChanged(x,y,settings.seconds,settings)
      const key = settings.temporal + ':' + settings.shutter
      if (!filmPlans.has(key)) filmPlans.set(key, film(x,y,ranges,settings))
      const plan = filmPlans.get(key)
      return plan.regenerate.length > 0 || plan.removed.length > 0
    })
  }
  return report
}
