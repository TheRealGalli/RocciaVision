// Snapshot of a normalized solids scene. Keep the world frame, including
// surfaces hidden in the assembly, so each part can later move on its own.
import path from 'node:path'
import {writeParticleRows} from '../particle-pack.js'

const {PI, sin, cos, sqrt, abs, max, hypot} = Math
const tau = 2*PI
function check(value, message) {
  if (!value) throw new RangeError('solids cloud: ' + message)
}

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) >>> 0
    let x = Math.imul(seed ^ seed >>> 15, seed | 1)
    x ^= x + Math.imul(x ^ x >>> 7, x | 61)
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
}

// Quadrature is only used to divide the budget among parts. The points
// themselves use the exact Jacobian by rejection. Midpoint on an octant,
// with the polar axis chosen to avoid the smallest cross-product at a pole.
const octant = Array.from({length:48}, (_,i) => {
  const phi = (i+.5)*PI/(2*48)
  return [sin(phi), cos(phi)]
})
function ellipsoidArea(a,b,c) {
  if (a===b && b===c) return 4*PI*a*a
  const [u,v,w] = [a*b,b*c,a*c].sort((x,y)=>x-y)
  let sum = 0
  for(const [s,t] of octant) {
    const k = (u*s)**2 + (v*t)**2
    for(const [p,q] of octant) sum += p*sqrt(p*p*k + (w*q)**2)
  }
  return 8*sum*(PI/(2*octant.length))**2
}
function ellipseLength(a,c) {
  if (a===c) return tau*a
  let sum = 0
  for(const [s,t] of octant) sum += hypot(a*s,c*t)
  return tau*sum/octant.length
}

function put(out,x,y,z,nx,ny,nz) {
  out[0]=x; out[1]=y; out[2]=z
  out[3]=nx; out[4]=ny; out[5]=nz
}
function sphere(a,b,c) {
  const cap = max(a*b,b*c,a*c)
  return {area:ellipsoidArea(a,b,c), sample(out,rng) {
    // Stretch a point on a unit sphere. The magnitude of the transformed
    // area normal (cofactor matrix) gives both its weight and its direction.
    for(let i=0;i<96;i++) {
      const t = tau*rng(), y = 2*rng()-1, h = sqrt(1-y*y)
      const x = h*cos(t), z = h*sin(t)
      const u = x*b*c, v = y*a*c, w = z*a*b, len = hypot(u,v,w)
      if (rng()*cap >= len) continue
      put(out,a*x,b*y,c*z,u/len,v/len,w/len)
      return
    }
    throw Error('solids cloud: ellipsoid sample budget exhausted')
  }}
}
function cylinder(a,b,c) {
  const caps=tau*a*c, area=caps+2*b*ellipseLength(a,c)
  return {area, sample(out,rng) {
    if(rng()*area < caps) {
      const sign=rng()<.5?-1:1, u=sqrt(rng()), t=tau*rng()
      put(out,a*u*cos(t),sign*b,c*u*sin(t),0,sign,0)
      return
    }
    for(let i=0;i<96;i++) {
      const t=tau*rng(), x=cos(t), z=sin(t), arc=hypot(a*z,c*x)
      if(rng()*max(a,c) >= arc) continue
      put(out,a*x,b*(2*rng()-1),c*z,c*x/arc,0,a*z/arc)
      return
    }
    throw Error('solids cloud: cylinder sample budget exhausted')
  }}
}
function torus(R,r) {
  return {area:tau*tau*R*r, sample(out,rng) {
    for(let i=0;i<96;i++) {
      const phi=tau*rng(), radial=cos(phi), radius=R+r*radial
      if(rng()*(R+r) >= radius) continue
      const t=tau*rng(), x=cos(t), z=sin(t)
      put(out,radius*x,r*sin(phi),radius*z,radial*x,sin(phi),radial*z)
      return
    }
    throw Error('solids cloud: torus sample budget exhausted')
  }}
}

// Minkowski sum of a sharp core and a ball. A line core gives a capsule;
// a single point gives a sphere. Each axial strip covers four quarter tubes.
function rounded(core,r) {
  const [x,y,z]=core
  const faces=[8*y*z,8*z*x,8*x*y]
  const flat=faces[0]+faces[1]+faces[2]
  const strip=2*tau*r, edges=strip*(x+y+z), area=flat+edges+2*tau*r*r
  return {area, sample(out,rng) {
    const q=rng()*area
    if(q<flat) {
      const i=q<faces[0]?0:q<faces[0]+faces[1]?1:2
      const sign=rng()<.5?-1:1
      for(let j=0;j<3;j++) {
        out[j]=j===i?sign*(core[j]+r):(2*rng()-1)*core[j]
        out[j+3]=j===i?sign:0
      }
      return
    }
    const t=tau*rng()
    if(q<flat+edges) {
      const offset=(q-flat)/strip
      const i=offset<x?0:offset<x+y?1:2
      out[3+i]=0; out[3+(i+1)%3]=cos(t); out[3+(i+2)%3]=sin(t)
      for(let j=0;j<3;j++) {
        const n=out[j+3]
        out[j]=i===j?(2*rng()-1)*core[j]:(n<0?-core[j]:core[j])+r*n
      }
      return
    }
    const v=2*rng()-1, h=sqrt(1-v*v)
    out[3]=h*cos(t); out[4]=v; out[5]=h*sin(t)
    for(let j=0;j<3;j++) out[j]=(out[j+3]<0?-core[j]:core[j])+r*out[j+3]
  }}
}

