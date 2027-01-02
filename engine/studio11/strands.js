// A frame of a decorative 3D light loom. World-space distances, seconds, turns.
export const example = {
  points:[[-1.4,0,0],[-.85,.04,.12],[-.22,.42,-.18],[.56,.24,.14],[1.4,0,0]],
  time:2.5, duration:2, bundles:3, strands:5, samples:241,
  spread:.115, width:.024, radius:.009, twist:1.75, speed:.18,
  color:'#59e5ff', endColor:'#ffb45c', intensity:1.6, pulse:.75, frequency:1.2
}

const TAU = 2*Math.PI
const fields = new Set(['points','time','duration','growth','bundles','strands','samples',
  'spread','width','radius','twist','speed','color','endColor','intensity','pulse','frequency'])
const sub = (a,b) => a.map((v,i)=>v-b[i])
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const cross = ([x,y,z],[a,b,c]) => [y*c-z*b,z*a-x*c,x*b-y*a]
const norm = v => Math.hypot(...v)
const unit = v => { const length=norm(v); return v.map(x=>x/length) }
const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t)

function check(ok,message) {
  if (!ok) throw new TypeError('strands: '+message)
}

function data(obj,key) {
  const d=Object.getOwnPropertyDescriptor(obj,key)
  check(d?.enumerable && Object.hasOwn(d,'value'), 'atteso un dato JSON in '+String(key))
  return d.value
}

function array(a,min,max,key) {
  check(Array.isArray(a) && a.length>=min && a.length<=max &&
    Reflect.ownKeys(a).length===a.length+1, key+' richiede da '+min+' a '+max+' elementi')
  return Array.from({length:a.length},(_,i)=>data(a,i))
}

function read(input) {
  check(input && typeof input==='object' &&
    [Object.prototype,null].includes(Object.getPrototypeOf(input)), 'atteso un oggetto JSON')
  const o=Object.create(null)
  for (const k of Reflect.ownKeys(input)) {
    check(fields.has(k),'campo sconosciuto '+String(k))
    o[k]=data(input,k)
  }
  const number=(k,fallback,min,max,integer=false)=>{
    const x=Object.hasOwn(o,k)?o[k]:fallback
    check(Number.isFinite(x) && x>=min && x<=max && (!integer || Number.isInteger(x)),
      k+' deve essere '+(integer?'intero':'finito')+' tra '+min+' e '+max)
    return x
  }
  const path=array(o.points,2,256,'points').map((p,i)=>{
    const a=array(p,3,3,'points['+i+']')
    check(a.every(x=>Number.isFinite(x) && Math.abs(x)<=1e6),'coordinate XYZ finite entro ±1000000')
    return a
  })
  for (let i=1;i<path.length;i++)
    check(norm(sub(path[i],path[i-1]))>=1e-8,'punti consecutivi troppo vicini in points['+i+']')
  const bundles=number('bundles',3,1,64,true), strands=number('strands',4,1,64,true)
  const samples=number('samples',161,2,40000,true)
  check(bundles*strands*samples<=40000,'bundles × strands × samples supera 40000')
  const color=Object.hasOwn(o,'color')?o.color:'#72e5ff'
  const endColor=Object.hasOwn(o,'endColor')?o.endColor:color
  for (const c of [color,endColor]) check(typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c),'colore #rrggbb richiesto')
  const time=number('time',0,0,1e6), duration=number('duration',0,0,1e6)
  return {path,bundles,strands,samples,time,color:color.toLowerCase(),endColor:endColor.toLowerCase(),
    growth:number('growth',1,0,1)*(duration>0?Math.min(time/duration,1):1),
    spread:number('spread',.1,0,1e4),width:number('width',.025,0,1e4),radius:number('radius',.008,1e-9,1e4),
    twist:number('twist',2,-100,100),speed:number('speed',.2,-100,100),
    intensity:number('intensity',1,0,1e4),pulse:number('pulse',.5,0,1),frequency:number('frequency',1,0,100)}
}

