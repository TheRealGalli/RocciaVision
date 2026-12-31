import assert from 'node:assert/strict'
import model from '../../engine/core/worlds/model.js'
import {openStage} from '../../engine/core/stage.js'
import {envOf,closeChip} from '../../engine/video.js'

// A small, asymmetric test object. An inverted row order must not invert the
// spatial trajectory of the particles, and a short target must still cover it.
function grid(nx,ny){
  const cloud=new Float32Array(nx*ny*12)
  for(let i=0;i<nx*ny;i++){
    const x=(i%nx+.5)/nx-.5,y=(Math.floor(i/nx)+.5)/ny-.5
    cloud.set([x*680,y*740,x*90,.8,0,0,1,.25,.7,.85,1,i%4],i*12)
  }
  return cloud
}
const source=grid(96,96),small=grid(12,12),reverse=new Float32Array(source.length)
for(let i=0;i<source.length;i+=12)reverse.set(source.subarray(i,i+12),source.length-i-12)
const build={cloud:async({scene},n)=>({source,reverse,small})[scene].slice(0,n*12)}
const set={scene:'source',count:9216,dust:0,spin:0}
const pair=await model.data({set:{...set,target:'reverse',face:{}},build})
assert.equal(pair[3],source.length/4+2)
assert.deepEqual(pair.subarray(4,4+source.length),source)
assert.deepEqual(pair.subarray(4+pair[3]*4),source)
const reduced=await model.data({set:{...set,target:'small'},build})
assert.equal(reduced.length,4+source.length*2)
assert.equal(new Set(Array.from(reduced.subarray(4+source.length)).filter((_,i)=>i%12===0)).size,12)
const env={...envOf('.'),build}
const doc={size:[256,256],duration:6,music:{timing:{hits:{kick:[[1,1]]}}}}
const plan=settings=>openStage({...doc,acts:[{world:'model',set:{...set,...settings}}]},env,{plan:true})
for(const count of [2,3.3,'1000',1000001])await assert.rejects(plan({count}),/count/)
await assert.rejects(plan({morph:1}),/target/)
await assert.rejects(plan({target:5}),/target/)
await assert.rejects(plan({scene:{portrait:true},ring:1}),/portrait/)

let v
try{
  const face={poses:[{shape:'A',from:0,to:6}]}
  const camera={tilt:0}
  const act=(from,settings)=>({from,world:'model',camera,light:{glow:0},travel:{cut:true},set:{...set,...settings}})
  v=await openStage({...doc,acts:[
    act(0,{wave:1}),
    act(2,{ring:1}),
    act(2.5,{scatter:1}),
    act(3,{texture:1}),
    act(3.5,{target:'small',morph:1}),
    act(4,{target:'reverse',morph:.5,face,scatter:.2,texture:.6}),
    act(5,{count:1000}),
    act(5.5,{target:'small',morph:0,texture:0,scatter:0,ring:0})
  ]},env)
  const sheet=v.sheet(4.2)
  assert.ok(sheet[42][0]>.5)
  assert.deepEqual(sheet[116],[.2,0,.5,0])
  assert.deepEqual(sheet[117],[1450,0,.6,5])
  assert.equal(v.sheet(2.2)[34][2],v.sheet(.2)[34][2])
  assert.notEqual(v.sheet(5.2)[34][2],v.sheet(.2)[34][2])
  const get=async t=>Buffer.from(await v.pixels(t))
  const rest=await get(.25)
  assert.ok(rest.equals(await get(.92)),'no wave before the kick')
  const difference=(a,b)=>a.reduce((s,x,i)=>s+Math.abs(x-b[i]),0)
  assert.ok(difference(rest,await get(1.34))>30000,'a delayed wave displaces the skin')
  for(const t of [2.2,2.7,3.2,3.7,4.2]){
    const frame=await get(t)
    assert.ok(difference(rest,frame)>30000,'visible transformation at '+t)
    assert.ok(frame.some((x,i)=>i%4===0&&x>50),'lit particles at '+t)
    assert.ok(frame.equals(await get(t)))
  }
  assert.ok(rest.equals(await get(5.75)),'zero effects restore the original model exactly')
  assert.ok(rest.equals(await get(.25)),'exact restoration after a seek')
  console.log('Particle model OK · spatial matching, GPU wave, torus, scatter, texture, mask and seek')
}finally{
  await v?.free()
  closeChip()
}
