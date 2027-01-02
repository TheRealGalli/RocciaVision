import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt,validateTracks} from '../../engine/solids/motion.js'

const track=(path,a,b,ease='linear')=>({path,keys:[[0,a],[2,b]],ease})
const base={objects:[{id:'ball'},{id:'rest'}],lights:[{},{}],materials:{gold:{},stone:{}}}
const scene=(...tracks)=>normalizeScene({...base,tracks})
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-12,[a,b].join(' != '))

// Every destination, including several channels addressing the same object.
const data=[
  track('camera.eye',[2,0,3],[4,2,3]),
  track('camera.target',[-1,0,1],[1,1,1]),
  track('camera.aperture',0,1),
  track('camera.focus',2,5),
  track('camera.fov',30,40),
  track('objects.ball.center',[0,0,1],[0,2,3]),
  track('objects.ball.rotation',[0,0,0],[720,-360,0]),
  track('objects.ball.size',[1,1,1],[3,5,7]),
  track('lights.1.position',[-4,5,1],[0,9,3]),
  track('lights.1.color','#000000','#FFFFFF'),
  track('lights.1.power',4,8),
  track('lights.1.radius',1,3),
  track('materials.gold.color','#ff0000','#00ff00'),
  track('materials.gold.metalness',0,1),
  track('materials.gold.roughness',0,.5),
  track('materials.gold.emission',1,11),
  track('ambient',0,.5),track('exposure',-3,1)
]
const source=scene(...data),before=structuredClone(source)
data[0].keys[0][1].fill(42)
data[1].path='__proto__'
const frame=sceneAt(source,1)
assert.deepEqual(frame.camera,{...source.camera,eye:[3,1,3],target:[0,.5,1],aperture:.5,focus:3.5,fov:35})
assert.deepEqual(frame.objects[0],{...source.objects[0],center:[0,1,2],rotation:[360,-180,0],size:[2,3,4]})
assert.deepEqual(frame.lights[1],{position:[-2,7,2],color:'#bcbcbc',power:6,radius:2})
assert.deepEqual(frame.materials.gold,{color:'#bcbc00',metalness:.5,roughness:.25,emission:6})
assert.equal(frame.ambient,.25)
assert.equal(frame.exposure,-1)
assert.deepEqual(source,before)
assert.equal(frame.materials.stone,source.materials.stone)
assert.equal(frame.lights[0],source.lights[0])
assert.equal(frame.objects[1],source.objects[1])
function immutable(v){
 if(v && typeof v==='object'){
  assert.ok(Object.isFrozen(v))
  for(const item of Object.values(v))immutable(item)
 }
}
immutable(frame)
immutable(sceneAt(source,0))
assert.deepEqual(sceneAt(source,-1),sceneAt(source,0))
assert.deepEqual(sceneAt(source,20),sceneAt(source,2))
assert.deepEqual(sceneAt(source,1),frame)
assert.deepEqual(sceneAt(sceneAt(source,.5),1),frame)
assert.deepEqual(sceneAt(structuredClone(source),1),frame)
const still=scene()
assert.equal(sceneAt(still,.5),still)
for(const seconds of [null,undefined,'1',NaN,Infinity,-Infinity])assert.throws(()=>sceneAt(still,seconds))

// Keys are absolute, right-continuous at cuts, independent of fps and seek order.
const cuts=scene(
 {path:'ambient',keys:[[.25,2],[.5,4],[.875,3],[1,5],[1.75,2]],ease:'hold'},
 {path:'exposure',keys:[[.2,-2],[.8,4],[1.2,0]]},
 track('lights.0.power',0,100,'smooth'),
 {path:'materials.gold.color',keys:[[1,'#ABCDEF']]}
)
assert.equal(cuts.tracks[1].ease,'linear')
assert.equal(sceneAt(cuts,.5-Number.EPSILON).ambient,2)
assert.equal(sceneAt(cuts,.5).ambient,4)
assert.equal(sceneAt(cuts,.875).ambient,3)
assert.equal(sceneAt(cuts,.5).lights[0].power,15.625)
assert.equal(sceneAt(cuts,1.5).lights[0].power,84.375)
assert.equal(sceneAt(cuts,0).materials.gold.color,'#abcdef')
assert.equal(sceneAt(cuts,2).materials.gold.color,'#abcdef')
approx(sceneAt(cuts,.7).exposure,3)
assert.equal(sceneAt(cuts,.05).exposure,-2)
assert.equal(sceneAt(cuts,2).exposure,0)
const long=normalizeScene({...base,fps:60,duration:300,
 tracks:[{path:'exposure',keys:Array.from({length:18001},(_,i)=>[i/60,i%2])}]})
