import test from 'node:test'
import assert from 'node:assert/strict'
import {info,run} from '../../engine/toolkit/revision.js'

const box = id => ({id,shape:'box',size:[1,1,1]})
const dep = (id,...dependsOn) => ({id,version:1,dependsOn})
const shot = (id,start,end,...objects) => ({id,start,end,objects})
function edit(before, patch) {
  const after = structuredClone(before)
  patch(after)
  return run({before,after})
}

test('example is runnable and exposes direct and propagated changes', () => {
  const r = run(info.example)
  assert.deepEqual(r.dependencies.changed,['arc'])
  assert.deepEqual(r.objects.changed,[])
  assert.deepEqual(r.objects.regenerate,['gate'])
  assert.deepEqual(r.shots.reasons[0].causes,['object:gate'])
  assert.deepEqual(r.timeline.regenerate,[[0,2]])
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r)
})

test('reordering is inert and labels never become identities', () => {
  const before = {objects:['A','B','C'].map(box)}
  const unchanged = edit(before, a => a.objects.reverse())
  assert.deepEqual(unchanged.objects.reuse,['A','B','C'])
  const r = edit(before, a => { a.objects[0].label = 'sinistra'; a.objects[1].id = 'D' })
  assert.deepEqual(r.objects.relabeled,['A'])
  assert.deepEqual(r.objects.reuse,['A','C'])
  assert.deepEqual(r.objects.removed,['B'])
  assert.deepEqual(r.objects.added,['D'])
})

test('diamond propagates once, unrelated branch stays reusable', () => {
  const p = {dependencies:[dep('D','C','B'),dep('A'),dep('B','A'),dep('C','A'),dep('E')]}
  const r = edit(p,a => a.dependencies[1].version++)
  assert.deepEqual(r.dependencies.regenerate,['A','B','C','D'])
  assert.deepEqual(r.dependencies.reuse,['E'])
})

test('a change of reference propagates even at identical versions', () => {
  const p = {dependencies:[dep('A','B'),dep('B'),dep('C'),dep('D','A')],
    objects:[{id:'X',dependsOn:['D']},{id:'Y',dependsOn:['B']}]}
  const r = edit(p,a => { a.dependencies[0].dependsOn = ['C'] })
  assert.deepEqual(r.dependencies.regenerate,['A','D'])
  assert.deepEqual(r.objects.regenerate,['X'])
  assert.deepEqual(r.objects.reuse,['Y'])
})

test('one shot rotates its instance, preserving shared RVP and other frames', () => {
  const p = {dependencies:[{id:'arc.rvp',digest:'abc'}],objects:[{id:'arch',dependsOn:['arc.rvp']}],
    shots:[shot('A',0,2,'arch'),shot('B',2,5,'arch')]}
  const r = edit(p,a => { a.shots[1].poses = [{id:'arch',rotation:[0,15,0]}] })
  assert.deepEqual(r.geometry.reuse,['arch'])
  assert.deepEqual(r.shots.reuse,['A'])
  assert.deepEqual(r.timeline.frames.regenerate,[[60,150]])
})

test('invalid input, cycles and incomplete links fail before generating a plan', () => {
  const p = {objects:[box('a')]}
  for (const after of [null, {}, {objects:null}, {objects:[box('a'),box('a')]},
    {shots:[shot('a',1,0)]}, {shots:[shot('s',0,1,'missing')]}, {objects:[{...box('a'),size:[1,0,1]}]},
    {dependencies:[dep('a','missing')]}, {objects:[box('a')], fps:Infinity}]) {
    assert.throws(() => run({before:p,after}), TypeError)
  }
  const cycle = {dependencies:[dep('a'),dep('b','a','c'),dep('c','d'),dep('d','b')]}
  assert.throws(() => run({before:cycle,after:p}), /b -> c -> d -> b/)
})

