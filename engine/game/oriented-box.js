// Optional local axes describe a box already rotated in the rest cloud.
// The world moves the anchor and bounds it by a sphere. These axes and
// lengths describe the narrow phase.
import {slab,coverTime} from './collision-box.js'

const {abs,hypot,max}=Math
const positive=v=>Number.isFinite(v)&&v>0
const identity=[1,0,0,0,1,0,0,0,1]
const axisTolerance=1e-6

// Each row is a direction in model space, in halfSize order. Remove only
// rounding noise from a recognised frame. Never repair skew or reflection.
function restAxes(rows){
  const invalid=()=>{throw RangeError('world: box axes must be right-handed orthonormal XYZ vectors')}
  if(!Array.isArray(rows)||rows.length!==3)invalid()
  for(const v of rows){
    if(!Array.isArray(v)||v.length!==3||!Number.isFinite(v[0])||!Number.isFinite(v[1])||
      !Number.isFinite(v[2])||abs(hypot(...v)-1)>axisTolerance)invalid()
  }
  const [x,y,z]=rows
  const dot=(u,v)=>u[0]*v[0]+u[1]*v[1]+u[2]*v[2]
  if(max(abs(dot(x,y)),abs(dot(y,z)),abs(dot(z,x)))>axisTolerance)invalid()
  const unit=v=>{
    const length=hypot(...v)
    return v.map(t=>t/length)
  }
  const a=unit(x),d=dot(a,y),b=unit(y.map((v,k)=>v-d*a[k]))
  const c=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
  if(dot(c,z)<=0)invalid()
  return [...a,...b,...c]
}
// Query buffers stay outside observable physical state and replay snapshots.
const buffers=new WeakMap()
function scratch(g){
  let row=buffers.get(g)
  if(!row){
    row={p:[0,0,0],d:[0,0,0]}
    buffers.set(g,row)
  }
  return row
}

export function createOrientedBox(spec,scale){
  const h=spec?.halfSize
  if(!spec||typeof spec!=='object'||Array.isArray(spec)||Object.keys(spec).some(k=>k!=='axes'&&k!=='halfSize')||
    !Object.hasOwn(spec,'halfSize')||!Array.isArray(h)||h.length!==3||!positive(scale)||
    !positive(h[0])||!positive(h[1])||!positive(h[2])||!positive(hypot(...h)*scale))
    throw RangeError('world: box needs positive halfSize XYZ')
  const rest=h.map(x=>x*scale)
  if(!rest.every(positive))throw RangeError('world: box halfSize out of range')
  const halfSize=rest.slice(),local=spec.axes===undefined?undefined:restAxes(spec.axes)
  return {kind:'box',rest,halfSize,max:halfSize,min:rest.map(x=>-x),local,
    axes:(local??identity).slice()}
}

// The columns of the rig's affine transform carry the local axes. Store
// their unit directions as rows of the inverse rotation for fast projection.
// Nonuniform scaling is valid only while these three axes stay orthogonal.
export function updateOrientedBox(g,rig,id,c,s){
  const slot=rig?rig.index(id):-1
  const a=g.axes,h=g.halfSize,local=g.local
  if(slot<0){
    if(local){
      for(let j=0;j<9;j+=3){
        const x=local[j],z=local[j+2]
        a[j]=c*x-s*z;a[j+1]=local[j+1];a[j+2]=s*x+c*z
      }
    }else{
      a[0]=c;a[1]=0;a[2]=s
      a[3]=0;a[4]=1;a[5]=0
      a[6]=-s;a[7]=0;a[8]=c
    }
    for(let k=0;k<3;k++){h[k]=g.rest[k];g.min[k]=-h[k]}
    return
  }
  const tmp=scratch(g),length=tmp.p
  let m=rig.matrices,offset=slot*12
  if(local){
    // Replace each column by M * local[k] before checking for shear.
    // Exclude the translation, already applied to the anchor by the rig.
    const basis=tmp.basis??=new Float64Array(12)
    for(let i=0;i<12;i+=4){
      const x=m[offset+i],y=m[offset+i+1],z=m[offset+i+2]
      for(let k=0;k<3;k++){
        const j=3*k
        basis[i+k]=x*local[j]+y*local[j+1]+z*local[j+2]
      }
    }
    m=basis
    offset=0
  }
  // Validate all columns before committing. Allow rounding of the 3x4
  // Float32 matrices shared with the renderer.
  for(let k=0;k<3;k++){
    const i=offset+k,x=m[i],y=m[i+4],z=m[i+8]
    length[k]=hypot(x,y,z)
    if(!positive(g.rest[k]*length[k]))throw RangeError('world: degenerate box transform')
    for(let l=0;l<k;l++){
      const n=offset+l
      if(abs(x*m[n]+y*m[n+4]+z*m[n+8])>axisTolerance*length[k]*length[l])
        throw RangeError('world: box axes must remain orthogonal (shear)')
    }
  }
  for(let k=0;k<3;k++){
    const i=offset+k,j=3*k
    const x=m[i],y=m[i+4],z=m[i+8]
    a[j]=(c*x-s*z)/length[k]
    a[j+1]=y/length[k]
    a[j+2]=(s*x+c*z)/length[k]
    h[k]=g.rest[k]*length[k]
    g.min[k]=-h[k]
  }
}

