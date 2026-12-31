// One uniform similarity transform per instance. Coordinates and angles follow
// draw.js. A local point at the origin maps to instance.position in metres.
// Velocities and accelerations describe vectors at a frozen pose. Motion of
// the reference frame itself (e.g. a moving platform) is a separate effect.
const origin=[0,0,0]
const xyz=()=>[0,0,0]
function finite(value,name){
  if(!Number.isFinite(value)||Math.abs(value)>1e30)throw RangeError('units: invalid '+name)
  return value
}
function nonnegative(value,name){
  if(finite(value,name)<0)throw RangeError('units: negative '+name)
  return value
}
function vector(v,name){
  if(v?.length!==3)throw TypeError('units: expected XYZ for '+name)
  finite(v[0],name)
  finite(v[1],name)
  finite(v[2],name)
  return v
}
function write(out,x,y,z){
  if(out?.length!==3||!(Array.isArray(out)||out instanceof Float32Array||out instanceof Float64Array))
    throw TypeError('units: expected three floating point outputs')
  finite(x,'output')
  finite(y,'output')
  finite(z,'output')
  out[0]=x
  out[1]=y
  out[2]=z
  return out
}

/**
 * createUnits({scale,position,yaw,pitch,roll}) snapshots a renderer instance.
 * Scale is metres per native unit, default 1. Position defaults to the world
 * origin, angles to zero radians. +Y is up, positive yaw turns -Z toward +X.
 * set(instance) replaces the whole pose and reuses both converter objects.
 *
 * toWorld and toLocal are inverses. point includes translation. vector,
 * velocity and acceleration scale and rotate, with time always in seconds.
 * direction only rotates (also appropriate for normals). sphere transforms
 * center and radius. length converts nonnegative magnitudes, including speed
 * and acceleration. gravity(g) returns a vector from [0,-g,0] in the source
 * frame. Vision's scalar breakGravity alone cannot encode a tilted vector.
 * Reuse the optional last argument as output, including in-place conversion.
 */
export function createUnits(instance={}){
  const axes=new Float64Array(9)
  let scale,inv,tx,ty,tz
  function set(s){
    if(!s||typeof s!=='object'||Array.isArray(s))throw TypeError('units: expected instance')
    const next=finite(s.scale??1,'scale')
    if(next<1e-30)throw RangeError('units: invalid scale')
    const pos=vector(s.position??origin,'position')
    const yaw=finite(s.yaw??0,'yaw'),pitch=finite(s.pitch??0,'pitch'),roll=finite(s.roll??0,'roll')
    const x=Math.cos(yaw),z=Math.sin(yaw),p=Math.sin(pitch),q=Math.cos(pitch),c=Math.cos(roll),r=Math.sin(roll)
    // Columns are the right, up and back vectors packed in draw.js.
    axes[0]=x*c-z*p*r; axes[1]=q*r; axes[2]=z*c+x*p*r
    axes[3]=-x*r-z*p*c; axes[4]=q*c; axes[5]=-z*r+x*p*c
    axes[6]=-z*q; axes[7]=-p; axes[8]=x*q
    tx=pos[0]; ty=pos[1]; tz=pos[2]
    scale=next
    inv=1/next
    return units
  }
  function converter(inverse){
    function transform(x,y,z,factor,point,out){
      const a=axes
      if(inverse){
        if(point){x-=tx; y-=ty; z-=tz}
        return write(out,
          (x*a[0]+y*a[1]+z*a[2])*factor,
          (x*a[3]+y*a[4]+z*a[5])*factor,
          (x*a[6]+y*a[7]+z*a[8])*factor)
      }
      return write(out,
        (x*a[0]+y*a[3]+z*a[6])*factor+(point?tx:0),
        (x*a[1]+y*a[4]+z*a[7])*factor+(point?ty:0),
        (x*a[2]+y*a[5]+z*a[8])*factor+(point?tz:0))
    }
    function point(v,out=xyz()){
      vector(v,'point')
      return transform(v[0],v[1],v[2],inverse?inv:scale,true,out)
    }
    function displacement(v,out=xyz()){
      vector(v,'vector')
      return transform(v[0],v[1],v[2],inverse?inv:scale,false,out)
    }
    function direction(v,out=xyz()){
      vector(v,'direction')
      return transform(v[0],v[1],v[2],1,false,out)
    }
    function length(value){
      return finite(nonnegative(value,'magnitude')*(inverse?inv:scale),'output')
    }
    function gravity(g,out=xyz()){
      return transform(0,-nonnegative(g,'gravity'),0,inverse?inv:scale,false,out)
    }
    function sphere(s,out={}){
      const radius=length(s?.radius)
      const center=point(s.center,out.center)
      out.center=center
      out.radius=radius
      return out
    }
    return {point,direction,vector:displacement,velocity:displacement,acceleration:displacement,length,gravity,sphere}
  }
  const units={get scale(){return scale},set,toWorld:converter(false),toLocal:converter(true)}
  return set(instance)
}
