// Synthetic detector results. Pure CPU, no device access or model download.
import assert from 'node:assert/strict'
import {FaceTracker,handPoints} from '../../engine/realtime/face.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' expected '+y)
function face({x=.5,y=.5,aspect=1,roll=0,du=0,dv=0,scores={}}={}){
 const points=[]
 const c=Math.cos(roll),s=Math.sin(roll)
 const point=(i,a,b)=>points[i]={x:x+(a*c-b*s)/aspect,y:y+a*s+b*c,z:(du*a+dv*b)/aspect}
 point(33,-.1,-.05);point(263,.1,-.05)
 point(10,0,-.25);point(152,.03,.25)
 point(234,-.2,0);point(454,.2,0)
 const categories=Object.entries(scores).map(([categoryName,score])=>({categoryName,score}))
 return {faceLandmarks:[points],faceBlendshapes:[{categories}]}
}
for(const aspect of [1,9/16,16/9]){
 const tracker=new FaceTracker({aspect})
 for(const roll of [0,.5,-.4,2.4]){
  const pose=tracker.update(0,face({aspect,roll,du:.25,dv:-.4}))
  near(pose.x,.5);near(pose.y,.5);near(pose.width,.4/aspect);near(pose.height,.5)
  near(pose.roll,roll);near(pose.yaw,Math.atan(.25));near(pose.pitch,Math.atan2(-.4,Math.hypot(1,.25)))
  tracker.reset()
 }
}
for(const aspect of [0,NaN,-.1,Infinity,'2'])assert.throws(()=>new FaceTracker({aspect}),/aspect/)
const tracker=new FaceTracker()
assert.throws(()=>tracker.update(NaN,{}),/time/)
assert.equal(tracker.update(0,{}),null)
assert.equal(tracker.update(0,{faceLandmarks:[[]]}),null)
const corrupt=face()
corrupt.faceLandmarks[0][33].x=NaN
assert.equal(tracker.update(0,corrupt),null)
const flat=face()
flat.faceLandmarks[0][33]=flat.faceLandmarks[0][263]
assert.equal(tracker.update(0,flat),null)
const plain=face()
for(const p of plain.faceLandmarks[0])if(p)delete p.z
plain.faceLandmarks[0][1]={x:.57,y:.55}
const fallback=tracker.update(0,plain)
assert.ok(fallback.yaw>0&&fallback.pitch>0)
tracker.reset()
const scores={eyeBlinkRight:1.2,eyeBlinkLeft:.1,jawOpen:.4,browDownLeft:.8,browInnerUp:.4,
 browOuterUpRight:.9,mouthSmileLeft:.9,mouthSmileRight:.3}
const actual=tracker.update(0,face({scores}))
near(actual.blinkL,1);near(actual.blinkR,.1);near(actual.browL,1);near(actual.browR,-.6)
near(actual.jaw,.4);near(actual.smile,.6)
actual.x=7
near(tracker.update(0,face({x:.4})).x,.5)
const filtered=tracker.update(1/30,face({x:.6}))
assert.ok(filtered.x>.5&&filtered.x<.6)
assert.ok(filtered.blinkL>0&&filtered.blinkL<.1)
assert.equal(tracker.update(.06,{faceLandmarks:[]}),null)
near(tracker.update(.08,face({x:.3})).x,.3)
near(tracker.update(.5,face({x:.7})).x,.7)
near(tracker.update(.01,face({x:.4})).x,.4)
tracker.reset()
tracker.update(0,face({roll:Math.PI-.02}))
assert.ok(Math.abs(tracker.update(.025,face({roll:-Math.PI+.02})).roll)>3)
const sample=fps=>{
 tracker.reset()
 tracker.update(0,face())
 for(let i=1;i<=fps/10;i++)tracker.update(i/fps,face({x:.6,scores}))
 return tracker.update(.1,face({x:.6,scores}))
}
const a=sample(30),b=sample(60)
for(const k in a)near(a[k],b[k])

const left=[],right=[]
left[8]={x:.24,y:.34,z:-.05};left[4]={x:.25,y:.44,z:.07}
right[8]={x:.7,y:.4};right[4]={x:.65,y:.45,z:-.1}
const labels=s=>s.map(categoryName=>[{categoryName}])
const points=handPoints({landmarks:[left,right],handedness:labels(['Left','Right'])})
assert.deepEqual(points,[
 {id:'left-index',...left[8]},{id:'left-thumb',...left[4]},
 {id:'right-index',...right[8],z:0},{id:'right-thumb',...right[4]}])
assert.deepEqual(handPoints({landmarks:[right,left],handednesses:labels(['Right','Left'])}),points)
assert.deepEqual(handPoints({landmarks:[left,right],handedness:labels(['Left','Left'])}),[])
assert.deepEqual(handPoints({landmarks:[right]}),[])
assert.deepEqual(handPoints(null),[])
left[4].x=-.1;left[8].z=-3
assert.deepEqual(handPoints({landmarks:[left],handedness:labels(['Left'])}),[{id:'left-index',x:.24,y:.34,z:-2}])
console.log('Realtime tracking OK · roll, tilt, aspect, sides, blinks, seeks and fingertip IDs')
