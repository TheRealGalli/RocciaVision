import assert from 'node:assert/strict'
import {info,run} from '../../engine/toolkit/assembly.js'
import {fromAssembly} from '../../engine/solids/assembly.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {buildWorld} from '../../engine/solids/geometry.js'

const near = (x,y) => assert.ok(Math.abs(x-y)<1e-10, x+' != '+y)
const source = run(info.example)
const unchanged = structuredClone(source)
const {scene,idMap} = fromAssembly(source)
assert.deepEqual(source,unchanged)
assert.deepEqual(normalizeScene(scene),scene)
assert.equal(scene.objects.length,4)
assert.equal(Object.keys(idMap).length,4)
assert.ok(Object.isFrozen(scene) && Object.isFrozen(idMap))
assert.equal(Object.getPrototypeOf(idMap),null)
for (const [i,o] of source.objects.entries()) {
  const part = scene.objects[i]
  assert.equal(part.id,idMap[o.id])
  assert.match(part.id,/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}$/)
  assert.equal(part.shape,o.shape)
  assert.equal(part.material,o.material)
  assert.deepEqual(part.rotation,o.rotation)
  for (const k of [0,1,2]) {
    near(part.size[k],o.size[k]/1000)
    near(part.center[k],o.center[k]/1000)
  }
}
assert.equal(scene.materials.rubber.metalness,0)
assert.ok(scene.materials.steel.metalness>.9)
assert.ok(scene.camera.focus<.2)
near(scene.camera.target[0],.015)
const world = buildWorld(scene.objects)
const h = world.hit([.03,0,.1],[0,0,-1])
assert.equal(scene.objects[h.index].id,idMap['pair[1]/pin'])
near(h.t,.094)
assert.deepEqual(fromAssembly({...source,objects:[...source.objects].reverse()}).idMap,idMap)

const base = {
  size:[360,640], background:'#00AABB', lights:[],
  materials:{steel:{color:'#fedcba'}}, camera:{fov:48},
  tracks:[{path:'objects.'+idMap['pair[1]/pin']+'.center',keys:[[0,[.03,0,0]],[1,[.03,0,.01]]]}]
}
const before = structuredClone(base)
const animated = fromAssembly(source,base).scene
assert.deepEqual(base,before)
assert.equal(animated.background,'#00aabb')
assert.equal(animated.materials.steel.color,'#fedcba')
assert.equal(animated.materials.steel.metalness,scene.materials.steel.metalness)
assert.equal(animated.lights.length,0)
const pose = sceneAt(animated,.5)
near(pose.objects[3].center[2],.005)
near(animated.objects[3].center[2],0)
const half = Math.atan(Math.tan(24*Math.PI/180)*360/640)
const radius = Math.hypot(...source.bounds.size)/2000
assert.ok(animated.camera.focus*Math.sin(half)>radius)
const camera = {eye:[1,3,7],target:[0,0,0],focus:2,up:[0,0,1]}
const custom = fromAssembly(source,{camera,lights:[{position:[2,4,0]}]}).scene
assert.deepEqual(custom.camera.eye,camera.eye)
assert.deepEqual(custom.camera.up,camera.up)
assert.equal(custom.camera.focus,2)
assert.deepEqual(custom.lights[0].position,[2,4,0])

const ball = id => ({id,shape:'sphere',size:[2,2,2]})
const pack = (unit,objects) => run({unit,objects})
for (const [unit,factor] of [['mm',.001],['cm',.01],['m',1]]) {
  const output = fromAssembly(pack(unit,[ball('unit')]))
  assert.equal(output.idMap.unit,'unit')
  near(output.scene.objects[0].size[2],2*factor)
}
const complex = pack('cm',[
  {id:'path',shape:'pipe',path:[[0,0,0],[4,2,0],[4,2,3]],radius:.5,material:'Bright steel'},
  {id:'bore',shape:'sleeve',innerRadius:2,outerRadius:3,height:2,segments:12},
  {id:'ring',shape:'torus',size:[6,1,6],rotation:[30,90,60]},
  {id:'profile',shape:'lathe',profile:[[0,2],[4,3]],slices:3},
  {id:'longpath'.repeat(6),children:[ball('rod_'.repeat(12))]},
  {...ball('constructor'),material:'__proto__'},
  {...ball('prototype'),material:'constructor'}
])
const converted = fromAssembly(complex,{materials:{'Bright steel':{color:'#98abcd'}}})
assert.equal(converted.scene.objects.length,complex.count)
assert.equal(converted.scene.materials[converted.scene.objects[0].material].color,'#98abcd')
assert.ok(converted.idMap.constructor !== 'constructor' && converted.idMap.prototype !== 'prototype')
assert.ok(new Set(Object.values(converted.idMap)).size===complex.count)
assert.equal(Object.getPrototypeOf(converted.scene.materials), Object.prototype)
assert.ok(!Object.hasOwn(converted.scene.materials,'__proto__'))
const alias = idMap['pair[0]/rim']
const extra = run({ ...info.example, objects:[...info.example.objects,ball(alias)] })
const collision = fromAssembly(extra)
assert.equal(collision.idMap[alias],alias)
assert.notEqual(collision.idMap['pair[0]/rim'],alias)
assert.deepEqual(collision.idMap,fromAssembly({...extra,objects:[...extra.objects].reverse()}).idMap)

assert.throws(()=>fromAssembly(info.example),/expanded|center|size/)
assert.throws(()=>fromAssembly({...source,unit:'inch'}),/unit/)
assert.throws(()=>fromAssembly({...source,count:10}),/count/)
assert.throws(()=>fromAssembly({...source,count:2,objects:[source.objects[0],source.objects[0]]}),/unique/)
assert.throws(()=>fromAssembly({...source,objects:Array(513).fill(source.objects[0])}),/512/)
assert.throws(()=>fromAssembly(pack('mm',[{...ball('tiny'),size:[.01,.01,.01]}])),/size/)
assert.throws(()=>fromAssembly(source,{objects:[]}),/base.objects/)
assert.throws(()=>fromAssembly(source,{seed:'bad'}),/seed/)
assert.throws(()=>fromAssembly(source,{camera:{eye:[0,0,0],target:[0,0,0]}}),/target/)
assert.throws(()=>fromAssembly(source,{materials:{rubber:{roughness:-1}}}),/roughness/)
assert.throws(()=>fromAssembly(source,{materials:{rubber:{unknown:1}}}),/unexpected/)
let touched = false
const trap = {get center() { touched=true; return [0,0,0] }}
assert.throws(()=>fromAssembly({unit:'m',objects:[trap]}),/JSON/)
assert.throws(()=>fromAssembly(source,{camera:trap}),/JSON/)
assert.equal(touched,false)
assert.deepEqual(source,unchanged)
console.log('assembly: metric conversion, bounds, materials, checks, motion, aliases and validation passed')
