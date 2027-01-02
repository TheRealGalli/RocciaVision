import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'

const make = (extra={}) => normalizeScene({objects:[{}], ...extra})
const fail = (extra, pattern) => assert.throws(() => make(extra), pattern)
const obj = props => make({objects:[props]}).objects[0]
const rejectObject = props => assert.throws(() => obj(props))

const defaults = make()
assert.deepEqual(defaults, {
  schema:'roccia.solids/1', size:[640,360], fps:30, duration:2, samples:4, seed:1,
  background:'#24222a', ambient:0.2, exposure:0,
  camera:{eye:[3,2,5], target:[0,0,0], up:[0,1,0], fov:38, aperture:0, focus:6},
  lights:[{position:[3,6,4], color:'#fff2e4', power:50, radius:1}],
  materials:{default:{color:'#dadada', roughness:0.35, metalness:0, emission:0}},
  objects:[{id:'object-1', shape:'sphere', center:[0,0,0], size:[1,1,1], rotation:[0,0,0], material:'default', round:0}],
  tracks:[]
})
assert.deepEqual(normalizeScene(defaults),defaults)
assert.deepEqual(obj({shape:'capsule'}).size,[1,2,1])
assert.deepEqual(obj({shape:'torus'}).size,[1,0.25,1])
assert.equal(obj({shape:'box',size:[2,4,3],round:1}).round,1)
assert.equal(obj({shape:'cylinder',size:[2,4,3]}).shape,'cylinder')
assert.deepEqual(make({lights:[]}).lights,[])
assert.equal(make({fps:23.976}).fps,23.976)
assert.equal(make({seed:0}).seed,0)

const input = {
  objects:[{id:'wheel',material:'alloy',rotation:[1,-1,90],center:[1,2,3]}],
  materials:{alloy:{color:'#AbCdEf',metalness:1}},
  tracks:[{path:'objects.wheel.center',keys:[[0,[1,2,3]],[1,[0,1,0]]],ease:'smooth'}]
}
const prior = structuredClone(input)
const scene = normalizeScene(input)
assert.equal(scene.materials.alloy.color,'#abcdef')
assert.deepEqual(input,prior)
assert.deepEqual(normalizeScene(scene),scene)
function frozen(v) {
  if (v && typeof v === 'object') {
    assert(Object.isFrozen(v))
    Object.values(v).forEach(frozen)
  }
}
frozen(scene)
input.objects[0].center[0] = 90
input.tracks[0].keys[0][1][0] = 80
input.materials.alloy.metalness = 0
assert.equal(scene.objects[0].center[0],1)
assert.equal(scene.tracks[0].keys[0][1][0],1)
assert.equal(scene.materials.alloy.metalness,1)

for (const raw of [null,undefined,[],42,'{}',{},new Date(),Object.create({objects:[{}]})])
  assert.throws(() => normalizeScene(raw))
for (const props of [
  {unknown:true},{schema:'roccia.solids/2'},{objects:[]},{objects:[null]},{objects:new Array(2)},
  {objects:[{id:'a'},{id:'a'}]},{camera:null},{camera:{roll:1}},{camera:{eye:[0,0,0]}},
  {camera:{eye:[0,3,0]}},{camera:{up:[0,0,0]}},{camera:{focus:0}},{camera:{fov:180}},
  {camera:{aperture:-1}},{lights:[{power:'3'}]},{lights:[{radius:-1}]},{lights:[{rotation:[]}]},
  {materials:[]},{materials:{a:{roughness:-0.1}}},{materials:{a:{diffuse:true}}},
  {materials:{a:{emission:Infinity}}},{materials:{a:{metalness:1.1}}},{materials:{a:{color:'red'}}},
  {ambient:NaN},{exposure:-21},{background:'#fff'},{size:[15,16]},{size:['16',16]},{size:[16,16.1]},
  {size:[4097,4096]},{duration:0.009},{duration:301},{fps:0},{fps:61},{samples:3.2},{samples:257},
  {seed:-1},{seed:2**32},{seed:1.1},{samples:null},{seed:undefined},{tracks:null},
  {tracks:[{path:'objects.missing.center',keys:[[0,[0,0,0]]]}]}
]) fail(props)
for (const props of [
  {size:1},{size:[1,0,1]},{shape:'mesh'},{center:[NaN,0,0]},{size:null},{rotation:[0,0]},
  {material:'missing'},{id:'a.b'},{id:'__proto__'},{id:'constructor'},{id:'prototype'},{id:'x'.repeat(65)},
  {shape:'capsule',size:[2,1,2]},{shape:'capsule',size:[2,3,1]},
  {shape:'torus',size:[2,1,2]},{shape:'torus',size:[2,0.1,3]},
  {shape:'box',round:0.51},{shape:'box',round:-1},{shape:'sphere',round:0.1},
  {radius:1},{id:'x',transform:[]}
]) rejectObject(props)
fail({materials:JSON.parse('{"__proto__":{"color":"#000000"}}')})
assert.equal({}.color,undefined)
let called = false
const bad = {get camera(){called=true}}
assert.throws(() => normalizeScene(bad))
const sparse = [0,1,2]
Object.defineProperty(sparse,1,{get(){called=true}})
rejectObject({center:sparse})
assert.equal(called,false)

const many = n => Object.fromEntries(Array.from({length:n},(_,i)=>['m'+i,{}]))
const full = make({size:[4096,4096],seed:0xffffffff,lights:Array(16).fill({}),
  materials:many(512),objects:Array(512).fill({material:'m0'}),samples:256,duration:300,fps:60})
assert.equal(full.objects.length,512)
assert.equal(Object.keys(full.materials).length,512)
fail({materials:many(513)},/materials/)
fail({lights:Array(17).fill({})},/lights/)
fail({objects:Array(513).fill({})},/objects/)
console.log('solids schema tests passed')