// Centripetal Catmull-Rom in Hermite form. Tabulate distance once for the
// complete path so changing the visible fraction never retimes earlier knots.
function spine(path) {
  const segments=path.slice(1).map((p,i)=>sub(p,path[i]))
  const dt=segments.map(v=>Math.sqrt(norm(v)))
  const slope=segments.map((v,i)=>v.map(x=>x/dt[i]))
  const deriv=path.map((_,i)=>i===0?slope[0]:i===segments.length?slope[i-1]:
    mix(slope[i-1],slope[i],dt[i-1]/(dt[i-1]+dt[i])))
  const nodes=[{p:path[0],s:0}]
  for (let i=0;i<segments.length;i++) {
    for (let j=1;j<=32;j++) {
      const t=j/32, u=1-t
      const p=j===32?path[i+1]:path[i].map((x,k)=>x+segments[i][k]*t*t*(3-2*t)
        +dt[i]*t*u*(u*deriv[i][k]-t*deriv[i+1][k]))
      const prev=nodes.at(-1), delta=sub(p,prev.p), d=norm(delta)
      if (d>0) nodes.push({p,s:prev.s+d,dir:unit(delta)})
    }
  }
  // Parallel transport avoids a world-up singularity on vertical runs and
  // a Frenet frame flip at inflections. At a reversal retain the normal.
  for (let i=0;i<nodes.length;i++) {
    const node=nodes[i], prev=nodes[i-1], next=nodes[i+1]
    const v=prev && next ? mix(node.dir,next.dir,.5) : (next?.dir ?? node.dir)
    const tangent=node.t=norm(v)>1e-9?unit(v):next.dir
    let n
    if (!prev) n=cross(tangent,Math.abs(tangent[1])<.9?[0,1,0]:[1,0,0])
    else {
      const axis=cross(prev.t,tangent), c=dot(prev.t,tangent)
      n=prev.n
      if (c>-.99999999) {
        const a=cross(axis,n), b=cross(axis,a)
        n=n.map((x,k)=>x+a[k]+b[k]/(1+c))
      }
    }
    node.n=unit(cross(cross(tangent,n),tangent))
    node.b=cross(tangent,node.n)
  }
  return nodes
}

function gradient(a,b) {
  if (a===b) return ()=>a
  const linear=c=>[1,3,5].map(i=>{
    const v=parseInt(c.slice(i,i+2),16)/255
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4
  })
  const start=linear(a), end=linear(b)
  return t=>'#'+mix(start,end,t).map(v=>{
    const c=v<=.0031308?v*12.92:1.055*v**(1/2.4)-.055
    return Math.round(c*255).toString(16).padStart(2,'0')
  }).join('')
}

export function run(input) {
  const o=read(input)
  if (o.growth===0) return {points:[]}
  const nodes=spine(o.path), color=gradient(o.color,o.endColor)
  // A decimal fraction such as .14 * 100 can otherwise duplicate the tip.
  const extent=o.growth*(o.samples-1), nearest=Math.round(extent)
  const last=Math.abs(extent-nearest)<=4*Number.EPSILON*extent ? nearest : extent
  const count=Math.ceil(last)+1
  const points=new Array(count*o.bundles*o.strands)
  let index=1
  for (let i=0;i<count;i++) {
    const f=i>last?o.growth:i/(o.samples-1), s=f*nodes.at(-1).s
    while (index<nodes.length-1 && nodes[index].s<s) index++
    const a=nodes[index-1], b=nodes[index]
    const u=(s-a.s)/(b.s-a.s)
    const p=f===1?o.path.at(-1):mix(a.p,b.p,u)
    const n=mix(a.n,b.n,u), binormal=mix(a.b,b.b,u)
    const envelope=f===1?0:Math.sin(Math.PI*f)
    const phase=o.twist*f+o.speed*o.time
    const tint=color(f)
    // Only the moving tip fades in. Points behind it keep their own phase.
    const gain=o.intensity*(i===0?Math.min(1,last):Math.min(1,last-i+1))
    for (let h=0;h<o.bundles;h++) {
      const angle=TAU*(phase+h/o.bundles)
      const x=o.spread*Math.cos(angle), y=o.spread*Math.sin(angle)
      for (let j=0;j<o.strands;j++) {
        const lane=h*o.strands+j, offset=j/o.strands
        const local=TAU*(offset-2*phase+h/o.bundles)
        const r=o.strands===1?0:o.width
        const dx=envelope*(x+r*Math.cos(local)), dy=envelope*(y+r*Math.sin(local))
        const position=p.map((v,k)=>v+dx*n[k]+dy*binormal[k])
        const wave=.5+.5*Math.cos(TAU*(2*f-o.frequency*o.time+h/o.bundles+.15*offset))
        points[lane*count+i]={position,color:tint,radius:o.radius,intensity:gain*(1-o.pulse*wave)}
      }
    }
  }
  return {points}
}
