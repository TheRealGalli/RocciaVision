import assert from 'node:assert/strict'
import {inspect,run,example} from '../../engine/studio11/inspect.js'

const camera={eye:[0,0,0],target:[0,0,-1],up:[0,1,0],fov:90}
const view={width:200,height:100,camera}
const box=(id,min,max)=>({id,min,max})
const boxes=[
  box('body',[-1,-1,-2],[1,1,-1]),
  box('pin',[.01,.01,-1],[.02,.04,-1]),
  box('edge',[1.9,-.5,-1],[2.5,.5,-1]),
  box('gone',[-5,0,-1],[-3,1,-1]),
  box('behind',[-1,-1,-.005],[1,1,.1]),
  box('near',[.002,0,-.025],[.006,.002,-.005]),
  box('exact',[-.01,-.01,-.01],[.01,.01,-.01])
]
const input={...view,boxes}
const copy=structuredClone(input)
const result=run(input)
assert.deepEqual(input,copy)
assert.deepEqual(JSON.parse(JSON.stringify(result)),result)
assert.deepEqual(result.totals,{draws:7,meshes:0,inside:4,partial:1,outside:1,behindNear:1,nearClip:1,tiny:1})
assert.deepEqual(result.warnings,[
  {id:'pin',flags:['tiny'],boundsPx:[100.5,48,101,49.5]},
  {id:'edge',flags:['partial'],boundsPx:[195,25,225,75]},
  {id:'gone',flags:['outside'],boundsPx:[-150,0,-50,50]},
  {id:'behind',flags:['behindNear'],boundsPx:null},
  {id:'near',flags:['nearClip'],boundsPx:[104,40,130,50]}
])
assert.equal(run(example).warnings.length,2)
assert.equal(inspect({...view,draws:[]}).totals.draws,0)

// 90° rotation, reflection, shear and camera orientation. The same local
// box can project to different parts of the frame without rereading its vertices.
const matrix=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,-1,1]
const mesh={positions:new Float32Array([0,0,0,1,0,0,0,1,0]),
  indices:new Uint16Array([0,1,2]),normals:new Float32Array([0,0,1,0,0,1,0,0,1])}
const draw={id:'a',mesh,matrix,material:{color:'#bbccdd'}}
const shifted={...draw,id:'shift',matrix:[0,1,0,0,-1,.5,0,0,0,0,1,0,2.5,0,-1,1]}
const mirrored={...draw,id:'mirror',matrix:[-1,0,0,0,0,1,0,0,0,0,1,0,-1.5,0,-1,1]}
const transforms=inspect({...view,draws:[draw,shifted,mirrored]})
assert.equal(transforms.totals.meshes,1)
assert.equal(transforms.totals.partial,2)
assert.deepEqual(transforms.warnings.map(x=>x.boundsPx),[[175,-25,225,50],[-25,0,25,50]])
const side=run({...view,camera:{...camera,target:[1,0,0]},boxes:[box('side',[1,0,1],[1,.01,2])]})
assert.deepEqual(side.warnings[0].boundsPx,[150,49.5,200,50])
mesh.positions[0]=-3
assert.equal(inspect({...view,draws:[draw]}).totals.partial,1)
mesh.positions[0]=0

// Verify the number of scalar inspections without relying on wall time.
let reads=0
const positions=new Proxy([...mesh.positions],{getOwnPropertyDescriptor(t,k){
  if(k!=='length')reads++
  return Reflect.getOwnPropertyDescriptor(t,k)
}})
const common={...mesh,positions}
const draws=Array.from({length:500},(_,i)=>({...shifted,id:'bolt'+i,mesh:common}))
const batch=inspect({...view,draws})
assert.equal(reads,9)
assert.equal(batch.totals.meshes,1)
assert.equal(batch.totals.partial,500)
assert.equal(batch.warnings.length,32)
assert.equal(batch.omitted,468)
assert.ok(JSON.stringify(batch).length<5000)

for(const patch of [
  {camera:{...camera,up:[0,0,-1]}},{camera:{...camera,eye:camera.target}},
  {camera:{...camera,fov:180}},{width:4096,height:4096},{width:.5},
  {boxes:[box('oops',[1,0,0],[0,0,0])]},{boxes:[box('a',[NaN,0,0],[1,1,1])]},
  {boxes:[box('constructor',[0,0,0],[1,1,1])]},{boxes:[boxes[0],boxes[0]]},
  {boxes:new Array(16385)},{boxes:[{...boxes[0],matrix:Array(16).fill(0)}]},
  {boxes:[{...boxes[0],matrix:[...matrix.slice(0,15),.5]}]},{unknown:true}
])assert.throws(()=>run({...input,...patch}),/inspect:/)
for(const patch of [
  {positions:[0,1,2]},{positions:new Array(3*262144+3)},{indices:[3,2,1]},
  {indices:[0,1,NaN]},{indices:[0,1]},{normals:new Float32Array(9)},{positions:[0,1,2,3,4,5,6,7,Infinity]}
])assert.throws(()=>inspect({...view,draws:[{...draw,mesh:{...mesh,...patch}}]}),/inspect:/)
let called=false
const trap={...boxes[0],get min(){called=true;return [0,0,0]}}
assert.throws(()=>run({...view,boxes:[trap]}),/inspect:/)
assert.equal(called,false)
console.log('Studio 1.1 inspect OK · near clipping, projection, transforms, 500 draws and one mesh scan')
