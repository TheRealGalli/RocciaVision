import {pointOn} from './volume.js'
// Each sample is a point in the part's local cross-section basis.
// The material is constant per part. Coordinates are recovered once at load.
export function unpackPoints(part){
 if(part.kind===12)return unpackRelief(part)
 if(part.kind===11)return record(part)
 const [w,h]=part.samples
 if(![w,h].every(Number.isSafeInteger)||w<1||h<1||w*h>2000000)throw Error('R3D samples')
 const l=atob(part.points)
 if(l.length!==w*h)throw Error('R3D point count')
 const buf=new Float32Array(w*h*9)
 let k=0
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const u=(i+.5*(j%2))/w,t=(j+.5)/h
  const p=pointOn(part,u,t),angle=(u-.5)*Math.PI*2
  buf[k++]=p[0];buf[k++]=p[1];buf[k++]=p[2];buf[k++]=u;buf[k++]=t
  buf[k++]=Math.sin(angle);buf[k++]=0;buf[k++]=Math.cos(angle)
  buf[k++]=l.charCodeAt(j*w+i)/255
 }
 return buf
}
function record(part){
 const v=[],r=part.radius,z=part.thickness/2,mask=atob(part.label),n=part.grid[0]
 if(![r,z,n,part.tracks].every(Number.isFinite)||r<=0||r>1500||n>512||part.tracks<1||part.tracks>64)throw Error('R3D disc')
 function ring(rad,height,step,tone,face){
  const count=Math.floor(2*Math.PI*rad/step)
  for(let i=0;i<count;i++){
   const a=2*Math.PI*i/count,x=Math.cos(a),y=Math.sin(a)
   const ink=typeof tone==='function'?tone(a,i):tone
   v.push(540+rad*x,650+rad*y,height,i/count,rad/r,face?0:x,face?0:y,face,ink)
  }
 }
 for(const side of [-1,1]){
  const h=side*z
  for(let k=0;k<part.tracks;k++)for(let j=0;j<2;j++)
   ring(431-11.35*k-4.8*j,h,2.55,(a,i)=>(.24+.72*Math.abs(Math.cos(a+.73))**17+.42*Math.abs(Math.sin(a+.73))**8)*(j?.48:1)*(.89+.1*Math.sin(k*651)),side)
  for(const a of [469,465,454,449,441,163,157,part.hole])ring(a,h,2.35,(ang,i)=>a===454||a===449?(i%9<4?.81:.12):.74,side)
  for(let j=0;j<n;j+=3)for(let i=0;i<n;i+=3){
   const x=(i/n-.5)*302,y=(j/n-.5)*302,q=Math.hypot(x,y)
   if(q<part.hole||q>151)continue
   const ix=j*n+i,bit=mask.charCodeAt(ix>>3)>>(ix%8)&1
   v.push(540+side*x,650+y,h+side*2,i/n,q/r,0,0,side,bit?.99:Math.abs(q-141)<2?.52:.075)
  }
 }
 for(let k=-z;k<=z;k+=3)ring(r,k,2.35,.24,0)
 return new Float32Array(v)
}

function unpackRelief(part){
 const raw=atob(part.points),[w,h]=part.size
 if(!raw.length||raw.length%7||raw.length>7e6)throw Error('R3D relief bytes')
 const v=new Float32Array(raw.length/7*9)
 const H=Math.min(1130,910/part.aspect),W=H*part.aspect
 for(let i=0,k=0;i<raw.length;i+=7){
  const x=raw.charCodeAt(i)+256*raw.charCodeAt(i+1),y=raw.charCodeAt(i+2)+256*raw.charCodeAt(i+3),r=raw.charCodeAt(i+4),z=raw.charCodeAt(i+5)/255
  if(x+r>w||y+r>h||![1,2,4,8].includes(r))throw Error('R3D relief cell')
  const u=(x+r*.5)/w,t=(y+r*.5)/h
  // Preview depth gain is a design choice in drawing units.
  v[k++]=540+(u-.5)*W;v[k++]=605+(t-.5)*H;v[k++]=200*(z-.5)
  v[k++]=u;v[k++]=t;v[k++]=.6*Math.sqrt(r);v[k++]=0;v[k++]=1;v[k++]=z
 }
 return v
}

// Recover depth along the optical axis only when supplied with stereo calibration.
export function stereoDepthMm(data,nearByte){
 if(data.units!=='disparity-px'||!data.calibration||!Number.isInteger(nearByte)||nearByte<0||nearByte>255)throw Error('Calibrated stereo required')
 const {low,high}=data.parts[0].stats,{baselineMm,focalPx}=data.calibration
 const d=low+(high-low)*nearByte/255
 if(![d,baselineMm,focalPx].every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid stereo calibration')
 return baselineMm*focalPx/d
}