test('moving an internal cut invalidates both shots, with stable IDs and exact edits', () => {
  const p = {duration:12, shots:[{id:'C',from:10},{id:'A',from:0},{id:'B',from:4}]}
  const r = edit(p,a => { a.shots[2].from = 6 })
  assert.deepEqual(r.shots.changed,['A','B'])
  assert.deepEqual(r.shots.added,[])
  assert.deepEqual(r.shots.removed,[])
  assert.deepEqual(r.timeline.edits,[
    {id:'A',before:[0,4],after:[0,6]}, {id:'B',before:[4,10],after:[6,10]}
  ])
  assert.deepEqual(r.timeline.regenerate,[[0,10]])
  assert.deepEqual(r.timeline.reuse,[[10,12]])
  const same = {shots:[shot('B',4,10),shot('A',0,4),shot('C',10,12)]}
  assert.deepEqual(run({before:p,after:same}).timeline.regenerate,[])
  for (const from of [0,10,12]) assert.throws(() => edit(p,a => {a.shots[2].from = from}))
  assert.throws(() => edit(p,a => {a.shots[2] = shot('B',4,10)}))
})

test('overlapping shots retain reusable layers when the composite changes', () => {
  const p = {objects:[box('rock'),box('moon')], shots:[shot('A',0,10,'rock'),shot('B',6,14,'moon')]}
  const r = edit(p,a => { a.objects[0].material = 'stone' })
  assert.deepEqual(r.shots.reuse,['B'])
  assert.deepEqual(r.geometry.reuse,['moon','rock'])
  assert.deepEqual(r.timeline.regenerate,[[0,10]])
  assert.deepEqual(r.timeline.reuse,[[10,14]])
  const moved = edit(p,a => { a.shots[0].start = 11; a.shots[0].end = 12 })
  assert.deepEqual(moved.timeline.regenerate,[[0,10],[11,12]])
})

test('trimming removes old content, exposes gaps, and extension adds a tail', () => {
  const p = {duration:10, shots:[shot('A',0,6),shot('B',6,10)]}
  const r = edit(p,a => { a.duration = 8; a.shots.pop() })
  assert.deepEqual(r.timeline.removed,[[8,10]])
  assert.deepEqual(r.timeline.regenerate,[[6,8]])
  assert.deepEqual(r.timeline.reuse,[[0,6]])
  assert.deepEqual(r.timeline.edits,[{id:'B',before:[6,10],after:null}])
  assert.deepEqual(edit(p,a => { a.duration = 12 }).timeline.regenerate,[[10,12]])
})

test('fps and resolution invalidate output, not geometry', () => {
  const p = {fps:24, size:[1920,1080], objects:[box('x')], shots:[shot('A',0,2,'x'),shot('B',2,4,'x')]}
  const r = edit(p,a => { a.fps = 30 })
  assert.deepEqual(r.timeline.frames,{count:120,regenerate:[[0,120]],reuse:[]})
  assert.deepEqual(r.objects.reuse,['x'])
  assert.deepEqual(r.shots.regenerate,['A','B'])
  assert.deepEqual(edit(p,a => {a.size = [1280,720]}).geometry.reuse,['x'])
})

test('only inherited camera and actual illumination changes invalidate shots', () => {
  const camera = {eye:[0,1,5], target:[0,0,0], up:[0,1,0], fov:45}
  const p = {camera,lights:[{position:[0,3,4],power:1,radius:0,color:'#ffeecc'}],
    shots:[shot('A',0,1),{...shot('B',1,2),camera:structuredClone(camera)}]}
  const r = edit(p,a => {a.camera.fov = 60})
  assert.deepEqual(r.shots.regenerate,['A'])
  assert.deepEqual(r.shots.reuse,['B'])
  assert.deepEqual(edit(p,a => {a.lights[0].power++}).shots.regenerate,['A','B'])
  assert.deepEqual(edit(p,a => {a.lights[0].color = '#FFEECC'}).shots.regenerate,[])
  assert.throws(() => edit(p,a => {a.camera.eye = [0,5,0]}), /camera/)
  assert.throws(() => edit(p,a => {a.lights[0].radius = -1}), /radius/)
})

