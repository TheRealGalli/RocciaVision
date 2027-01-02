// Analytic, stateless transforms. Column vectors, metres, right-handed Y up.
const limit = 16384
const zero = [0,0,0], one = [1,1,1]
const instanceFields = ['id','mesh','material','parent','position','rotation','scale','motion','joint']
const jointFields = ['type','axis','start','end','from','to','pivot']

function field(o,key,where) {
  const d = Object.getOwnPropertyDescriptor(o,key)
  if (!d?.enumerable || d.value===undefined) throw new TypeError(where+' requires JSON data')
  return d.value
}

function record(o,allowed,where) {
  if (!o || typeof o!=='object' || ![null,Object.prototype].includes(Object.getPrototypeOf(o)))
    throw new TypeError(where+' requires an object')
  const result = Object.create(null)
  for (const key of Reflect.ownKeys(o)) {
    if (!allowed.includes(key)) throw new TypeError(where+' unknown field '+String(key).slice(0,64))
    result[key]=field(o,key,where)
  }
  return result
}

function list(a,min,max,where) {
  if (!Array.isArray(a) || a.length<min || a.length>max || Object.getPrototypeOf(a)!==Array.prototype ||
      Reflect.ownKeys(a).length!==a.length+1)
    throw new RangeError(where+' requires a dense array of length '+min+'..'+max)
}

function name(id,where) {
  if (typeof id!=='string' || id.length>64 || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(id) ||
      id==='prototype' || Object.hasOwn(Object.prototype,id)) throw new TypeError(where+' invalid ID')
  return id
}

function number(x,where,min=-1e9,max=1e9) {
  if (!Number.isFinite(x) || x<min || x>max) throw new RangeError(where+' outside '+min+'..'+max)
  return x
}

function vector(v,where,min,max) {
  list(v,3,3,where)
  const out=[]
  for (let k=0;k<3;k++) out.push(number(field(v,k,where),where,min,max))
  return out
}

const rad = a => a%360*(Math.PI/180)

// T(position) Rz Ry Rx S(scale). Keep full affine products in the hierarchy,
// since nonuniform scales and child rotations can introduce shear.
function trs(p,rotation,s) {
  const x=rad(rotation[0]),y=rad(rotation[1]),z=rad(rotation[2])
  const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z)
  const sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z)
  const [a,b,c]=s
  return [
    a*cz*cy,a*sz*cy,-a*sy,0,
    b*(cz*sy*sx-sz*cx),b*(sz*sy*sx+cz*cx),b*cy*sx,0,
    c*(cz*sy*cx+sz*sx),c*(sz*sy*cx-cz*sx),c*cy*cx,0,
    p[0],p[1],p[2],1
  ]
}

function multiply(a,b) {
  const m = new Array(16)
  for (let j=0;j<16;j+=4) {
    const x=b[j],y=b[j+1],z=b[j+2]
    for (let i=0;i<3;i++) m[j+i]=a[i]*x+a[i+4]*y+a[i+8]*z+(j===12?a[i+12]:0)
    m[j+3] = j===12 ? 1 : 0
  }
  return m
}

function progress({start,end},time,where) {
  number(start,where+'.start',0)
  number(end,where+'.end',0)
  if (end<=start) throw new RangeError(where+' requires end > start')
  return time<=start ? 0 : time>=end ? 1 : (time-start)/(end-start)
}

function drive(raw,time,where) {
  const j=record(raw,jointFields,where)
  const u=progress(j,time,where)
  const a=number(j.from,where+'.from'),b=number(j.to,where+'.to')
  const value=u===1 ? b : a+(b-a)*u
  const axis=vector(j.axis,where+'.axis')
  const length=Math.hypot(...axis)
  if (length<1e-12) throw new RangeError(where+'.axis must be nonzero')
  const [x,y,z]=axis.map(v=>v/length)
  if (j.type==='slide') {
    if (j.pivot!==undefined) throw new TypeError(where+'.pivot only applies to a hinge')
    return trs([x*value,y*value,z*value],zero,one)
  }
  if (j.type!=='hinge') throw new TypeError(where+'.type requires hinge or slide')
  const pivot=j.pivot===undefined ? zero : vector(j.pivot,where+'.pivot')
  const r=rad(value), c=Math.cos(r), s=Math.sin(r), h=1-c
  // Rodrigues rotation about the displaced line pivot + k * axis.
  const m=[
    c+h*x*x,h*x*y+s*z,h*x*z-s*y,0,
    h*x*y-s*z,c+h*y*y,h*y*z+s*x,0,
    h*x*z+s*y,h*y*z-s*x,c+h*z*z,0,
    0,0,0,1
  ]
  for (let i=0;i<3;i++)
    m[12+i]=pivot[i]-(m[i]*pivot[0]+m[4+i]*pivot[1]+m[8+i]*pivot[2])
  return m
}

