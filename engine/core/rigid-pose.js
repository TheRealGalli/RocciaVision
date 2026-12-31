import {writeRigidPoseRows} from './rigid-pose-buffer.js'

// Rotate the rest arm by the relative quaternion of one sample.
function rotateArm(data,j,out,k,X,Y,Z){
  const x=data[j+3],y=data[j+4],z=data[j+5],w=data[j+6]
  const r=2/(x*x+y*y+z*z+w*w)
  const u=r*(y*Z-z*Y),v=r*(z*X-x*Z),s=r*(x*Y-y*X)
  out[k]=X+w*u+y*s-z*v
  out[k+1]=Y+w*v+z*u-x*s
  out[k+2]=Z+w*s+x*v-y*u
}

// Per interval store the rest arm and its two endpoint rotations. A change
// takes effect on the outgoing interval only, including for reverse seeks.
function compileArms({data,times,fps},pivots,fail){
  if(!Array.isArray(pivots)||!pivots.length||pivots.length>31)fail('expected 1..31 pivots')
  const last=data.length/7-1,time=i=>times?times[i]:i/fps
  const arms=new Float64Array(9*last)
  let i=0
  for(let n=0;n<pivots.length;n++){
    const entry=pivots[n]
    if(!Array.isArray(entry)||entry.length!==4||Array.from(entry).some(x=>!Number.isFinite(x)||Math.abs(x)>1e8))
      fail('pivots need finite time and XYZ within ±1e8')
    const [t,X,Y,Z]=entry
    if(!n)while(i<last&&time(i)<t)i++
    if(i>=last||t!==time(i))fail('pivots must be ordered at distinct non-final pose times')
    const end=n+1<pivots.length?pivots[n+1]?.[0]:Infinity
    if(!(end>t))fail('pivots must be ordered at distinct non-final pose times')
    for(;i<last&&time(i)<end;i++){
      const k=9*i
      arms[k]=X;arms[k+1]=Y;arms[k+2]=Z
      rotateArm(data,7*i,arms,k+3,X,Y,Z)
      rotateArm(data,7*i+7,arms,k+6,X,Y,Z)
    }
  }
  return arms
}

// Absolute centres and XYZW orientations in model coordinates. A point starts
// in the first pose. Store only its relative rotation q(t) * inverse(q(0)),
// so arbitrary imported orientations need no Euler conversion at playback.
export function compileRigidPose(spec,where,cache){
  const fail=reason=>{throw Error(where+'.rigid: '+reason)}
  if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('expected {at,fps,poses}')
  // The cache belongs to one stage. Camera cuts can use the same immutable
  // track without copying its entire sample buffer for every shot.
  const cached=cache?.get(spec)
  if(cached)return cached
  for(const key of Object.keys(spec))if(!['at','fps','poses','times','pivots'].includes(key))fail('unknown field '+key)
  const {at=0,fps,poses,times}=spec
  if(!Number.isFinite(at)||at<0||at>900)fail('at must be 0..900 video seconds')
  if(!Number.isFinite(fps)||fps<1||fps>480)fail('fps must be 1..480')
  if(!Array.isArray(poses)||!poses.length||poses.length>432001)fail('expected 1..432001 poses')

  if(times!==undefined&&(!Array.isArray(times)||times.length!==poses.length||times[0]!==0||
    Array.from(times).some((t,i)=>!Number.isFinite(t)||t>900||i&&t<=times[i-1])))
    fail('times must start at zero and increase with each pose')
  const data=new Float64Array(7*poses.length)
  let a,b,c,d
  for(let i=0;i<poses.length;i++){
    const pose=poses[i],j=i*7
    if(!Array.isArray(pose)||pose.length!==7)fail('poses['+i+'] needs XYZ and quaternion XYZW')
    for(let k=0;k<7;k++)if(!Number.isFinite(pose[k])||Math.abs(pose[k])>1e8)
      fail('poses['+i+'] needs finite components within ±1e8')
    data[j]=pose[0];data[j+1]=pose[1];data[j+2]=pose[2]
    const x=pose[3],y=pose[4],z=pose[5],w=pose[6],n=Math.hypot(x,y,z,w)
    if(n<1e-14)fail('poses['+i+'] has a zero quaternion')
    if(!i){
      a=x/n;b=y/n;c=z/n;d=w/n
      data[6]=1
      continue
    }
    const u=d*x-a*w-c*y+b*z,v=d*y-b*w-a*z+c*x,s=d*z-c*w-b*x+a*y,t=d*w+a*x+b*y+c*z
    // Adjacent quaternions on the same hemisphere give the shorter arc.
    const sign=u*data[j-4]+v*data[j-3]+s*data[j-2]+t*data[j-1]<0?-1:1
    data[j+3]=sign*u/n;data[j+4]=sign*v/n;data[j+5]=sign*s/n;data[j+6]=sign*t/n
  }
  const track={at,fps,data,...(times?{times:Float64Array.from(times)}:{})}
  if(spec.pivots!==undefined)track.arms=compileArms(track,spec.pivots,fail)
  cache?.set(spec,track)
  return track
}

// Compatibility API for clients that own the returned matrix.
export function rigidPoseMatrix(track,time){
  return writeRigidPoseRows(track,time,[[],[],[]])
}
