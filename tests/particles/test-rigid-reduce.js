import assert from 'node:assert/strict'
import {reduceRigidTrack} from '../../engine/core/rigid-reduce.js'
import {compileRigidPose,rigidPoseMatrix} from '../../engine/core/rigid-pose.js'
import {createRigidPlayer} from '../../engine/core/rigid-player.js'

const exact={positionTolerance:0,angleTolerance:0}
const loose={positionTolerance:100,angleTolerance:Math.PI}
const size=v=>Buffer.byteLength(JSON.stringify(v))
const timesOf=t=>t.times??t.poses.map((_,i)=>i/t.fps)
const norm=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const apply=(m,p)=>m.map(r=>r[0]*p[0]+r[1]*p[1]+r[2]*p[2]+r[3])
// Independent angle from the skew part and trace of A * transpose(B).
function angle(a,b){
 const r=a.map(u=>b.map(v=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2]))
 return Math.atan2(Math.hypot(r[2][1]-r[1][2],r[0][2]-r[2][0],r[1][0]-r[0][1]),r[0][0]+r[1][1]+r[2][2]-1)
}
function verify(track,options){
 const input=structuredClone(track)
 const result=reduceRigidTrack(track,options),out=result.track
 assert.deepEqual(track,input)
 assert.equal(result.beforeBytes,size(track))
 assert.equal(result.afterBytes,size(out))
 assert(result.afterBytes<=result.beforeBytes)
 assert(result.checks<=(options.maxChecks??160000))
 assert.equal(out.at,track.at)
 assert.equal(out.fps,track.fps)
 const times=timesOf(track),kept=timesOf(out)
 for(const i of [0,...(options.locked??[]),times.length-1])assert(kept.includes(times[i]))
 kept.forEach((t,i)=>assert.deepEqual(out.poses[i],track.poses[times.indexOf(t)]))
 const a=compileRigidPose(track,'input'),b=compileRigidPose(out,'output')
 let maxPosition=0,maxAngle=0
 for(const t of times){
   const u=rigidPoseMatrix(a,a.at+t),v=rigidPoseMatrix(b,b.at+t)
   maxPosition=Math.max(maxPosition,norm(apply(u,track.poses[0]),apply(v,track.poses[0])),norm(u.map(r=>r[3]),v.map(r=>r[3])))
   maxAngle=Math.max(maxAngle,angle(u,v))
 }
 assert(maxPosition<=options.positionTolerance+1e-13)
 assert(maxAngle<=options.angleTolerance+1e-13)
 assert(Math.abs(maxPosition-result.maxPosition)<1e-13)
 assert(Math.abs(maxAngle-result.maxAngle)<1e-13)
 return result
}

// Nonuniform contact samples, an offset, and a non-identity initial
// orientation. Flip the input quaternion sign every other sample.
function pose(t,spin,i){
 const c=Math.cos(spin/2),s=Math.sin(spin/2),sign=i%2?-1:1
 const x=sign*Math.sin(.35),w=sign*Math.cos(.35)
 return [3+t,-2+.08*t*t,.5,c*x,s*x,s*w,c*w]
}
const times=Array.from({length:61},(_,i)=>i/60).concat(.3175,.6055).sort((a,b)=>a-b)
const example={at:1.625,fps:60,times,poses:times.map((t,i)=>pose(t,2*t+.06*t*t,i))}
const locked=[times.indexOf(.3175),times.indexOf(.6055),48]
const options={positionTolerance:.002,angleTolerance:.0005,locked}
const {track,reason,...report}=verify(example,options)
assert.equal(reason,'reduced')
assert(track.poses.length<example.poses.length/2)
assert(report.maxAngle>0&&report.maxPosition>0)
console.log('Irregular track',example.poses.length,'->',track.poses.length,report)
const player=createRigidPlayer({format:'vision-rigid-motion-1',at:track.at,seconds:1,origin:[0,0,0],units:1,parts:[{part:3,id:'box',track}]})
for(const i of [...locked,0,62,4]){
 player.sample(track.at+times[i])
 const centre=player.transform(3,track.poses[0].slice(0,3))
 assert(norm(centre,example.poses[i].slice(0,3))<=(locked.includes(i)?1e-13:options.positionTolerance))
}