function local(o,time) {
  const p=o.position===undefined ? zero : vector(o.position,o.id+'.position')
  const rotation=o.rotation===undefined ? zero : vector(o.rotation,o.id+'.rotation')
  const scale=o.scale===undefined ? one : vector(o.scale,o.id+'.scale',-1e7,1e7)
  if (scale.some(v=>Math.abs(v)<1e-7)) throw new RangeError(o.id+'.scale axis too small')
  let origin=p, spin=zero
  if (o.motion!==undefined) {
    const where=o.id+'.motion'
    const motion=record(o.motion,['start','end','offset','spin'],where)
    const u=1-progress(motion,time,where)
    const weight=u*u*(3-2*u)
    origin=vector(motion.offset,where+'.offset').map((v,i)=>p[i]+weight*v)
    if (motion.spin!==undefined) spin=vector(motion.spin,where+'.spin').map(v=>weight*v)
  }
  if (o.joint===undefined && spin===zero) return trs(origin,rotation,scale)
  let base=trs(origin,rotation,one)
  if (spin!==zero) base=multiply(base,trs(zero,spin,one))
  if (o.joint!==undefined) base=multiply(base,drive(o.joint,time,o.id+'.joint'))
  for (let i=0;i<3;i++) for (let k=0;k<3;k++) base[i*4+k]*=scale[i]
  return base
}

// Keep normal transforms usable. A long chain can collapse a basis even if
// every individual scale is valid, or turn the three axes nearly coplanar.
function checked(m,id) {
  for (let i=0;i<16;i++) {
    if (!Number.isFinite(m[i]) || Math.abs(m[i])>1e9) throw new RangeError(id+' world transform overflow')
    if (m[i]===0) m[i]=0 // canonical JSON zero
  }
  const [a,b,c,,d,e,f,,g,h,i]=m
  const x=Math.hypot(a,b,c),y=Math.hypot(d,e,f),z=Math.hypot(g,h,i)
  const det=a*(e*i-f*h)+b*(f*g-d*i)+c*(d*h-e*g)
  if (Math.min(x,y,z)<1e-9 || Math.abs(det)<=1e-10*x*y*z) throw new RangeError(id+' degenerate world transform')
  return m
}

/** Resolve even a reverse-ordered chain without recursion. Each node is
 * entered once, and its parent's final pose is shared by all siblings. */
export function poses(instances,time=0) {
  number(time,'time')
  list(instances,0,limit,'instances')
  const n=instances.length, index=new Map(), nodes=new Array(n)
  for (let i=0;i<n;i++) {
    const where='instances['+i+']'
    const o=record(field(instances,i,where),instanceFields,where)
    name(o.id,where+'.id')
    if (index.has(o.id)) throw new TypeError('duplicate instance '+o.id)
    name(o.mesh,o.id+'.mesh')
    name(o.material,o.id+'.material')
    if (o.parent!==undefined) name(o.parent,o.id+'.parent')
    index.set(o.id,i)
    nodes[i]=o
  }
  const visiting=new Uint8Array(n), stack=[], result=new Array(n)
  for (let i=0;i<n;i++) {
    let k=i
    while (!result[k]) {
      const o=nodes[k]
      if (visiting[k]) throw new TypeError('parent cycle at '+o.id)
      visiting[k]=1
      stack.push(k)
      if (o.parent===undefined) break
      k=index.get(o.parent)
      if (k===undefined) throw new TypeError(o.id+' missing parent '+o.parent)
    }
    while (stack.length) {
      const j=stack.pop()
      const o=nodes[j], {id,mesh,material,parent}=o
      const pose=local(o,time)
      const matrix=parent===undefined ? pose : multiply(result[index.get(parent)].matrix,pose)
      result[j]={id,mesh,material,matrix:checked(matrix,id)}
    }
  }
  return result
}

export const example={
  time:1.5,
  instances:[
    {id:'base',mesh:'rail',material:'iron',motion:{start:0,end:1,offset:[0,-.2,0],spin:[0,30,0]}},
    {id:'lever',mesh:'arm',material:'brass',parent:'base',position:[.1,0,0],
      joint:{type:'hinge',axis:[0,0,1],pivot:[-.1,0,0],start:1,end:2,from:0,to:90}},
    {id:'tip',mesh:'pin',material:'iron',parent:'lever',position:[.1,0,0],
      joint:{type:'slide',axis:[1,0,0],start:1,end:2,from:0,to:.1}}
  ]
}

export function run(input) {
  const {instances,time=0}=record(input,['instances','time'],'input')
  const resolved=poses(instances,time)
  return {time:time||0,count:resolved.length,poses:resolved.slice(0,16),omitted:Math.max(0,resolved.length-16)}
}
