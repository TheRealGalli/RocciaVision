import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {creatureParts,creaturePose} from '../../engine/core/creature-parts.js'
import {compileParticleMotion} from '../../engine/core/particle-motion.js'
import {writeParticleRows,readParticles} from '../../engine/particle-pack.js'

const row=(x,y,z,id)=>[x,y,z,1,0,0,1,0,1,1,1,id]
const map=(v,options={})=>creatureParts(new Float32Array(v.flat()),options)
const guide=(id,name,x)=>({id,name,joints:[[x,0,0],[x,1,0],[x,2,0]],radius:.08})
const pair=[guide(14,'antenna_L',-1),guide(14,'antenna_R',1)]
const cloud=[]
for(let j=0;j<=60;j++)for(const s of [-1,1])cloud.push(row(s,j/30,.05*Math.sin(j),14))
cloud.push(row(0,0,0,0))
const root=fs.mkdtempSync(path.join(os.tmpdir(),'creature-parts-'))
try{
 for(const storage of ['raw','exact','compact']){
  writeParticleRows(root,storage+'.rvp',new Float32Array(cloud.flat()),{storage})
  const rows=readParticles(path.join(root,storage+'.rvp')),copy=rows.slice()
  const a=creatureParts(rows,{guides:pair})
  assert.deepEqual(rows,copy)
  assert.deepEqual(a.groups.map(g=>[g.status,g.role,g.mirror,g.count,g.shared]),[
   ['ready','antenna',1,61,true],['ready','antenna',0,61,true]])
  for(let i=0;i<122;i++)assert.equal(a.groupAt[i],i%2)
  assert.equal(a.groupAt[122],-1)
  assert.equal(a.segmentAt[1],0)
  assert.equal(a.segmentAt[121],1)
  assert(Math.abs(a.u[121]-1)<.001)
  const pose=creaturePose(a,{seconds:2,bpm:120,sample:t=>2-t})
  assert(pose[0].angle<0&&pose[1].angle>0&&pose[0].motion===null)
  assert(Math.abs(pose[0].angle+7*.03)<1e-10)
  assert(Math.abs(pose[1].angle-7*.0425)<1e-10)
  assert(creaturePose(a,{seconds:0,bpm:90,sample:()=>assert.fail()}).every(p=>p.angle===0))
  assert(creaturePose(a,{seconds:2,bpm:90,sample:()=>0}).every(p=>p.angle===0))
  assert.throws(()=>creaturePose(a,{seconds:2,bpm:120,sample:()=>NaN}),/signal/)
  assert.throws(()=>creaturePose(a,{seconds:2,bpm:0,sample:()=>0}),/clock/)
 }
}finally{fs.rmSync(root,{recursive:true,force:true})}

const uni=cloud.filter(c=>c[0]>0),right=pair[1]
for(const [name,role] of [['zampe','leg'],['foreLeg','leg'],['left.legs','leg'],['antenne','antenna'],['wings','wing'],['Ali_02','wing']]){
 const g={...right,id:undefined,name},m=map(uni,{partsByName:{[name]:14},guides:[g]})
 assert.equal(m.groups[0].role,role)
 assert.equal(m.groups[0].mirror,null)
 const [p]=creaturePose(m,{bpm:80,seconds:2,sample:()=>1})
 assert.equal(p.motion.firstPart,14)
 assert.deepEqual(p.motion.pivot,[1,0,0])
 assert.doesNotThrow(()=>compileParticleMotion([p.motion]))
}
const missing=map(uni,{guides:[guide(9,'hindLeg',2)]})
assert.equal(missing.groups[0].status,'missing')
assert.equal(missing.groups[0].anchor,null)
const labels=map(uni,{partsByName:{wings:14,unnamed:33}})
assert.equal(labels.groups.length,0)
assert.equal(labels.sources[0].names[0].role,'wing')
assert.equal(labels.sources[1].count,0)
for(const name of ['legWing','alibi','wire']){
 const u=map(uni,{guides:[{...right,name}]})
 assert.equal(u.groups[0].status,'unknown')
 assert.deepEqual(creaturePose(u,{seconds:1,bpm:120,sample:()=>1}),[])
}
const ambiguous=map(uni,{guides:[right,right]})
assert.equal(ambiguous.sources[0].ambiguous,uni.length)
assert(ambiguous.groupAt.every(q=>q===-1))
assert(ambiguous.groups.every(g=>!g.anchor))
const mismatch=map(cloud,{guides:[right]})
assert.equal(mismatch.groups[0].status,'unmatched')
assert.equal(mismatch.sources[0].unmatched,61)
assert.equal(map(uni.slice(12,46),{guides:[right]}).groups[0].status,'sparse')
assert.throws(()=>map(uni,{guides:[right],partsByName:{antenna_R:13}}),/conflicts/)
assert.throws(()=>map(uni,{guides:[{...right,radius:0}]}),/radius/)
assert.throws(()=>map(uni,{guides:[{...right,joints:[[1,0,0],[1,0,0]]}]}),/degenerate/)
assert.throws(()=>map(uni,{dorsal:[1,0,0]}),/orthogonal/)
assert.throws(()=>map([row(NaN,1,2,4)]),/invalid row/)
assert.throws(()=>map(uni,{idOffset:2}),/layout/)
assert.throws(()=>map([row(0,0,0,-1)]),/invalid row/)
const tilted=map(uni,{guides:[right],lateral:[1,0,-1],dorsal:[1,0,1]})
const [pose]=creaturePose(tilted,{seconds:2,bpm:100,sample:()=>1})
assert.equal(pose.motion,null)
assert.equal(pose.angle,7)
const shifted=map(cloud.map(([x,y,z,...a])=>[x+20,y,z,...a]),{guides:pair.map(g=>guide(14,g.name,g.joints[0][0]+20)),origin:[20,0,0]})
assert.deepEqual(shifted.groups.map(g=>g.mirror),[1,0])
console.log('creature parts: OK')
