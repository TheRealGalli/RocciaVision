import assert from 'node:assert/strict'
import {edit,run,example} from '../../engine/studio11/recipe.js'
import {expand} from '../../engine/studio11/pattern.js'
import {poses} from '../../engine/studio11/transforms.js'

const {scene,changes}=example
const original=structuredClone(example)
const freeze=v=>{
  if(v && typeof v==='object') {
    Object.freeze(v)
    Object.values(v).forEach(freeze)
  }
}
freeze(example)
const result=run(example)
assert.equal(result.applied,4)
assert.deepEqual(result.scene,edit(scene,changes))
assert.deepEqual(edit(result.scene,changes),result.scene)
assert.deepEqual(result,JSON.parse(JSON.stringify(result)))
assert.equal(result.scene.patterns[0].count,10)
assert.equal(result.scene.instances.length,1)
assert.equal(result.scene.materials.paint.color,'#ffd580')
assert.deepEqual(result.scene.camera.eye,[.6,1.4,2.4])
assert.deepEqual(result.scene.instances[0].rotation,[25,0,0])
const world=poses([...result.scene.instances,...expand(result.scene.patterns)],0)
assert.equal(world.length,11)
assert.equal(world[10].id,'pins_10')
result.scene.materials.paint.color='#000000'
result.scene.meshes.plate.height=.2
result.scene.camera.eye[0]=42
result.scene.instances[0].rotation[0]=90
assert.deepEqual(example,original)

const instance=set=>({id:'hub',set})
const pattern=set=>({pattern:'pins',set})
const material=set=>({material:'paint',set})
const camera=set=>({camera:true,set})
const source={
  ...scene,materials:{...scene.materials,brass:scene.materials.paint},
  patterns:[{id:'pins',type:'linear',count:1,step:[0,0,0],mesh:'pin',material:'brass'}]
}
const offset=[0,1,0]
const changed=edit(source,[
  instance({position:offset,material:'brass',mesh:'pin',scale:[2,1,1]}),
  instance({joint:{type:'slide',axis:[1,0,0],start:0,end:1,from:0,to:.1}}),
  pattern({count:3}),pattern({step:[.1,0,0],motion:{start:0,end:1,offset,stagger:.15}}),
  material({roughness:0,emission:.3,anisotropy:-.7,brushAxis:[1,0,0]}),
  camera({eye:[0,0,0]}),camera({target:[1,0,0],fov:48})
])
assert.equal(changed.materials.brass.roughness,.36)
assert.equal(changed.materials.paint.roughness,0)
assert.equal(changed.instances[0].material,'brass')
assert.equal(poses(changed.instances,.5)[0].matrix[12],.05)
assert.equal(expand(changed.patterns)[2].motion.end,1.3)
changed.instances[0].position[0]=13
assert.equal(changed.patterns[0].motion.offset[0],0)
assert.equal(offset[0],0)
assert.equal(source.patterns[0].count,1)

let rejected=0
function bad(fn) {
  assert.throws(fn,/recipe:|pattern:|cinema:|unknown field|duplicate instance|requires|outside|scale|missing parent/)
  rejected++
}
for(const op of [
  null,[],{},instance({}),{...instance({position:offset}),camera:true},
  {camera:'true',set:{fov:45}},{camera:true,set:{time:2}},
  {id:'pins_1',set:{rotation:offset}},{id:'missing',set:{mesh:'pin'}},
  {pattern:'missing',set:{count:3}},{material:'other',set:{color:'#cccccc'}},
  {id:'constructor',set:{}}, {material:'prototype',set:{}},
  {id:'hub',set:{position:offset},x:'extra'},
  instance({id:'another'}),instance({parent:'pins_1'}),instance({'position.0':2}),
  instance({scale:[0,1,1]}),instance({position:[1,2]}),instance({rotation:[1,2,'3']}),
  instance({mesh:'other'}),instance({material:'toString'}),instance({material:[]}),
  instance({motion:{start:0,end:1,offset,curve:0}}),
  pattern({count:16384}),pattern({count:1.2}),pattern({step:offset}),pattern({radius:-1}),
  pattern({type:'linear'}),pattern({motion:{start:0,end:1,offset,stagger:-1}}),
  material({color:'red'}),material({roughness:'0'}),material({metalness:1.1}),
  material({emission:-1}),material({brushAxis:[0,0,0]}),material({anisotropy:2}),
  material({brushed:NaN}),material({toJSON(){}}),material({shader:'test'}),
  camera({eye:[0,0,0]}),camera({up:[0,0,0]}),camera({fov:180}),camera({fov:Infinity}),
  JSON.parse('{"id":"hub","set":{"__proto__":{"bad":true}}}'),
  JSON.parse('{"id":"hub","set":{"position":{"constructor":1}}}'),
  instance(Object.create({position:offset})),instance({[Symbol('field')]:0}),
  instance({position:new Array(3)}),instance({position:new Array(1e8)})
]) bad(()=>edit(scene,[op]))
bad(()=>edit(scene,[camera({fov:44}),camera({fov:34})]))
bad(()=>edit(scene,[...changes,instance({material:'bad'})]))
bad(()=>edit(scene,[]))
bad(()=>edit(scene,Array(257).fill(changes[0])))
bad(()=>edit(scene,new Array(2)))
bad(()=>edit(scene,[material({color:'a'.repeat(65537)})]))
bad(()=>run({...example,save:true}))
bad(()=>run({scene}))
bad(()=>edit({...scene,instances:[...scene.instances,...scene.instances]},changes))
bad(()=>edit({...scene,patterns:[...scene.patterns,...scene.patterns]},changes))
bad(()=>edit({...scene,instances:[...scene.instances,{...scene.instances[0],id:'pins_10'}]},changes))
bad(()=>edit({...scene,metadata:JSON.parse('{"prototype":3}')},changes))
bad(()=>edit({...scene,metadata:new Array(1e8)},changes))
bad(()=>edit({...scene,meshes:{...scene.meshes,pin:null}},changes))
bad(()=>edit({...scene,materials:{paint:null}},changes))
bad(()=>edit(scene,[instance({mesh:'not-present'})]))
const cycle={}
cycle.inner=cycle
bad(()=>edit({...scene,metadata:cycle},changes))
let nested={}
for(let i=0;i<50;i++)nested={nested}
bad(()=>edit({...scene,nested},changes))
let calls=0
const getter={get eye(){calls++;return offset}}
bad(()=>edit(scene,[camera(getter)]))
bad(()=>edit({...scene,metadata:getter},changes))
bad(()=>run({scene,get changes(){calls++;return changes}}))
bad(()=>edit(scene,[new Proxy({},{ownKeys(){calls++;return []}})]))
assert.equal(calls,0)
assert.equal(Object.hasOwn(Object.prototype,'bad'),false)
assert.deepEqual(example,original)
console.log('studio11 recipe OK',result.applied,'changes,',world.length,'instances,',rejected,'rejections')
