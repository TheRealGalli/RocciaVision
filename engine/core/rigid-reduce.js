// Optional, single-track reduction in model units and radians. No scene
// dependencies. Verify the actual player interpolation at every source knot.
import {compileRigidPose} from './rigid-pose.js'
import {writeRigidPoseRows} from './rigid-pose-buffer.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid reduce: '+message)}
const limit=160000

// Vector and scalar of q(end) * inverse(q(start)), in the common model
// frame. compileRigidPose already chose the signs of adjacent rotations.
function delta(data,start,end){
 const i=7*start+3,j=7*end+3
 const x=data[i],y=data[i+1],z=data[i+2],w=data[i+3]
 const a=data[j],b=data[j+1],c=data[j+2],d=data[j+3]
 return [w*a-x*d+(y*c-z*b),w*b-y*d+(z*a-x*c),w*c-z*d+(x*b-y*a),w*d+x*a+y*b+z*c]
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
function safeArc(data,start,end){
 if(end===start+1)return true
 const arc=delta(data,start,end)
 let travel=0,previous
 for(let i=start;i<end;i++){
   const step=delta(data,i,i+1),s=Math.hypot(step[0],step[1],step[2])
   if(!s)continue
   travel+=2*Math.atan2(s,step[3])
   // Never replace a half-turn, a reversal or an opposing spin by a
   // shortest arc, even under a deliberately loose angular tolerance.
   if(travel>=Math.PI-1e-12||dot(arc,step)<=0||previous&&dot(previous,step)<0)return false
   previous=step
 }
 return true
}

// Bound both the translation column and the transformed rest centre.
// The Frobenius distance between rotations is 2 sqrt(2) sin(angle/2).
const apply=(row,p)=>row[0]*p[0]+row[1]*p[1]+row[2]*p[2]+row[3]
function error(a,b,centre,arms,k){
 let position=0,rotation=0,physical=0
 const shift=Math.hypot(a[0][3]-b[0][3],a[1][3]-b[1][3],a[2][3]-b[2][3])
 for(let i=0;i<3;i++){
   const delta=apply(a[i],centre)-apply(b[i],centre)
   position=Math.hypot(position,delta)
   if(arms)physical=Math.hypot(physical,delta+(a[i][0]-b[i][0])*arms[k]+
     (a[i][1]-b[i][1])*arms[k+1]+(a[i][2]-b[i][2])*arms[k+2])
   rotation=Math.hypot(rotation,a[i][0]-b[i][0],a[i][1]-b[i][1],a[i][2]-b[i][2])
 }
 return [Math.max(shift,position,physical),2*Math.asin(Math.min(1,rotation/Math.sqrt(8)))]
}

export function reductionOptions(options,allowLocked=false){
 check(options&&typeof options==='object'&&!Array.isArray(options),'expected tolerances')
 for(const key of Object.keys(options))check(['positionTolerance','angleTolerance','maxChecks'].includes(key)||allowLocked&&key==='locked','unknown option '+key)
 const {positionTolerance,angleTolerance,locked=[],maxChecks=limit}=options
 check(Number.isFinite(positionTolerance)&&positionTolerance>=0,'invalid positionTolerance')
 check(Number.isFinite(angleTolerance)&&angleTolerance>=0&&angleTolerance<=Math.PI,'angleTolerance must be 0..pi radians')
 check(Number.isSafeInteger(maxChecks)&&maxChecks>=0&&maxChecks<=limit,'maxChecks must be 0..'+limit)
 return {positionTolerance,angleTolerance,maxChecks,...(allowLocked?{locked}:{})}
}

export function reduceRigidTrack(track,options){
 const {positionTolerance,angleTolerance,locked,maxChecks}=reductionOptions(options,true)
 check(Array.isArray(track?.poses)&&track.poses.length<=10000,'expected a player track of up to 10000 poses')
 const original=compileRigidPose(track,'reduce'),{at,fps,data}=original,n=track.poses.length
 check(Array.isArray(locked)&&locked.length<=n,'expected locked sample indices')
 const pinned=new Uint8Array(n)
 pinned[0]=pinned[n-1]=1
 for(const i of locked){
   check(Number.isSafeInteger(i)&&i>=0&&i<n,'invalid locked sample index')
   pinned[i]=1
 }
 const time=i=>original.times?original.times[i]:i/fps
 let pivot=0
 for(let i=0;pivot<(track.pivots?.length??0)&&i<n;i++){
   if(time(i)===track.pivots[pivot][0]){pinned[i]=1;pivot++}
 }
 const aRows=[[],[],[]],bRows=[[],[],[]]
 let checks=0
 // Validated tracks consist only of ASCII keys and numeric arrays.
 const beforeBytes=JSON.stringify(track).length
 const unchanged=reason=>({track,reason,checks,beforeBytes,afterBytes:beforeBytes,maxPosition:0,maxAngle:0})
 if(time(n-1)>900)return unchanged('duration')
 let indices=[]
 for(let i=0;i<n;i++)if(pinned[i])indices.push(i)
 // Split unsuccessful intervals in half. At most ceil(log2(n-1))
 // rounds are needed. Never return an unchecked partial approximation.
 while(indices.length<n){
   if(checks+n>maxChecks)return unchanged('budget')
   const reduced={...track,poses:indices.map(i=>track.poses[i].slice()),times:indices.map(time)}
   const afterBytes=JSON.stringify(reduced).length
   if(afterBytes>=beforeBytes)return unchanged('size')
   const playback=compileRigidPose(reduced,'reduced')
   const next=[0]
   let maxPosition=0,maxAngle=0
   let i=0
   for(let j=1;j<indices.length;j++){
     const left=indices[j-1],right=indices[j]
     let split=!safeArc(data,left,right)
     for(;i<=right;i++){
       const t=at+time(i)
       const [p,a]=error(writeRigidPoseRows(original,t,aRows),writeRigidPoseRows(playback,t,bRows),data,original.arms,9*Math.min(i,n-2))
       checks++
       if(!Number.isFinite(p)||!Number.isFinite(a))return unchanged('numeric')
       maxPosition=Math.max(maxPosition,p)
       maxAngle=Math.max(maxAngle,a)
       if(p>positionTolerance||a>angleTolerance){
         // Large start offsets can round a retained time to a neighbour.
         if(i===left||i===right)return unchanged('precision')
         split=true
       }
     }
     if(split)next.push((left+right)>>1)
     next.push(right)
   }
   if(next.length===indices.length)return {track:reduced,reason:'reduced',checks,beforeBytes,afterBytes,maxPosition,maxAngle}
   indices=next
 }
 return unchanged('retained')
}
