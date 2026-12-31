// CPU playback into caller-owned storage. Input is a compileRigidPose track.
// Seek from the absolute time, including on reverse cuts and off-grid contacts.
function sampleIndex(times,t){
 if(t<=0)return 0
 let lo=0,hi=times.length-1
 if(t>=times[hi])return hi
 while(hi-lo>1){
   const mid=(lo+hi)>>1
   if(t<times[mid])hi=mid
   else lo=mid
 }
 return lo+(t-times[lo])/(times[hi]-times[lo])
}

function clockIndex(times,t,shared){
 if(!shared)return sampleIndex(times,t)
 if(shared.time!==t){
   shared.index=sampleIndex(times,t)
   shared.time=t
 }
 return shared.index
}

function row(out,start,x,y,z,center,data,arms,k,axis,f){
 // Interpolate the actual mass centre linearly. Remove the rotated rest
 // arm to recover the shared reference. At knots the correction is zero.
 if(arms&&f)center+=(1-f)*arms[k+3+axis]+f*arms[k+6+axis]-
   (x*arms[k]+y*arms[k+1]+z*arms[k+2])
 // Use unrounded coefficients for translation even with a Float32 target.
 out[start]=x
 out[start+1]=y
 out[start+2]=z
 out[start+3]=center-(x*data[0]+y*data[1]+z*data[2])
}

// For a flat buffer all three references are identical, stride four.
// For stage rows they are distinct, each addressed from column zero.
function evaluate({at,fps,data,times,sharedClock,arms},time,X,Y,Z,base,stride){
 const last=data.length/7-1,pos=times?clockIndex(times,time-at,sharedClock):Math.max(0,Math.min(last,(time-at)*fps))
 const i=Math.floor(pos),j=7*i,k=7*Math.min(last,i+1),f=pos-i
 const dot=data[j+3]*data[k+3]+data[j+4]*data[k+4]+data[j+5]*data[k+5]+data[j+6]*data[k+6]
 let a=1-f,b=f
 if(dot<.9995){
   const theta=Math.acos(dot),s=Math.sin(theta)
   a=Math.sin((1-f)*theta)/s
   b=Math.sin(f*theta)/s
 }
 const x=a*data[j+3]+b*data[k+3],y=a*data[j+4]+b*data[k+4]
 const z=a*data[j+5]+b*data[k+5],w=a*data[j+6]+b*data[k+6]
 const r=2/(x*x+y*y+z*z+w*w)
 row(X,base,1-r*(y*y+z*z),r*(x*y-z*w),r*(x*z+y*w),(1-f)*data[j]+f*data[k],data,arms,9*i,0,f)
 row(Y,base+stride,r*(x*y+z*w),1-r*(x*x+z*z),r*(y*z-x*w),(1-f)*data[j+1]+f*data[k+1],data,arms,9*i,1,f)
 row(Z,base+2*stride,r*(x*z-y*w),r*(y*z+x*w),1-r*(x*x+y*y),(1-f)*data[j+2]+f*data[k+2],data,arms,9*i,2,f)
}

export function writeRigidPoseInto(track,time,out,offset=0){
 if(!(out instanceof Float64Array||out instanceof Float32Array)||
    !Number.isSafeInteger(offset)||offset<0||offset+12>out.length||
    out.buffer===track.data.buffer||out.buffer===track.times?.buffer||out.buffer===track.arms?.buffer)
   throw Error('rigid pose: invalid matrix buffer')
 evaluate(track,time,out,out,out,offset,4)
 return out
}

export function writeRigidPoseRows(track,time,rows,first=0){
 if(!Number.isSafeInteger(first)||first<0||!Array.isArray(rows)||first+3>rows.length)
   throw Error('rigid pose: invalid row range')
 const x=rows[first],y=rows[first+1],z=rows[first+2]
 if(!Array.isArray(x)||!Array.isArray(y)||!Array.isArray(z)||x===y||x===z||y===z)
   throw Error('rigid pose: expected three distinct rows')
 evaluate(track,time,x,y,z,0,0)
 return rows
}