for(const i of [18000,3,208,10999,0,1,8001,17999])assert.equal(sceneAt(long,i/60).exposure,i%2)
approx(sceneAt(long,1/120).exposure,.5)
const subtle=scene(track('lights.0.color','#000000','#020202'))
assert.equal(sceneAt(subtle,1).lights[0].color,'#010101')

// The pose is checked as a whole. A key individually coinciding with the
// unanimated target is legal if the target has also moved away.
const camera=scene(track('camera.eye',[0,0,0],[1,0,0]),track('camera.target',[0,0,-1],[1,0,-1]))
assert.deepEqual(sceneAt(camera,0).camera.eye,[0,0,0])
const passThrough=scene(track('camera.eye',[0,0,-1],[0,0,1]))
assert.throws(()=>sceneAt(passThrough,1),/camera/)
assert.throws(()=>scene(track('camera.eye',[0,0,1],[0,0,3]),
 {path:'camera.target',keys:[[0,[0,0,0]],[1,[0,0,2]],[2,[0,0,0]]]}),/camera/)
assert.throws(()=>scene(track('camera.eye',[0,1,0],[0,2,0])),/camera/)
for(const [shape,size,round=0] of [['torus',[2,1,2]],['capsule',[1,1,2]],['box',[.1,1,1],.2]]){
 assert.throws(()=>normalizeScene({objects:[{id:'x',shape,round}],tracks:[
  track('objects.x.size',shape==='torus'?[4,1,4]:[4,5,4],size)
 ]}),/tracks/)
}

// Paths must be own, unambiguous addresses, and getters must never run.
const valid=track('ambient',0,1)
for(const path of ['camera.up','camera.0.fov','camera.fov.extra','objects.ball.up','lights.00.power',
 'lights.-1.power','lights.2.color','objects.absent.rotation','materials.toString.color','lights.0.center',
 'materials.prototype.color','__proto__.polluted','objects.ball.__proto__','objects.__proto__.size',
 'constructor.prototype','objects[0].center','background','camera.eye.x',{},null,'ambient ']){
 assert.throws(()=>scene({...valid,path}))
}
for(const bad of [{...valid,ease:'overshoot'},{...valid,ease:null},{...valid,extra:1},
 {...valid,keys:[[0,1],[0,2]]},{...valid,keys:[[1,1],[.5,2]]},{...valid,keys:[]},
 {...valid,keys:[[0,1,1]]},{...valid,keys:[[2.01,1]]},{...valid,keys:[[-.1,1]]},
 {...valid,keys:[[0,NaN]]},{...valid,keys:[[Infinity,1]]},track('exposure',0,21),
 track('objects.ball.size',[1,2,3],[1,-1,1]),track('camera.focus',1,0),
 track('lights.0.color','#fff','#000'),track('objects.ball.center',[1,1,1],[2,2]),
 track('materials.gold.roughness',0,1.001),
 JSON.parse('{"path":"ambient","keys":[[0,1]],"__proto__":{"bad":true}}')])assert.throws(()=>scene(bad))
assert.throws(()=>scene(valid,valid),/duplicate/)
assert.throws(()=>validateTracks(Array(4097).fill(valid),base))
assert.throws(()=>validateTracks(new Array(2),base))
assert.throws(()=>validateTracks(null,base))
assert.throws(()=>scene({...valid,keys:Array(18002).fill([0,1])}))
let invoked=false
const trap={...valid,get keys(){invoked=true;return []}}
assert.throws(()=>scene(trap))
const pair=[0,1]
Object.defineProperty(pair,1,{get(){invoked=true;return 0}})
assert.throws(()=>scene({...valid,keys:[pair]}))
assert.equal(invoked,false)
assert.equal(Object.prototype.bad,undefined)
