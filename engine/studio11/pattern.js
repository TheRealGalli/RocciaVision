// Compact assembly arrays. The scene keeps its explicit instances and patterns
// separately. Expansion creates independent local transforms, never new meshes.
const limit=16384
const common=['id','type','count','mesh','material','parent','position','rotation','scale','motion']
const ring=['radius','axis','startAngle','sweep','orient']
const zero=[0,0,0], one=[1,1,1]

function check(ok,why) {
  if (!ok) throw new RangeError('pattern: '+why)
}

function field(object,k,label) {
  const d=Object.getOwnPropertyDescriptor(object,k)
  check(d?.enumerable && Object.hasOwn(d,'value') && d.value!==undefined,label+' requires JSON data')
  return d.value
}

function record(raw,allowed,label) {
  check(raw && typeof raw==='object' && [null,Object.prototype].includes(Object.getPrototypeOf(raw)),label+' requires an object')
  const o=Object.create(null)
  for (const k of Reflect.ownKeys(raw)) {
    check(allowed.includes(k),label+' unexpected field '+String(k).slice(0,64))
    o[k]=field(raw,k,label)
  }
  return o
}

function array(a,min,max,label) {
  check(Array.isArray(a) && Object.getPrototypeOf(a)===Array.prototype && a.length>=min && a.length<=max &&
    Reflect.ownKeys(a).length===a.length+1,label+' requires a dense array of length '+min+'..'+max)
}

function num(v,label,min=-1e9,max=1e9) {
  check(Number.isFinite(v) && v>=min && v<=max,label+' requires a finite number in '+min+'..'+max)
  return v===0 ? 0 : v
}

function vec(v,label,min,max) {
  array(v,3,3,label)
  return [0,1,2].map(k=>num(field(v,k,label),label,min,max))
}

function id(v,label) {
  check(typeof v==='string' && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(v) &&
    v!=='prototype' && !Object.hasOwn(Object.prototype,v),label+' invalid ID')
}

function timed(m,index) {
  const dt=m.stagger*index
  const start=num(m.start+dt,'motion.start',0),end=num(m.end+dt,'motion.end',0)
  check(end>start,'motion requires end > start after staggering')
  const result={start,end,offset:m.offset.slice()}
  if (m.spin) result.spin=m.spin.slice()
  return result
}

function prepare(raw,index) {
  const label='patterns['+index+']'
  const p=record(raw,[...common,'step',...ring],label)
  for (const k of ['id','mesh','material']) id(p[k],label+'.'+k)
  if (p.parent!==undefined) id(p.parent,label+'.parent')
  check(Number.isInteger(p.count) && p.count>=1 && p.count<=limit,label+' invalid count')
  check(p.id.length+1+String(p.count).length<=64,label+' generated ID too long')
  p.position=vec(p.position===undefined ? zero : p.position,'position')
  p.scale=vec(p.scale===undefined ? one : p.scale,'scale',1e-7,1e7)
  p.rotation=vec(p.rotation===undefined ? zero : p.rotation,'rotation')
  if (p.motion!==undefined) {
    const m=p.motion=record(p.motion,['start','end','offset','spin','stagger'],'motion')
    num(m.start,'motion.start',0)
    num(m.end,'motion.end',0)
    check(m.end>m.start,'motion requires end > start')
    m.offset=vec(m.offset,'motion.offset')
    if (m.spin!==undefined) m.spin=vec(m.spin,'motion.spin')
    m.stagger=num(m.stagger===undefined ? 0 : m.stagger,'motion.stagger',0)
    timed(m,p.count-1)
  }
  if (p.type==='linear') {
    check(!ring.some(k=>k in p),label+' linear accepts step only')
    p.step=vec(p.step,'step')
    check(p.count===1 || p.step.some(x=>x!==0),label+' requires a nonzero step')
  } else {
    check(p.type==='ring' && !('step' in p),label+' expected linear with step or ring without step')
    num(p.radius,'radius',1e-9)
    p.axis=['x','y','z'].indexOf(p.axis===undefined ? 'y' : p.axis)
    check(p.axis>=0,'axis requires x, y or z')
    p.startAngle=num(p.startAngle===undefined ? 0 : p.startAngle,'startAngle')%360
    const sweep=num(p.sweep===undefined ? 360 : p.sweep,'sweep',-360,360)
    check(sweep!==0,'sweep cannot be zero')
    p.delta=sweep/(Math.abs(sweep)===360 ? p.count : Math.max(1,p.count-1))
    check(p.orient===undefined || typeof p.orient==='boolean','orient requires a boolean')
  }
  return p
}