test('conservative subframe ranges, integer boundaries and gaps', () => {
  const p = {fps:25,duration:1,shots:[shot('a',0.039,0.041),shot('b',0.120,0.121),shot('c',0.28,0.32)]}
  const r = edit(p,a => {a.shots = [shot('other',0.04,0.041)]})
  assert.deepEqual(r.timeline.frames.regenerate,[[0,2],[3,4],[7,8]])
  assert.deepEqual(r.timeline.frames.reuse,[[2,3],[4,7],[8,25]])
})

test('strict JSON, no getters executed, no reference or identity ambiguity', () => {
  let reads = 0
  const before = {objects:[]}
  const accessor = { get objects() { reads++; return [] } }
  const sparse = Array(1)
  const trap = [0,0,0]
  Object.defineProperty(trap,0,{get(){reads++;return 1}})
  for (const after of [accessor, {objects:sparse}, {objects:[{...box('a'),center:trap}]},
    {objects:[{...box('a'),rotation:[0,NaN,0]}]}, {objects:[{...box('a'),shape:'unknown'}]},
    {dependencies:[dep('a'),dep('b','a','a')]}, {objects:[box('a')],shots:[shot('s',0,1,'a','a')]},
    {objects:[box('a')],shots:[{...shot('s',0,1),poses:[{id:'a',center:[1,2,3]}]}]},
    {objects:[],id:'another'}, {objects:[],extra:1}, {objects:[],revision:undefined}]) {
    assert.throws(() => run({before,after}), TypeError)
  }
  assert.equal(reads,0)
})

test('frozen shared records are not mutated and results do not leak across calls', () => {
  const objects = Object.freeze([Object.freeze({id:'a',shape:'box'})])
  const p = Object.freeze({objects})
  const input = Object.freeze({before:p,after:Object.freeze({...p})})
  const snapshot = structuredClone(input)
  const r = run(input)
  assert.deepEqual(r,run(snapshot))
  r.objects.reuse.pop()
  assert.deepEqual(run(input).objects.reuse,['a'])
  assert.deepEqual(input,snapshot)
  assert.equal(input.before.objects,input.after.objects)
})

test('241 dependencies, eight chains, one shared output, deterministic in reverse order', () => {
  const dependencies = []
  for (let i=0; i<8; i++) for (let j=1; j<=30; j++) {
    dependencies.push(dep('n'+i+'-'+j, ...(j===1 ? [] : ['n'+i+'-'+(j-1)])))
  }
  dependencies.push(dep('join','n0-30','n1-30'))
  const before = {dependencies}
  const after = structuredClone(before)
  after.dependencies[14].version++
  const r = run({before,after})
  assert.equal(r.dependencies.regenerate.length,17)
  assert.equal(r.dependencies.reuse.length,224)
  assert.ok(r.dependencies.regenerate.includes('join'))
  for (const p of [before,after]) for (const row of p.dependencies.reverse()) row.dependsOn.reverse()
  assert.deepEqual(run({before,after}),r)
})

test('still image, unchanged revision bump and trim-only decisions', () => {
  const p = {id:'courtyard',revision:4,objects:[box('column')]}
  const r = edit(p,a => { a.objects[0].center = [0,1.2,0] })
  assert.deepEqual(r.output,{kind:'image',action:'regenerate'})
  assert.deepEqual(r.geometry.reuse,['column'])
  assert.deepEqual(edit(p,a => { a.revision++ }).output,{kind:'image',action:'reuse'})
  assert.deepEqual(edit({...p,duration:20},a => {a.duration = 17}).output,{kind:'video',action:'trim'})
  assert.deepEqual(edit(p,a => {a.objects[0].size[2] *= 2}).geometry.regenerate,['column'])
})