// Sweep in the target frame. The anchor translates over the shot's fraction
// of the tick. Orientation and extents are sampled at the current pose.
export function orientedBoxTime(shot,limit,shape){
  const end=shape.center,start=shape.previousCenter??end
  const g=shape.geometry,{p,d}=scratch(g),a=g.axes
  const {position:q,delta:v,from,span,radius}=shot
  const mx=end[0]-start[0],my=end[1]-start[1],mz=end[2]-start[2]
  const x=q[0]-end[0]+mx*(1-from),y=q[1]-end[1]+my*(1-from),z=q[2]-end[2]+mz*(1-from)
  const dx=v[0]-mx*span,dy=v[1]-my*span,dz=v[2]-mz*span
  for(let k=0;k<3;k++){
    const i=3*k
    p[k]=a[i]*x+a[i+1]*y+a[i+2]*z
    d[k]=a[i]*dx+a[i+1]*dy+a[i+2]*dz
  }
  const entry=slab(p,d,g,radius,limit)
  const t=coverTime(p,d,g,radius,entry,limit)
  if(t!==Infinity)return t
  // At a tangent a few ulps lost in projection can reject the whole
  // segment. Keep exact entry times for ordinary and equal-time contacts.
  const pad=16*Number.EPSILON*max(abs(x),abs(y),abs(z),radius,g.max[0],g.max[1],g.max[2],
    abs(q[0]),abs(q[1]),abs(q[2]),abs(end[0]),abs(end[1]),abs(end[2]))
  const retry=slab(p,d,g,radius+pad,limit)
  return radius===0?retry:coverTime(p,d,g,radius+pad,retry,limit)
}

// The caller has advanced the projectile centre to shot.best. The closest
// point yields face, edge and corner normals for a finite projectile. For
// an initial overlap or ray use the nearest face, X before Y before Z.
export function orientedBoxNormal(shot,shape,out){
  const end=shape.center,start=shape.previousCenter??end
  const {axes:a,halfSize:h}=shape.geometry,{p}=scratch(shape.geometry)
  const u=1-shot.from-shot.span*shot.best,q=shot.position
  const x=q[0]-end[0]+(end[0]-start[0])*u
  const y=q[1]-end[1]+(end[1]-start[1])*u
  const z=q[2]-end[2]+(end[2]-start[2])*u
  let nearest=Infinity,face=0,sign=1
  for(let k=0;k<3;k++){
    const i=k*3,w=a[i]*x+a[i+1]*y+a[i+2]*z
    const gap=h[k]-abs(w)
    if(gap<nearest){nearest=gap;face=k;sign=w<0?-1:1}
    p[k]=gap<0?(w<0?gap:-gap):0
  }
  if(shot.radius===0||nearest>=0){p.fill(0);p[face]=sign}
  for(let k=0;k<3;k++)out[k]=a[k]*p[0]+a[k+3]*p[1]+a[k+6]*p[2]
  const len=hypot(out[0],out[1],out[2])
  for(let k=0;k<3;k++)out[k]/=len
  return out
}