const rad=angle=>(angle%360)*(Math.PI/180)
const deg=angle=>angle*(180/Math.PI) || 0

// Left-compose the axial turn with Rz Ry Rx. Adding an Euler component
// would rotate a tilted part about a different axis in general.
function orient(rotation,axis,c,s) {
  const [x,y,z]=rotation.map(rad)
  const cx=Math.cos(x),cy=Math.cos(y),cz=Math.cos(z)
  const sx=Math.sin(x),sy=Math.sin(y),sz=Math.sin(z)
  const r=[
    [cz*cy,cz*sy*sx-sz*cx,cz*sy*cx+sz*sx],
    [sz*cy,sz*sy*sx+cz*cx,sz*sy*cx-cz*sx],
    [-sy,cy*sx,cy*cx]
  ]
  const a=r[(axis+1)%3],b=r[(axis+2)%3]
  for (let k=0;k<3;k++) [a[k],b[k]]=[c*a[k]-s*b[k],s*a[k]+c*b[k]]
  const h=Math.hypot(r[0][0],r[1][0])
  const pitch=deg(Math.atan2(-r[2][0],h))
  if (h<1e-12) return [0,pitch,deg(Math.atan2(-r[0][1],r[1][1]))]
  return [deg(Math.atan2(r[2][1],r[2][2])),pitch,deg(Math.atan2(r[1][0],r[0][0]))]
}

function instance(p,i) {
  const id=p.id+'_'+(i+1)
  const out={id,mesh:p.mesh,material:p.material,scale:p.scale.slice(),rotation:p.rotation.slice()}
  if (p.parent!==undefined) {
    check(p.parent!==id,id+' cannot parent itself')
    out.parent=p.parent
  }
  const position=out.position=p.position.slice()
  if (p.type==='linear') {
    for (let k=0;k<3;k++) position[k]+=p.step[k]*i
  } else {
    const angle=rad(p.startAngle+p.delta*i)
    const c=Math.cos(angle),s=Math.sin(angle)
    // The zero-angle ray is +X except on an X-axis ring, where it is +Y.
    position[p.axis===0 ? 1 : 0]+=p.radius*c
    position[p.axis===2 ? 1 : 2]+=p.radius*(p.axis===1 ? -s : s)
    if (p.orient) out.rotation=orient(p.rotation,p.axis,c,s)
  }
  for (let k=0;k<3;k++) {
    position[k]=num(position[k],id+'.position')
    if (p.motion) num(position[k]+p.motion.offset[k],id+' initial position')
  }
  if (p.motion) out.motion=timed(p.motion,i)
  return out
}

export function expand(patterns,remaining=limit) {
  check(Number.isInteger(remaining) && remaining>=0 && remaining<=limit,'invalid remaining instance budget')
  array(patterns,0,remaining,'patterns')
  // Establish the combined budget before allocating any instance or payload.
  let count=0
  for (let i=0;i<patterns.length;i++) {
    const p=field(patterns,i,'patterns')
    check(p && typeof p==='object','expected a pattern')
    const n=field(p,'count','count')
    check(Number.isInteger(n) && n>=1 && n<=remaining-count,'invalid count or instance budget exceeded')
    count+=n
  }
  const ids=new Set(),out=new Array(count)
  let at=0
  for (let k=0;k<patterns.length;k++) {
    const p=prepare(field(patterns,k,'patterns'),k)
    check(p.count<=count-at,'count changed after budgeting')
    check(!ids.has(p.id),'duplicate pattern '+p.id)
    ids.add(p.id)
    for (let i=0;i<p.count;i++) out[at++]=instance(p,i)
  }
  return out
}

export const example={patterns:[
  {type:'linear',id:'fin',mesh:'blade',material:'aluminium',count:5,
    position:[-.2,0,0],step:[.1,0,0],motion:{start:0,end:.3,offset:[0,.2,0],stagger:.07}},
  {type:'ring',id:'bolt',mesh:'screw',material:'brass',count:8,axis:'y',radius:.36,
    orient:true,motion:{start:.6,end:1,offset:[0,.12,0],spin:[0,360,0],stagger:.05}}
]}

export function run(input) {
  const {patterns}=record(input,['patterns'],'input')
  const instances=expand(patterns)
  let end=0
  for (const item of instances) if (item.motion) end=Math.max(end,item.motion.end)
  return {count:instances.length,assemblyEnd:end,instances:instances.slice(0,16),omitted:Math.max(0,instances.length-16)}
}