test('asset content revision, soundtrack timing revision and an unreferenced dependency', () => {
  const p = {id:'courtyard',revision:'r3',fps:25,duration:8,
    dependencies:[{id:'arc.rvp',digest:'asset-01'},dep('song-v2'),dep('timing','song-v2'),dep('unused')],
    objects:[{id:'arch',dependsOn:['arc.rvp']},box('base')],
    shots:[shot('wide',0,2,'arch','base'),{...shot('cut',2,5,'base'),dependsOn:['timing']},shot('end',5,8,'base')]}
  const r = edit(p,a => {
    a.revision = 'r4'
    a.dependencies[0].digest = 'asset-02'
    a.dependencies[1].version++
  })
  assert.deepEqual(r.geometry.regenerate,['arch'])
  assert.deepEqual(r.shots.regenerate,['cut','wide'])
  assert.deepEqual(r.shots.reuse,['end'])
  assert.deepEqual(r.timeline.frames.regenerate,[[0,125]])
  assert.deepEqual(r.timeline.frames.reuse,[[125,200]])
  const unused = edit(p,a => a.dependencies[3].version++)
  assert.equal(unused.output.action,'reuse')
  assert.deepEqual(unused.dependencies.regenerate,['unused'])
})

test('bounds on fields, collections and total references enforced before expensive comparisons', () => {
  const p = {objects:[]}
  for (const bad of [{dependencies:Array(257).fill(dep('a'))}, {objects:Array(513).fill(box('a'))},
    {shots:Array(257).fill(shot('a',0,1))}, {objects:[box('x'.repeat(65))]},
    {dependencies:[{id:'x',version:'a'.repeat(161)}]}, {objects:[],duration:86401},
    {objects:[],size:[1920,0]}, {objects:[],lights:Array(33).fill(null)}]) {
    assert.throws(() => run({before:p,after:bad}), TypeError)
  }
  const projects = {objects:Array.from({length:256},(_,i) => box('x'+i)),
    shots:Array.from({length:129},(_,i) => ({id:'s'+i,start:i,end:i+1}))}
  assert.throws(() => run({before:p,after:projects}), /32768/)
})

test('generated intervals agree frame by frame with an independent intersection check', () => {
  let seed = 1559
  const int = n => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % n }
  for (let trial = 0; trial < 24; trial++) {
    const fps = [24,25,30,60][trial % 4]
    const intervals = Array.from({length:12}, () => {
      const start = int(11700)
      return [start, start + int(299) + 1]
    })
    const before = {fps,duration:12,objects:[box('x')],shots:intervals.map(([a,b],i) =>
      shot('s'+i,a/1000,b/1000,'x'))}
    const {timeline} = edit(before,a => {a.objects[0].material = 'stone'})
    const mask = new Uint8Array(12*fps)
    for (const [a,b] of timeline.frames.regenerate) for (let i=a;i<b;i++) mask[i]++
    for (const [a,b] of timeline.frames.reuse) for (let i=a;i<b;i++) mask[i]+=2
    for (let i=0;i<mask.length;i++) {
      const hit = intervals.some(([a,b]) => a*fps < (i+1)*1000 && b*fps > i*1000)
      assert.equal(mask[i],hit ? 1 : 2)
    }
  }
})

test('maximum-depth chain builds in dependency order and rejects a closing back edge', () => {
  const ids = Array.from({length:256},(_,i) => 'res'+String(i).padStart(3,'0'))
  const dependencies = ids.map((key,i) => dep(key,...ids.slice(i+1,i+2)))
  const p = {dependencies}
  const r = edit(p,a => {a.dependencies.at(-1).version++})
  assert.deepEqual(r.dependencies.regenerate,[...ids].reverse())
  assert.throws(() => edit(p,a => {a.dependencies.at(-1).dependsOn.push(ids[0])}),/cycle/)
})

test('generated graphs agree with a separate fixed-point reachability oracle', () => {
  let seed = 41
  function next() {
    seed = Math.imul(1664525, seed) + 1013904223 >>> 0
    return seed / 2**32
  }
  for (let trial=0; trial<16; trial++) {
    const dependencies = []
    for (let i=0; i<48; i++) {
      const links = dependencies.filter(() => next() < 0.075).map(x => x.id)
      dependencies.push(dep('n' + i,...links))
    }
    const before = {dependencies:dependencies.reverse()}
    const first = Math.floor(next()*48)
    const expected = new Set([before.dependencies[first].id])
    const r = edit(before,a => {a.dependencies[first].version++})
    for (let pass=0; pass<48; pass++) {
      const old = expected.size
      for (const d of before.dependencies) {
        if (d.dependsOn.some(key => expected.has(key))) expected.add(d.id)
      }
      if (expected.size === old) break
    }
    assert.deepEqual([...r.dependencies.regenerate].sort(),[...expected].sort())
    assert.equal(r.dependencies.reuse.length,48-expected.size)
    assert.ok(r.dependencies.reuse.every(id => !expected.has(id)))
  }
})

