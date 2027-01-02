import { parse } from './revision/input.js'
import { changedFields, plan, merge, complement } from './revision/plan.js'
import { compareSolids } from './revision/solids.js'

export const info = {
  description: 'Compare two in-memory Vision project manifests or two roccia.solids/1 scenes by stable IDs and plan selective reuse of dependencies, objects, shots and time ranges. Optional in-memory solids archive receipt checks.',
  example: {
    before: {dependencies:[{id:'arc',version:1}], objects:[{id:'gate',dependsOn:['arc']}],
      shots:[{id:'opening',start:0,end:2,objects:['gate']}]},
    after: {dependencies:[{id:'arc',version:2}], objects:[{id:'gate',dependsOn:['arc']}],
      shots:[{id:'opening',start:0,end:2,objects:['gate']}]}
  }
}

// Half-open time and frame ranges. A boundary near an integer frame is
// rounded only for floating point multiplication noise (e.g. 0.28 * 25).
function frameAt(t, fps, round) {
  const x = t * fps, i = Math.round(x)
  return t === i / fps ? i : round(x)
}

function timeline(before, after, shots, objects, globals) {
  const {fps, duration} = after
  const ranges = []
  const implicit = after.shots.size === 0
  const sceneChanged = implicit && (objects.regenerate.length > 0 || objects.removed.length > 0 ||
    globals.includes('camera') || globals.includes('lights'))
  const edits = []
  for (const id of [...shots.removed, ...shots.regenerate]) {
    const prev = before.shots.get(id), next = after.shots.get(id)
    if (prev?.start !== next?.start || prev?.end !== next?.end) {
      edits.push({id, before:prev ? [prev.start,prev.end] : null, after:next ? [next.start,next.end] : null})
    }
  }
  if (globals.includes('fps') || globals.includes('size') || implicit !== (before.shots.size === 0) || sceneChanged) {
    ranges.push([0,duration])
  } else {
    // Removed or moved intervals may expose an unchanged underlying layer.
    for (const id of [...shots.removed, ...shots.regenerate]) {
      for (const s of [before.shots.get(id), after.shots.get(id)]) if (s) ranges.push([s.start,s.end])
    }
    if (duration > before.duration) ranges.push([before.duration,duration])
  }
  const regenerate = merge(ranges, duration)
  const frameCount = frameAt(duration, fps, Math.ceil)
  const dirtyFrames = merge(regenerate.map(([a,b]) =>
    [frameAt(a,fps,Math.floor),frameAt(b,fps,Math.ceil)]), frameCount)
  return {duration, fps, edits, regenerate, reuse: complement(regenerate,duration),
    removed: before.duration > duration ? [[duration,before.duration]] : [],
    frames: {count:frameCount, regenerate:dirtyFrames, reuse:complement(dirtyFrames,frameCount)}}
}

const affected = (refs, set, kind) => refs.filter(key => set.has(key)).map(id => kind + ':' + id)

export function run(input) {
  const pair = parse(input)
  if (pair.solids) return compareSolids(pair)
  const {before,after} = pair
  const globals = changedFields(before,after,['camera','lights','size','fps','duration'])
  const dependencies = plan(before.dependencies, after.dependencies, after.dependencyOrder,
    (r,dirty) => affected(r.dependsOn, dirty, 'dependency'))
  const objects = plan(before.objects, after.objects, after.objects.keys(),
    r => affected(r.dependsOn, dependencies.dirty, 'dependency'))
  const shared = globals.filter(k => ['fps','size','lights'].includes(k))
  const shots = plan(before.shots, after.shots, after.shots.keys(),
    r => [...shared, ...affected(r.dependsOn, dependencies.dirty, 'dependency'),
      ...affected(r.objects, objects.dirty, 'object')])
  const geometry = {regenerate:[], reuse:[]}
  for (const [id,next] of after.objects) {
    const prev = before.objects.get(id)
    const rebuild = !prev || changedFields(prev,next,['shape','size','dependsOn']).length ||
      next.dependsOn.some(key => dependencies.dirty.has(key))
    geometry[rebuild ? 'regenerate' : 'reuse'].push(id)
  }
  const time = timeline(before,after,shots.result,objects.result,globals)
  // A still has no time interval but can still need a new image. A shortened
  // film with no dirty frames can be trimmed without rendering its prefix.
  const still = time.duration === 0
  const redraw = still
    ? before.duration !== 0 || objects.dirty.size > 0 || objects.result.removed.length > 0 ||
      globals.some(k => ['camera','lights','size'].includes(k))
    : time.regenerate.length > 0
  const output = {kind: still ? 'image' : 'video',
    action: redraw ? 'regenerate' : time.removed.length ? 'trim' : 'reuse'}
  return {id:after.project, before:before.revision, after:after.revision, globals, output,
    dependencies:dependencies.result, objects:objects.result, geometry, shots:shots.result, timeline:time}
}
