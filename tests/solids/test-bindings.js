import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {bindScene} from '../../engine/solids/bindings.js'

const scene=normalizeScene({
  objects:[{shape:'box',id:'case',round:.1},{shape:'torus',id:'ring',material:'gold',size:[1,.08,1]}],
  materials:{gold:{color:'#DEB821',metalness:.8}},
  lights:[{position:[3,2,5]},{}],
  tracks:[
    {path:'objects.case.rotation',keys:[[0,[0,0,0]],[1,[0,30,0]]]},
    {path:'exposure',keys:[[0,2]]},
    {path:'materials.gold.roughness',keys:[[0,.1]]},
    {path:'camera.target',keys:[[0,[0,0,0]]]},
    {path:'lights.1.radius',keys:[[0,1]]}
  ]
})
const bindings={
  tint:{path:'materials.gold.color',description:'  Oro  '},
  diameter:{paths:['objects.ring.size.x','objects.ring.size.z'],min:.2,max:5},
  tube:{path:'objects.ring.size.y',min:.001},
  angle:{paths:['lights.0.position','camera.eye'],max:10},
  corner:{path:'objects.case.round'},
  dark:{path:'background'},
  up:{path:'camera.up.y'},
  glow:{path:'ambient'}
}
const snapshot=JSON.stringify({scene,bindings})
const result=bindScene(scene,bindings)
assert.deepEqual(result.params.tint,{type:'color',description:'Oro',default:'#deb821'})
assert.deepEqual(result.params.diameter,{type:'number',min:.2,max:5,default:1})
assert.deepEqual(result.params.angle,{type:'vec3',max:10,default:[3,2,5]})
assert.equal(result.params.dark.type,'color')
assert.equal(result.params.up.default,1)
assert.equal(result.params.corner.default,.1)
assert.deepEqual(result.scene.objects[1].size,[{$param:'diameter'},{$param:'tube'},{$param:'diameter'}])
assert.deepEqual(result.scene.lights[0].position,{$param:'angle'})
assert.deepEqual(result.scene.camera.eye,{$param:'angle'})
const resolve=overrides=>normalizeScene(JSON.parse(JSON.stringify(result.scene),(_,v)=>
  v?.$param ? overrides[v.$param]??result.params[v.$param].default : v))
assert.deepEqual(resolve({}),scene)
const changed=resolve({diameter:2,tube:.04,tint:'#fffabc',angle:[1,2,3]})
assert.deepEqual(changed.objects[1].size,[2,.04,2])
assert.deepEqual(changed.lights[0].position,[1,2,3])
assert.equal(changed.materials.gold.color,'#fffabc')
assert.deepEqual(changed.tracks,scene.tracks)
result.params.angle.default[0]=42
result.scene.tracks[0].keys[0][1][0]=42
assert.equal(JSON.stringify({scene,bindings}),snapshot)

const reject=arg=>assert.throws(()=>bindScene(scene,arg))
for (const path of ['seed','size.x','camera.target','camera.target.x','camera.FOV','camera.eye.0','camera.eye.x.y',
  'objects.case.rotation.z','objects.0.round','objects.case.id','objects.ring.round','objects.ring.material',
  'materials.gold.roughness','materials.default.__proto__','lights.00.position','lights.1.radius',
  'lights.2.power','tracks.0.path','exposure','toString','ambient.y',undefined,[],null,1]) reject({a:{path}})
for (const values of [[],{},null,JSON.parse('{"__proto__":{"path":"ambient"}}'),{'bad name':bindings.tint},
  {constructor:bindings.tint},{x:{path:'ambient',paths:['ambient']}},{x:{paths:[]}},
  {x:{paths:['objects.ring.size.x','objects.ring.size.y']}},
  {x:{paths:['camera.eye','camera.eye.x']}},{x:{paths:['camera.eye.x','camera.eye']}},
  {x:{path:'camera.eye.z'},y:{path:'camera.eye'}},{x:{path:'camera.eye'},y:{path:'camera.eye.z'}},
  {x:bindings.tint,y:bindings.tint},{x:{...bindings.tint,min:0}},{x:{...bindings.angle,max:4}},
  {x:{path:'ambient',min:Infinity}},{x:{path:'ambient',min:.5,max:.2}},
  {x:{path:'ambient',description:'  '}},{x:{path:'ambient',description:'a'.repeat(161)}},
  {x:{path:'ambient',description:'a\nb'}},{x:{path:'ambient',type:'number'}},
  {x:{paths:new Array(1)}},{x:{paths:Array(65).fill('ambient')}},
  Object.fromEntries(Array.from({length:65},(_,i)=>['k'+i,bindings.tint]))]) reject(values)
const many=normalizeScene({objects:Array.from({length:512},(_,i)=>({id:'s'+i}))})
const wide=Object.fromEntries(Array.from({length:8},(_,i)=>['k'+i,
  {paths:Array.from({length:64},(_,j)=>'objects.s'+(64*i+j)+'.size.x')}]))
assert.equal(bindScene(many,wide).scene.objects[511].size[0].$param,'k7')
assert.throws(()=>bindScene(many,{...wide,extra:{path:'ambient'}}),/512/)

let traps=0
function trap(){traps++;throw Error('must not run')}
const proxy=x=>new Proxy(x,{ownKeys:trap,get:trap,getPrototypeOf:trap})
for (const input of [{get key(){trap()}},{x:{get path(){trap()}}},{x:{paths:Object.defineProperty([],0,{get:trap})}},
  proxy(bindings),{x:proxy(bindings.tint)},{x:{paths:proxy(['ambient'])}},{x:{path:proxy({})}}]) reject(input)
for (const invalid of [proxy(scene),Object.freeze({...scene,get camera(){trap()}}),
  Object.freeze({...scene,objects:proxy(scene.objects)})]) assert.throws(()=>bindScene(invalid,bindings))
assert.equal(traps,0)
assert.equal(JSON.stringify({scene,bindings}),snapshot)
console.log('bindings OK · ring, camera, lights, tracks, conflicts, bounds and data-only checks')