test('documented courtyard recipe and stable identity in compact cut lists', () => {
  const before = {
    id: 'cortile', revision: 1, fps: 30, duration: 5,
    dependencies: [{ id: 'arco.rvp', version: 3 }],
    objects: [{ id: 'arco', dependsOn: ['arco.rvp'] }],
    shots: [
      { id: 'campo', from: 0, objects: ['arco'] },
      { id: 'dettaglio', from: 2, objects: ['arco'] }
    ]
  }
  const plan = edit(before,a => {
    a.revision = 2
    a.shots[1].poses = [{id:'arco',rotation:[0,15,0]}]
  })
  assert.deepEqual(plan.geometry.reuse,['arco'])
  assert.deepEqual(plan.shots.regenerate,['dettaglio'])
  assert.deepEqual(plan.timeline.frames.reuse,[[0,60]])
  assert.deepEqual(plan.timeline.frames.regenerate,[[60,150]])
  assert.equal(edit(before,a => a.shots.reverse()).output.action,'reuse')
})

// Native scene tests use the same schema and sampler as solid_studio, without
// a store, an encoder, a renderer, or user data.
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'

const solid = (overrides = {}) => ({
  schema:'roccia.solids/1',objects:[{id:'piastra',shape:'box',size:[2,0.3,1],round:0.08}],...overrides
})
const channel = (path,keys,ease='linear') => ({path,keys,ease})
const angle = y => [0,y,0]

test('native read pair: normalized defaults, case, frozen records and positional IDs', () => {
  const raw = solid({objects:[{}, {id:'_fixed',shape:'capsule'}],materials:{default:{color:'#DADADA'}}})
  const scene = normalizeScene(raw)
  const input = {before:{revision:1,scene:raw},after:{revision:2,scene}}
  const original = structuredClone(input)
  const r = run(input)
  assert.deepEqual(input,original)
  assert.deepEqual(r,JSON.parse(JSON.stringify(r)))
  assert.deepEqual([r.source,r.before,r.after],['roccia.solids/1',1,2])
  assert.deepEqual(r.solids.implicitIds,{before:['object-1'],after:[]})
  assert.deepEqual(r.objects.regenerate,[])
  assert.deepEqual(r.timeline.frames.reuse,[[0,60]])
  assert.equal(r.output.action,'reuse')
  assert.equal(r.solids.model,'reuse')
  assert.equal(r.solids.photo,'reuse')
})

test('native stable object order versus RVP part index, bevel versus pose', () => {
  const p = solid()
  p.objects.push({id:'anello',shape:'torus'})
  const swap = edit(p,a => a.objects.reverse())
  assert.deepEqual(swap.objects.reuse,['anello','piastra'])
  assert.deepEqual(swap.geometry.reuse,['anello','piastra'])
  assert.ok(swap.globals.includes('objectOrder'))
  assert.deepEqual(swap.solids.partIds,['anello','piastra'])
  assert.equal(swap.solids.model,'regenerate')
  const bevel = edit(p,a => {a.objects[0].round = 0.1})
  assert.deepEqual(bevel.geometry.regenerate,['piastra'])
  assert.equal(bevel.solids.model,'regenerate')
  const moved = edit(p,a => {a.objects[0].center = [0.01,0,0]})
  assert.deepEqual(moved.objects.regenerate,['piastra'])
  assert.deepEqual(moved.geometry.regenerate,[])
  assert.equal(moved.solids.model,'regenerate')
})

