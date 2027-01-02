// Fixed work per instance after a single local bounds pass per distinct mesh.
// The projections enclose geometry. They do not measure pixel coverage.
const near=.01,limit=16384,maxWarnings=32
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]

export const example={
  width:800,height:600,camera:{eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:60},
  boxes:[
    {id:'body',min:[-.5,-.4,-.2],max:[.5,.4,.2]},
    {id:'wire',min:[-.001,-.6,0],max:[.001,.6,.01]},
    {id:'right',min:[2,-.25,0],max:[3,.25,.1]}
  ]
}
function check(ok,what){
  if(!ok)throw new RangeError('inspect: '+what)
}
function value(o,key){
  const d=Object.getOwnPropertyDescriptor(o,key)
  check(d?.enumerable&&Object.hasOwn(d,'value')&&d.value!==undefined,'expected data field '+String(key))
  return d.value
}
function record(o,keys){
  check(o&&typeof o==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(o)),'expected record')
  const result=Object.create(null)
  for(const key of Reflect.ownKeys(o)){
    check(keys.includes(key),'unknown field '+String(key))
    result[key]=value(o,key)
  }
  return result
}
function numbers(a,count,label){
  const plain=Array.isArray(a)
  check((plain||(ArrayBuffer.isView(a)&&!(a instanceof DataView)))&&a.length===count,label)
  const out=[]
  for(let i=0;i<count;i++){
    const v=plain?value(a,i):a[i]
    check(Number.isFinite(v)&&Math.abs(v)<=1e9,label)
    out.push(v)
  }
  return out
}
function matrix(m){
  m=numbers(m,16,'matrix')
  const [a,b,c,,d,e,f,,g,h,i]=m
  check(!m[3]&&!m[7]&&!m[11]&&m[15]===1&&a*(e*i-f*h)+b*(f*g-d*i)+c*(d*h-e*g)!==0,
    'expected nonsingular affine matrix')
  return m
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
function unit(v){
  const len=Math.hypot(...v)
  check(len>1e-14,'degenerate camera')
  return v.map(t=>t/len)
}
function projector(width,height,input){
  check([width,height].every(x=>Number.isInteger(x)&&x>=1&&x<=4096)&&width*height<=9000000,'size')
  const c=record(input,['eye','target','up','fov'])
  const eye=numbers(c.eye,3,'eye'),target=numbers(c.target,3,'target'),up=numbers(c.up,3,'up')
  const f=unit(target.map((v,i)=>v-eye[i])),r=unit(cross(f,unit(up))),u=cross(r,f)
  check(Number.isFinite(c.fov)&&c.fov>0&&c.fov<180,'fov')
  const lens=height/(2*Math.tan(c.fov*Math.PI/360))
  check(lens<=1e12,'fov too small')
  // Reuse scratch positions. The only possible extrema of the clipped
  // convex proxy are retained vertices and intersections of its 12 edges.
  const p=Array.from({length:8},()=>[0,0,0])
  return function project({min,max},m){
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity,kept=0
    function include(x,y,z){
      const sx=width/2+lens*x/z,sy=height/2-lens*y/z
      x0=Math.min(x0,sx); x1=Math.max(x1,sx)
      y0=Math.min(y0,sy); y1=Math.max(y1,sy)
    }
    for(let i=0;i<8;i++){
      const x=i&1?max[0]:min[0],y=i&2?max[1]:min[1],z=i&4?max[2]:min[2]
      const v=[m[0]*x+m[4]*y+m[8]*z+m[12]-eye[0],
               m[1]*x+m[5]*y+m[9]*z+m[13]-eye[1],
               m[2]*x+m[6]*y+m[10]*z+m[14]-eye[2]]
      const q=p[i]
      q[0]=dot(v,r); q[1]=dot(v,u); q[2]=dot(v,f)
      if(q[2]>=near){kept++;include(...q)}
    }
    if(!kept)return {status:'behindNear',flags:['behindNear'],boundsPx:null}
    const flags=[]
    if(kept<8){
      flags.push('nearClip')
      for(let i=0;i<8;i++)for(let bit=1;bit<8;bit*=2){
        if(i&bit)continue
        const a=p[i],b=p[i|bit]
        if((a[2]<near)===(b[2]<near))continue
        const t=(near-a[2])/(b[2]-a[2])
        include(a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),near)
      }
    }
    const eps=1e-8
    let status='inside'
    if(x1< -eps||x0>width+eps||y1< -eps||y0>height+eps)status='outside'
    else if(x0< -eps||x1>width+eps||y0< -eps||y1>height+eps)status='partial'
    if(status!=='inside')flags.push(status)
    if(status!=='outside'&&Math.min(x1-x0,y1-y0)<1-eps)flags.push('tiny')
    const boundsPx=[x0,y0,x1,y1].map(x=>Math.round(x*1e4)/1e4||0)
    return {status,flags,boundsPx}
  }
}

