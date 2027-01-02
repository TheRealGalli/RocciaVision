import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {staticEdits} from '../../engine/solids/bindings.js'
import {sceneAt} from '../../engine/solids/motion.js'

const scene=normalizeScene({
  objects:[{id:'ring',shape:'torus',material:'gold'},{id:'case',shape:'box',round:.1}],
  materials:{gold:{color:'#fed030'}},
  tracks:[
    {path:'objects.case.rotation',keys:[[0,[0,0,0]],[1,[0,0,90]]]},
    {path:'camera.target',keys:[[0,[0,0,0]]]},
    {path:'materials.gold.metalness',keys:[[0,.1]]},
    {path:'lights.0.radius',keys:[[0,.2]]},
    {path:'exposure',keys:[[0,2]]}
  ]
})
const edits={
  'camera.eye.x':2,'camera.eye.y':3,'camera.fov':31,'camera.aperture':.005,
  'objects.ring.center':[1,2,3],'objects.ring.size.x':1.5,'objects.ring.size.z':1.5,
  'objects.case.round':.2,'objects.case.size':[.5,.5,.5],
  'materials.gold.color':'#BEBA22','materials.gold.roughness':.18,
  'lights.0.position.z':-3,'lights.0.power':60,ambient:.32,background:'#181C24',
  samples:8,size:[1920,1080],seed:0,fps:25,duration:1
}
const original=JSON.stringify({scene,edits})
const result=staticEdits(scene,edits)
assert(Object.isFrozen(result) && Object.isFrozen(result.objects[0].center))
assert.deepEqual(result,staticEdits(scene,Object.fromEntries(Object.entries(edits).reverse())))
assert.deepEqual(result.tracks,scene.tracks)
assert.deepEqual(result.camera.eye,[2,3,5])
assert.equal(result.camera.fov,31)
assert.equal(result.camera.aperture,.005)
assert.deepEqual(result.objects[0].center,[1,2,3])
assert.deepEqual(result.objects[0].size,[1.5,.25,1.5])
assert.deepEqual(result.objects[1].size,[.5,.5,.5])
assert.equal(result.objects[1].round,.2)
assert.equal(result.materials.gold.color,'#beba22')
assert.equal(result.materials.gold.roughness,.18)
assert.equal(result.background,'#181c24')
assert.equal(result.lights[0].position[2],-3)
assert.equal(result.lights[0].power,60)
for (const key of ['size','seed','samples','fps','duration','ambient']) assert.deepEqual(result[key],edits[key])
assert.deepEqual(sceneAt(result,.5).objects[1].rotation,[0,0,45])
assert.deepEqual(staticEdits(scene,Object.assign(Object.create(null),{size:scene.size})),scene)

const reject=set=>assert.throws(()=>staticEdits(scene,set))
for (const path of ['camera.target','camera.target.x','objects.case.rotation','objects.case.rotation.z',
  'materials.gold.metalness','lights.0.radius','exposure'])
  assert.throws(()=>staticEdits(scene,{[path]:1}),/animated field/)
for (const path of ['camera.eye.0','camera.Eye','size.x','lights.00.position','lights.1.position','objects.0.center',
  'objects.ring.round','objects.ring.shape','objects.ring.material','camera.unknown','materials.gold.color.r',
  'schema','tracks','tracks.0.path','__proto__','constructor','prototype','toString','ambient.y','ambient\0','a'.repeat(97)])
  reject({[path]:1})
for (const set of [
  {'objects.case.center.x':2,'objects.case.center':[2,3,4]},
  {'camera.eye':[1,2,3],'camera.eye.y':2}
]) assert.throws(()=>staticEdits(scene,set),/overlapping/)
for (const set of [
  {},[],null,undefined,()=>{},new Date(),Object.create({ambient:1}),{[Symbol('test')]:0},
  Object.defineProperty({},'seed',{value:1}),{size:[1920,1080,1]},{size:[0,0]},{size:[,200]},
  {size:new Uint32Array([10,10])},{size:[1,Infinity]},{size:[20,20.2]},
  {samples:0},{samples:257},{seed:-1},{seed:2**32},{fps:0},{duration:.99},
  {'objects.case.round':.6},{'camera.eye':[0,0,0]},{'camera.up':[0,0,0]},
  {'objects.ring.size.x':1.5},{'objects.case.center':[1,2]},{'camera.eye':[0,{},1]},
  {ambient:NaN},{ambient:Infinity},{ambient:'3'},{ambient:true},{ambient:null},{ambient:1n},
  {ambient:undefined},{ambient:()=>{}},{ambient:Symbol('x')},{background:2},{background:'orange'}
]) reject(set)
const crowded=normalizeScene({objects:Array.from({length:65},(_,i)=>({id:'s'+i}))})
const wide=Object.fromEntries(Array.from({length:64},(_,i)=>['objects.s'+i+'.center.x',i]))
assert.equal(staticEdits(crowded,wide).objects[63].center[0],63)
assert.throws(()=>staticEdits(crowded,{...wide,ambient:1}),/64/)
let traps=0
function trap(){traps++; throw Error('unexpected evaluation')}
const proxy=x=>new Proxy(x,{ownKeys:trap,get:trap,getPrototypeOf:trap})
for (const set of [
  proxy(edits),{get seed(){trap()}},{size:proxy([80,90])},{seed:proxy({})},
  {'camera.eye':Object.defineProperty([1,2,3],0,{get:trap})},
  {size:[20,proxy({})]},{'camera.eye':Object.defineProperty([1,2,3],'every',{get:trap})}
]) reject(set)
for (const invalid of [proxy(scene),Object.freeze({...scene,get camera(){trap()}}),{...scene}])
  assert.throws(()=>staticEdits(invalid,edits))
assert.equal(traps,0)
assert.equal(JSON.stringify({scene,edits}),original)
edits['objects.ring.center'][0]=42
assert.equal(result.objects[0].center[0],1)
console.log('static edits OK · immutable, batched, track-aware, data only')