test('shared, unused and reassigned materials propagate to the correct solids', () => {
  const p = solid({materials:{ferro:{},vetro:{},oro:{}},
    objects:[{id:'a',material:'ferro'},{id:'b',material:'ferro'},{id:'c',material:'vetro'}]})
  const r = edit(p,a => {a.materials.ferro.color = '#aabbcc'})
  assert.deepEqual(r.dependencies.changed,['ferro'])
  assert.deepEqual(r.objects.regenerate,['a','b'])
  assert.deepEqual(r.objects.reasons[0].causes,['material:ferro'])
  assert.deepEqual(r.objects.reuse,['c'])
  assert.equal(r.solids.model,'regenerate')
  assert.equal(r.solids.photo,'regenerate')
  const unused = edit(p,a => {a.materials.oro.roughness=0.1})
  assert.deepEqual(unused.dependencies.changed,['oro'])
  assert.deepEqual(unused.objects.regenerate,[])
  assert.equal(unused.output.action,'reuse')
  const rebound = edit(p,a => {a.objects[0].material = 'vetro'})
  assert.deepEqual(rebound.objects.changed,['a'])
  assert.deepEqual(rebound.dependencies.regenerate,[])
  assert.equal(rebound.solids.model,'reuse')
  p.objects[0].material='vetro'
  const rough = edit(p,a => {a.materials.ferro.roughness = 0.2})
  assert.deepEqual(rough.objects.regenerate,['b'])
  assert.equal(rough.solids.model,'reuse')
  assert.equal(rough.solids.photo,'regenerate')
})

test('linear and smooth track editing affects adjacent spans and a selected instant', () => {
  for (const ease of ['linear','smooth']) {
    const before = solid({duration:8,tracks:[channel('objects.piastra.rotation',
      [0,2,4,6,8].map(t=>[t,angle(t)]),ease)]})
    const after = structuredClone(before)
    after.tracks[0].keys[2][1] = angle(7)
    const r = run({before,after})
    assert.deepEqual(r.tracks.changed,['objects.piastra.rotation'])
    assert.deepEqual(r.timeline.regenerate,[[2,6]])
    assert.deepEqual(r.timeline.frames.regenerate,[[60,180]])
    assert.deepEqual(r.geometry.reuse,['piastra'])
    assert.equal(r.solids.model,'reuse')
    assert.equal(r.solids.photo,'reuse')
    const middle = run({before,after,seconds:4})
    assert.equal(middle.solids.model,'regenerate')
    assert.equal(middle.solids.photo,'regenerate')
    assert.equal(sceneAt(normalizeScene(after),3).objects[0].rotation[1],4.5)
  }
})

test('absolute curves override base fields and respect clamp, hold and easing', () => {
  const p = solid({duration:4, camera:{focus:5,aperture:2.8},tracks:[
    channel('camera.focus',[[1,3],[2,7]]),channel('ambient',[[0,0.1],[2,0.4],[3,0.6]],'hold')
  ]})
  const masked = edit(p,a => {a.camera.focus = 8})
  assert.deepEqual(masked.timeline.regenerate,[])
  assert.equal(masked.solids.photo,'reuse')
  assert.deepEqual(edit(p,a => {a.camera.aperture = 4}).timeline.regenerate,[[0,4]])
  assert.deepEqual(edit(p,a => {a.tracks[0].keys[0][1] = 4}).timeline.regenerate,[[0,2]])
  assert.deepEqual(edit(p,a => {a.tracks[0].keys[1][1] = 5}).timeline.regenerate,[[1,4]])
  assert.deepEqual(edit(p,a => {a.tracks[0].ease = 'smooth'}).timeline.regenerate,[[1,2]])
  assert.deepEqual(edit(p,a => {a.tracks[1].keys[1][1] = 0.5}).timeline.regenerate,[[2,3]])
  assert.deepEqual(edit(p,a => a.tracks.reverse()).timeline.regenerate,[])
})