// Even a tolerance of pi cannot discard complete turns or reverse spin.
// Check quarter-steps too, across a change of direction and sign flips.
const spin=i=>(i<=48?i:96-i)*Math.PI/8
const turns={at:.25,fps:32,poses:Array.from({length:97},(_,i)=>pose(0,spin(i),i))}
const reduced=verify(turns,loose).track
assert(reduced.poses.length<turns.poses.length)
assert(reduced.times.includes(48/32))
const curve=compileRigidPose(reduced,'turns')
let prev=0,total=0
for(let j=1;j<=384;j++){
 const m=rigidPoseMatrix(curve,turns.at+j/128),v=Math.atan2(m[1][0],m[0][0])
 const step=Math.atan2(Math.sin(v-prev),Math.cos(v-prev))
 assert.equal(Math.sign(step),j<=192?1:-1)
 total+=step
 assert(Math.abs(total-spin(j/4))<1e-12)
 prev=v
}
const linear={fps:16,poses:Array.from({length:17},(_,i)=>[i,0,0,0,0,0,1])}
assert.deepEqual(verify(linear,exact).track.times,[0,1])
// In the near-identity branch the player uses normalized linear
// interpolation. A constant angular rate is not an exact two-knot fit.
const small={fps:16,poses:linear.poses.map((_,i)=>[0,0,0,0,Math.sin(.02*i/16),0,Math.cos(.02*i/16)])}
assert.equal(verify(small,{...exact,angleTolerance:1e-6}).track.poses.length,2)
assert(verify(small,{...exact,angleTolerance:1e-9}).track.poses.length>2)
// A half turn may choose either sign after recompilation.
const half={fps:16,poses:linear.poses.map((_,i)=>pose(0,Math.PI*i/16,i))}
assert(verify(half,loose).track.poses.length>2)
const kink=structuredClone(linear)
kink.poses[8][1]=.5
assert.equal(verify(kink,{...exact,positionTolerance:.51}).track.poses.length,2)
assert(verify(kink,{...exact,positionTolerance:.45}).track.poses.length>2)
// Dividing a span into sixths is not exact in floating point.
assert.deepEqual(verify(linear,{...exact,positionTolerance:1e-14,locked:[9,3,3]}).track.times,[0,3/16,9/16,1])
const tiny=structuredClone(linear)
tiny.poses[8][1]=1e-200
assert(timesOf(verify(tiny,exact).track).includes(.5))
const limited=verify(example,{...options,maxChecks:times.length})
assert.equal(limited.reason,'budget')
assert.equal(limited.checks,times.length)
assert.equal(limited.track,example)
assert.equal(verify(linear,{...exact,maxChecks:0}).checks,0)
assert.equal(verify({fps:1,poses:[linear.poses[0]]},exact).reason,'retained')
assert.equal(verify({fps:60,poses:linear.poses.slice(0,3)},loose).reason,'size')
for(const bad of [undefined,{}, {positionTolerance:1},{angleTolerance:1},{...exact,positionTolerance:-1},
 {...exact,angleTolerance:Math.PI+.01},{...exact,positionTolerance:NaN},{...exact,locked:[63]},
 {...exact,locked:[-1]},{...exact,maxChecks:160001},{...exact,maxChecks:1.5},{...exact,extra:1}]){
 assert.throws(()=>reduceRigidTrack(example,bad),/rigid reduce/)
}
assert.throws(()=>reduceRigidTrack({...example,times:times.slice().reverse()},loose),/times/)
assert.throws(()=>reduceRigidTrack({fps:60,poses:Array(10001)},loose),/10000/)
console.log('✓ Rigid track playback, contact locks, spin direction, exact tolerances and budget')
