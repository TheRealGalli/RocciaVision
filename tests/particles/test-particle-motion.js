import assert from 'node:assert/strict'
import {NR} from '../../engine/core/gpu.js'
import {compileParticleMotion,writeParticleMotion,motionRows,MAX_JOINTS} from '../../engine/core/particle-motion.js'
import {openStage} from '../../engine/core/stage.js'
import {envOf,closeChip} from '../../engine/video.js'

const near=(x,v)=>assert.ok(Math.abs(x-v)<1e-6,x+' != '+v)
const point=(p,i,[x,y,z])=>p.slice(i+1,i+4).map(r=>x*r[0]+y*r[1]+z*r[2]+r[3])
const identity=Array.from({length:motionRows(MAX_JOINTS)},()=>[0,0,0,0])
assert.ok(identity.length*32<=32768)
assert.equal(motionRows(0),NR)

// Children can precede their parents. Order on the GPU is by part range.
const joints=compileParticleMotion([
  {firstPart:2,lastPart:5,parent:'A',pivot:[3,0,0],scale:[2,1,1],shift:[0,1,0]},
  {firstPart:0,name:'A',pivot:[1,0,0],rotate:[0,0,90]}
])
for(let layer=0;layer<6;layer++){
  writeParticleMotion(identity,34+10*layer,joints)
  const [count,start]=identity[NR+layer]
  assert.equal(count,2)
  assert.deepEqual(identity[start],[0,0,0,0])
  assert.deepEqual(identity[start+4],[2,5,0,0])
  point(identity,start,[2,0,0]).forEach((x,i)=>near(x,[1,1,0][i]))
  point(identity,start+4,[4,0,0]).forEach((x,i)=>near(x,[0,4,0][i]))
}
assert.ok(identity.slice(0,NR).flat().every(x=>x===0),'base and finish rows untouched')
for(const bad of [null,{},[{}],[{firstPart:1,foo:1}],[{firstPart:-1}],[{firstPart:1,lastPart:0}],
  [{firstPart:2,rotate:[0,0]}],[{firstPart:2,parent:'missing'}],
  [{firstPart:1,name:'A',parent:'B'},{firstPart:2,name:'B',parent:'A'}],
  [{firstPart:1,name:'A'},{firstPart:2,name:'A'}],
  [{firstPart:1,lastPart:4},{firstPart:4}],Array.from({length:33},(_,firstPart)=>({firstPart}))])
  assert.throws(()=>compileParticleMotion(bad),/motion/)
assert.throws(()=>writeParticleMotion(identity,34,compileParticleMotion([{firstPart:1,scale:0}])),/positive/)

// Two disjoint groups, using synthetic data in memory only. Keep the left
// group fixed and move the right one on a beat, with a second layer in travel.
let reads=0
const env={...envOf('.'),build:{async cloud(){
  reads++
  const a=new Float32Array(4096*12)
  for(let i=0;i<4096;i++){
    const x=(i%32)*3,y=(i>>5)%64*3
    a.set([(i<2048?-300:200)+x,y-96,0,1,0,0,1,0,.8,.8,.8,i<2048?0:4],i*12)
  }
  return a
}}}
const motion=[
  {name:'A',firstPart:1,shift:[0,'220*kick',0]},
  {parent:'A',firstPart:3,lastPart:5,rotate:[0,0,'30*p'],pivot:[250,0,0],scale:'1+.1*kick'}
]
const act=(from,motion)=>({from,world:'model',camera:{tilt:0},light:{glow:0,whiteGlow:0},
  set:{scene:'data',spin:0,dust:0,count:4096,motion}})
const doc={size:[256,256],duration:6,music:{timing:{hits:{kick:[[1,1]]}}},acts:[
  act(0,motion),act(3,[{firstPart:4,rotate:[0,{speed:'10',from:2},0]}])
]}
await assert.rejects(openStage({...doc,acts:[act(0,[{firstPart:0,scale:'absent'}])]},env,{plan:true}),/absent/)
let v
try{
  v=await openStage(doc,env)
  assert.equal(reads,1,'joint animation shares one immutable model')
  const s=v.sheet(1),off=s[NR][1]
  near(s[off+2][3],220)
  point(s,off+4,[250,0,0]).forEach((x,i)=>near(x,[250,220,0][i]))
  const transition=v.sheet(3)
  assert.equal(transition[NR][0],2)
  assert.equal(transition[NR+3][0],1)
  assert.notEqual(transition[NR][1],transition[NR+3][1])
  const a=v.sheet(4)
  near(a[a[NR+3][1]+1][0],Math.cos(12*Math.PI/180))
  const rest=Buffer.from(await v.pixels(.2)),moved=Buffer.from(await v.pixels(1.05))
  let left=0,right=0
  for(let j=0;j<rest.length;j+=4){
    const d=Math.abs(rest[j]-moved[j])
    if((j/4)%256<128)left+=d
    else right+=d
  }
  assert.equal(left,0)
  assert.ok(right>10000)
  await v.pixels(3)
  assert.ok(rest.equals(await v.pixels(.2)),'seek restores exact geometry')
  console.log('Particle motion OK · ranges, hierarchy, pivot, scale, formula, beat, travel and GPU isolation')
}finally{
  await v?.free()
  closeChip()
}