test('native material and size tracks, simultaneous changes and exposure overlap', () => {
  const p = solid({duration:10,tracks:[
    channel('materials.default.metalness',[[0,0],[4,0.4],[8,0.8]],'hold'),
    channel('objects.piastra.size',[[0,[2,0.3,1]],[6,[3,0.3,1]],[9,[4,0.3,1]]],'hold')
  ]})
  const r = edit(p,a => {
    a.tracks[0].keys[1][1]=0.5
    a.tracks[1].keys[1][1]=[3,0.4,1]
  })
  assert.deepEqual(r.timeline.regenerate,[[4,9]])
  assert.deepEqual(r.dependencies.regenerate,['default'])
  assert.deepEqual(r.geometry.regenerate,['piastra'])
  assert.equal(r.solids.model,'reuse')
})

test('native film count and sensitivity to sampling, lighting and order', () => {
  const p = solid({fps:25,duration:1.016,lights:[{power:1},{power:10}]})
  const more = edit(p,a => {a.duration = 1.024})
  assert.deepEqual(more.timeline.frames,{count:26,reuse:[[0,25]],regenerate:[[25,26]],removed:[]})
  const trim = edit(p,a => {a.duration=0.5})
  assert.equal(trim.output.action,'trim')
  assert.deepEqual(trim.timeline.frames.removed,[[13,25]])
  assert.equal(edit(p,a => {a.duration=0.01}).timeline.frames.count,1)
  for (const key of ['samples','seed','fps']) {
    const r = edit(p,a => {a[key] = 32})
    assert.equal(r.output.action,'regenerate')
    assert.deepEqual(r.geometry.regenerate,[])
    assert.equal(r.solids.model, key === 'seed' ? 'regenerate' : 'reuse')
  }
  assert.equal(edit(p,a=>a.lights.reverse()).solids.photo,'regenerate')
  assert.equal(edit(p,a=>{a.size=[641,360]}).solids.evenForFilm,false)
})

test('hold transitions include only exposed frames at actual shutter times', () => {
  const before = solid({fps:25,duration:1,tracks:[channel('exposure',[[0,0],[0.2,1]],'hold')]})
  const after = structuredClone(before)
  after.tracks[0].keys[1][0] = 0.23
  assert.deepEqual(run({before,after}).timeline.frames.regenerate,[[5,6]])
  const r = run({before,after,temporal:4,shutter:1,seconds:0.24})
  assert.deepEqual(r.timeline.frames.regenerate,[[5,7]])
  assert.equal(r.solids.photo,'regenerate')
  assert.equal(r.solids.model,'reuse')
  const short = solid({fps:1,duration:0.01,tracks:[channel('exposure',[[0,0],[0.01,1]],'hold')]})
  const last = structuredClone(short)
  last.tracks[0].keys[1][1] = 2
  assert.deepEqual(run({before:short,after:last,temporal:2}).timeline.frames.regenerate,[[0,1]])
})

test('native malformed scenes, mixed formats, invalid references, settings and getters', () => {
  const before = solid({tracks:[channel('objects.piastra.center',[[0,[0,0,0]]])]})
  assert.throws(() => edit(before,a => {a.objects[0].id='diverso'}), /after.*tracks\[0\].path/)
  const after = solid()
  for (const options of [{seconds:3},{temporal:0},{temporal:2.5},{shutter:1.1},{seconds:null}]) {
    assert.throws(() => run({before,after,...options}))
  }
  for (const raw of [{objects:[box('a')]},solid({objects:[]}),solid({schema:'roccia.solids/2'}),
    solid({objects:[{id:'a'},{id:'a'}]}),solid({objects:[{shape:'box',round:2}]}),
    solid({tracks:[channel('camera.focus',[[1,1],[1,2]])]}),solid({objects:[{material:'missing'}]})]) {
    assert.throws(() => run({before,after:raw}))
  }
  let reads=0
  for (const key of ['schema','objects','tracks']) {
    const raw = solid()
    Object.defineProperty(raw,key,{enumerable:true,get(){ reads++; return [] }})
    assert.throws(() => run({before,after:raw}))
  }
  assert.equal(reads,0)
})

