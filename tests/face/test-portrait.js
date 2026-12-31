import assert from 'node:assert/strict'
import {portrait, portraitRig, portraitParts, eyeCenter, eyeRadius} from '../../engine/core/portrait.js'
import {packRig} from '../../engine/core/face-rig.js'

const n=1<<15, points=portrait(n)
assert.ok(points instanceof Float32Array)
assert.equal(points.length,n*12)
assert.deepEqual(portrait(512),points.subarray(0,512*12),'point order is independent of budget')
for (const n of [0,-1,1.5,NaN,Infinity,2000001]) assert.throws(()=>portrait(n),/portrait/)
assert.deepEqual(packRig(portraitRig).slice(0,7),[0,-230,87,65,108,35,52])

const counts=Object.fromEntries(Object.values(portraitParts).map(k=>[k,[0,0]]))
const low=[Infinity,Infinity,Infinity],high=low.map(v=>-v),temples=[[],[]]
let above=0,below=0
for(let i=0;i<points.length;i+=12) {
  const [x,y,z,light,nx,ny,nz,metal,r,g,b,id]=points.subarray(i,i+12)
  const u=Math.abs(x),side=x<0?0:1
  counts[id][side]++
  assert.ok(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6,'unit normal')
  for(const a of [light,metal,r,g,b])assert.ok(a>=0 && a<=1,'material channel out of range')
  for(let k=0;k<3;k++){
    low[k]=Math.min(low[k],points[i+k])
    high[k]=Math.max(high[k],points[i+k])
  }
  if(id>=portraitParts.sclera && id<=portraitParts.pupil) {
    const radius=Math.hypot(u-eyeCenter[0],y-eyeCenter[1],z-eyeCenter[2])
    assert.ok(Math.abs(radius-eyeRadius)<.0001 && nz>0,'visible spherical eye cap')
  }
  if(u<44 && z>100) {
    assert.ok(Math.abs(y-portraitRig.mouth[1])>2.6,'the front skin must not bridge the lips')
    if(id===portraitParts.lips)y>portraitRig.mouth[1]?above++:below++
  }
  if(Math.abs(u-189)<11 && Math.abs(y-237)<10 && z>0)temples[side].push(z)
}
for(const [part,sides] of Object.entries(counts))assert.ok(sides.every(x=>x>0),'missing side of part '+part)
assert.ok(above>20 && below>20,'lips on both sides of the gap')
assert.ok(low[0]<-310 && high[0]>310 && low[1]<-440 && high[1]>440 && low[2]<-340 && high[2]>310)
for(const side of temples)assert.ok(Math.abs(side.reduce((x,y)=>x+y,0)/side.length-180)<8,'temple depth')
console.log('Portrait OK · calibrated jaw, eyes, temples, normal and material ranges, deterministic samples')