function vector(v) {
  return Array.isArray(v) && v.length===3 && Number.isFinite(v[0]) &&
    Number.isFinite(v[1]) && Number.isFinite(v[2])
}
function prepare(object,materials) {
  const {shape,size,rotation=[0,0,0],center,round=0,material}=object
  check(vector(size) && size.every(x=>x>0 && x<=3600), 'invalid size')
  check(vector(rotation) && vector(center), 'invalid transform')
  const [a,b,c]=size.map(v=>v/2)
  check(Number.isFinite(round) && round>=0 && round<=Math.min(a,b,c), 'invalid bevel')
  let surface
  switch(shape) {
    case 'box': surface=rounded([a-round,b-round,c-round],round); break
    case 'sphere': surface=sphere(a,b,c); break
    case 'cylinder': surface=cylinder(a,b,c); break
    case 'capsule':
      check(a===c && b>=a,'invalid capsule')
      surface=rounded([0,b-a,0],a); break
    case 'torus':
      check(a===c && a>2*b,'invalid torus')
      surface=torus(a-b,b); break
    default: throw Error('solids cloud: invalid shape')
  }
  check(surface.area>0 && Number.isFinite(surface.area),'invalid surface area')
  const [x,y,z]=rotation.map(v=>(v%360)*(PI/180))
  const sx=sin(x), sy=sin(y), sz=sin(z), cx=cos(x), cy=cos(y), cz=cos(z)
  const m=[cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx,
    sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx,-sy,cy*sx,cy*cx]
  // Exact axis extents catch even an unsampled sliver outside RVP bounds.
  for(let i=0;i<3;i++) {
    const u=abs(m[i*3]), v=abs(m[i*3+1]), w=abs(m[i*3+2])
    const r=shape==='capsule'?a:round
    const extent=shape==='sphere'?hypot(a*u,b*v,c*w):
      shape==='cylinder'?hypot(a*u,c*w)+b*v:
      shape==='torus'?(a-b)*hypot(u,w)+b:(a-r)*u+(b-r)*v+(c-r)*w+r
    check(abs(center[i])+extent<=900+1e-10,'surface exceeds RVP coordinates ±900')
  }
  check(materials && Object.hasOwn(materials,material), 'missing material')
  const {color,metalness}=materials[material]
  check(typeof color==='string' && /^#[0-9a-f]{6}$/i.test(color) &&
    Number.isFinite(metalness) && metalness>=0 && metalness<=1,'invalid material')
  const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255)
  return {...surface,center,m,metalness,rgb}
}

export function sampleSolids(scene,count,seed=1) {
  check(Number.isInteger(count) && count>=100 && count<=1_000_000,'expected 100..1000000 points')
  check(Number.isInteger(seed) && seed>=0 && seed<=0xffffffff,'expected uint32 seed')
  check(Array.isArray(scene?.objects) && scene.objects.length && scene.objects.length<=512 &&
    scene.objects.length<=count,'expected 1..512 solids and at least one point per solid')
  const parts=[], ids=new Set()
  let total=0
  for(const obj of scene.objects) {
    check(typeof obj?.id==='string' && obj.id.length>0 && !ids.has(obj.id),'invalid or duplicate ID')
    ids.add(obj.id)
    const p=prepare(obj,scene.materials)
    total+=p.area
    p.end=total
    parts.push(p)
  }
  const rng=random(seed), row=new Float64Array(6), rows=new Float32Array(count*12)
  // Reserve one row per part, then walk a low-discrepancy sequence through
  // cumulative surface area. All smaller LODs are exact prefixes.
  let phase=rng()
  for(let i=0;i<count;i++) {
    let index=i
    if(i>=parts.length) {
      phase=(phase+0.6180339887498949)%1
      const target=phase*total
      let lo=0, hi=parts.length-1
      while(lo<hi) {
        const mid=(lo+hi)>>1
        if(parts[mid].end<=target) lo=mid+1
        else hi=mid
      }
      index=lo
    }
    const p=parts[index], m=p.m, j=i*12
    p.sample(row,rng)
    for(let k=0;k<3;k++) {
      const o=k*3
      rows[j+k]=p.center[k]+m[o]*row[0]+m[o+1]*row[1]+m[o+2]*row[2]
      rows[j+4+k]=m[o]*row[3]+m[o+1]*row[4]+m[o+2]*row[5]
    }
    rows[j+3]=1
    rows[j+7]=p.metalness
    rows[j+8]=p.rgb[0]; rows[j+9]=p.rgb[1]; rows[j+10]=p.rgb[2]
    rows[j+11]=index+1
  }
  return rows
}

// Internal only. The caller creates a private temporary directory and owns
// the destination. Never derive paths from scene data or public arguments.
export async function saveCloud(scene,count,file) {
  check(typeof file==='string' && path.isAbsolute(file) && path.normalize(file)===file &&
    path.extname(file).toLowerCase()==='.rvp' && !/[\\\0]/.test(file),'expected absolute temporary .rvp path')
  const rows=sampleSolids(scene,count,scene.seed)
  const meta=writeParticleRows(path.dirname(file),path.basename(file),rows,{storage:'exact'})
  return {...meta,partIds:scene.objects.map(o=>o.id)}
}