test('512 native solids and 512 materials, only the moved part changes', () => {
  const materials = {}, objects = []
  for (let i=0;i<512;i++) {
    materials['m'+i] = {roughness:i/512}
    objects.push({id:'s'+i,material:'m'+i,center:[i,0,0]})
  }
  const p = solid({materials,objects,tracks:[channel('objects.s257.rotation',[[0,angle(0)],[1,angle(90)]])]})
  const r = edit(p,a => {a.objects[257].center[0]+=0.01})
  assert.deepEqual(r.objects.regenerate,['s257'])
  assert.equal(r.objects.reuse.length,511)
  assert.equal(r.dependencies.reuse.length,512)
  assert.equal(r.geometry.reuse.length,512)
  assert.deepEqual(r.tracks.reuse,['objects.s257.rotation'])
  assert.equal(r.solids.model,'regenerate')
  assert.throws(() => edit(p,a=>a.objects.push({id:'extra',material:'m0'})), /objects/)
})

test('native changed-frame plan covers every difference sampled independently by sceneAt', () => {
  const before = solid({duration:2,fps:23.976, tracks:[
    channel('objects.piastra.rotation',[[0,angle(1)],[0.2,angle(1)],[0.35,angle(15)],[0.58,angle(1)]],'smooth'),
    channel('materials.default.color',[[0.8,'#adadad'],[0.95,'#ddcc33'],[1.2,'#777777']]),
    channel('lights.0.power',[[0,3],[1.29,1],[1.49,2]],'hold'),
    channel('camera.fov',[[0,30],[1.7,30],[1.92,36]],'linear')
  ]})
  const after = structuredClone(before)
  after.tracks[0].keys[2][1] = angle(5)
  after.tracks[1].keys[1][1] = '#112233'
  after.tracks[2].keys[1][0] += 0.07
  after.tracks[3].keys[2][1] = 45
  const a = normalizeScene(before), b = normalizeScene(after)
  function signature(scene,t) {
    const s = sceneAt(scene,t)
    return JSON.stringify([s.objects,s.materials,s.lights,s.camera])
  }
  for (const [temporal,shutter] of [[1,0],[4,0.5],[8,1]]) {
    const frames = run({before,after,temporal,shutter}).timeline.frames
    const dirty = new Set()
    for (const [lo,hi] of frames.regenerate) for (let i=lo; i<hi; i++) dirty.add(i)
    let differences = 0
    for (let i=0;i<frames.count;i++) {
      for (let k=0;k<temporal;k++) {
        const t = i/a.fps + ((k+.5)/temporal-.5)*shutter/a.fps
        if (signature(a,t)!==signature(b,t)) {
          assert.ok(dirty.has(i), 'missed frame '+i+' at '+t)
          differences++
          break
        }
      }
    }
    assert.ok(differences>0 && dirty.size < frames.count)
  }
})

test('hold at exact last shutter sample changes both photo and last film frame',()=>{
  const before=solid({fps:25,duration:.26,tracks:[channel('exposure',[[0,-5],[.23,-4],[.24,-5]],'hold')]})
  const after=structuredClone(before)
  after.tracks[0].keys[1][1]=5
  const p=run({before,after,temporal:2,shutter:1,seconds:.24})
  assert.deepEqual(p.timeline.frames.regenerate,[[6,7]])
  assert.equal(p.solids.photo,'regenerate')
  assert.equal(p.solids.model,'reuse')
})

test('changes between shutter samples can affect a standalone photo without changing the film', () => {
  const before = solid({fps:25,tracks:[channel('exposure',[[0,0],[0.1,1]],'hold')]})
  const after = structuredClone(before)
  after.tracks[0].keys[1][0] = 0.101
  const result = run({before,after,seconds:0.1005})
  assert.deepEqual(result.timeline.regenerate,[[0.1,0.101]])
  assert.deepEqual(result.timeline.frames.regenerate,[])
  assert.equal(result.output.action,'reuse')
  assert.equal(result.solids.photo,'regenerate')
  assert.equal(result.solids.model,'reuse')
})