function meshBounds(mesh,budget){
  const p=value(mesh,'positions'),ix=value(mesh,'indices')
  const n=Object.hasOwn(mesh,'normals')?value(mesh,'normals'):undefined
  const buffer=a=>Array.isArray(a)||(ArrayBuffer.isView(a)&&!(a instanceof DataView))
  check(buffer(p)&&p.length>=9&&p.length%3===0&&p.length<=3*262144,'positions')
  check(buffer(ix)&&ix.length>0&&ix.length%3===0&&ix.length<=6000000,'indices')
  check(n===undefined||buffer(n)&&n.length===p.length,'normals')
  budget.vertices+=p.length/3;budget.triangles+=ix.length/3
  check(budget.vertices<=2000000&&budget.triangles<=2000000,'unique mesh budget exceeded')
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity]
  const at=(a,i)=>Array.isArray(a)?value(a,i):a[i]
  let hasNormal=false
  for(let i=0;i<p.length;i++){
    const k=i%3,x=at(p,i)
    check(Number.isFinite(x)&&Math.abs(x)<=1e9,'positions')
    min[k]=Math.min(min[k],x);max[k]=Math.max(max[k],x)
    if(n){
      const y=at(n,i)
      check(Number.isFinite(y)&&Math.abs(y)<=1e9,'normals')
      if(y!==0)hasNormal=true
      if(k===2){check(hasNormal,'zero normal');hasNormal=false}
    }
  }
  for(let i=0;i<ix.length;i++){
    const j=at(ix,i)
    check(Number.isInteger(j)&&j>=0&&j<p.length/3,'triangle index')
  }
  return {min,max}
}

function report(input,standalone){
  const key=standalone?'boxes':'draws'
  const {width,height,camera,[key]:items}=record(input,['width','height','camera',key])
  check(Array.isArray(items)&&items.length<=limit,key)
  const project=projector(width,height,camera)
  const ids=new Set(),cache=new Map(),budget={vertices:0,triangles:0}
  const totals={draws:items.length,meshes:0,inside:0,partial:0,outside:0,behindNear:0,nearClip:0,tiny:0}
  const warnings=[]
  let omitted=0
  for(let i=0;i<items.length;i++){
    const row=record(value(items,i),standalone?['id','min','max','matrix']:['id','mesh','material','matrix'])
    const {id,mesh}=row
    check(typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(id)&&
      !Object.hasOwn(Object.prototype,id)&&id!=='prototype'&&!ids.has(id),'invalid or duplicate ID')
    ids.add(id)
    const m=standalone&&row.matrix===undefined?identity:matrix(row.matrix)
    let box
    if(standalone){
      const min=numbers(row.min,3,'min'),max=numbers(row.max,3,'max')
      check(min.every((v,k)=>v<=max[k]),'inverted bounds')
      box={min,max}
    }else{
      check(mesh&&typeof mesh==='object'&&!Array.isArray(mesh),'mesh')
      check(row.material&&typeof row.material==='object'&&!Array.isArray(row.material),'material')
      if(!cache.has(mesh))cache.set(mesh,meshBounds(mesh,budget))
      box=cache.get(mesh)
    }
    const {status,flags,boundsPx}=project(box,m)
    totals[status]++
    if(flags.includes('nearClip'))totals.nearClip++
    if(flags.includes('tiny'))totals.tiny++
    if(flags.length){
      if(warnings.length<maxWarnings)warnings.push({id,flags,boundsPx})
      else omitted++
    }
  }
  totals.meshes=cache.size
  return {schema:'roccia.studio11.inspect/1',near,totals,warnings,omitted}
}
export const inspect=input=>report(input,false)
export const run=input=>report(input,true)
