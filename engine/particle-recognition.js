// Recognition is opt-in. Coordinates and proposals stay in native RVP units.
// Fit on a deterministic, bounded reservoir per ID. Check residuals over ALL
// corresponding rows, including those outside the fitting sample.
import {visitParticlePack} from './particle-pack.js'
import {fitCylinder} from './recognize-cylinder.js'
import {fitBox} from './recognize-box.js'

const capacity=8192,limit=8
// Only numeric fits and their native errors survive the query. No particle
// buffers, filenames, user overrides or scale-specific measurements. The
// lookup happens AFTER the reader verifies the payload against the header.
const recent=new Map()
const positive=v=>Number.isFinite(v)&&v>0
const validID=v=>Number.isSafeInteger(v)&&v>=0&&v<=0xffffff
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const xyz=()=>[[1,0,0],[0,1,0],[0,0,1]]
function check(ok,message){
  if(!ok)throw Error('recognize: '+message)
}
function fields(o,keys){
  check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k)),
    'expected an object with '+keys.join(', '))
}

function shape(id,q){
  check(vector(q.anchor)&&(q.box===undefined)!==(q.cylinder===undefined),'expected anchor and one cylinder or box')
  const anchor=q.anchor.slice()
  if(q.cylinder){
    fields(q.cylinder,['axis','radius','innerRadius','halfHeight'])
    const {axis=[0,0,1],radius,innerRadius=0,halfHeight}=q.cylinder
    const length=vector(axis)&&Math.hypot(...axis)
    check(positive(length)&&positive(radius)&&positive(halfHeight)&&Number.isFinite(innerRadius)&&
      innerRadius>=0&&innerRadius<radius,'invalid cylinder axis or dimensions')
    return {id,anchor,cylinder:{axis:axis.map(v=>v/length),radius,innerRadius,halfHeight}}
  }
  fields(q.box,['halfSize','axes'])
  const {halfSize,axes=xyz()}=q.box
  check(vector(halfSize)&&halfSize.every(positive)&&Array.isArray(axes)&&axes.length===3&&
    axes.every(a=>vector(a)&&Math.abs(Math.hypot(...a)-1)<1e-6),'invalid box halfSize or axes')
  const [x,y,z]=axes
  check(Math.abs(dot(x,y))<1e-6&&Math.abs(dot(x,z))<1e-6&&Math.abs(dot(y,z))<1e-6&&
    dot(z,[x[1]*y[2]-x[2]*y[1],x[2]*y[0]-x[0]*y[2],x[0]*y[1]-x[1]*y[0]])>0,
    'box.axes must be right-handed orthonormal directions')
  return {id,anchor,box:{halfSize:halfSize.slice(),axes:axes.map(a=>a.slice())}}
}

function dimensions({anchor,cylinder:c,box:b},scale){
  const length=n=>{
    const v=n*scale
    check(Number.isFinite(v)&&(n===0||v!==0),'dimensions outside numeric range')
    return v
  }
  const center=anchor.map(length)
  if(b)return {center,size:b.halfSize.map(v=>length(2*v))}
  // An axis segment is a geometric observation, not evidence for a joint.
  return {center,diameter:length(2*c.radius),bore:length(2*c.innerRadius),
    wall:length(c.radius-c.innerRadius),height:length(2*c.halfHeight),
    axisEnds:[-1,1].map(s=>anchor.map((v,i)=>length(v+s*c.axis[i]*c.halfHeight)))}
}

// Exact unsigned distance to the finite boundary. Distance to the nearest
// infinite support plane would miss corners and points inside the bore.
function residual({anchor,cylinder:c,box:b},x,y,z){
  x-=anchor[0];y-=anchor[1];z-=anchor[2]
  if(c){
    const [u,v,w]=c.axis,t=x*u+y*v+z*w
    const r=Math.hypot(x-u*t,y-v*t,z-w*t)
    const dr=Math.max(r-c.radius,c.innerRadius?c.innerRadius-r:-Infinity),dh=Math.abs(t)-c.halfHeight
    return dr>0&&dh>0?Math.hypot(dr,dh):Math.abs(Math.max(dr,dh))
  }
  let worst=-Infinity,sum=0
  for(let k=0;k<3;k++){
    const a=b.axes[k],d=Math.abs(a[0]*x+a[1]*y+a[2]*z)-b.halfSize[k]
    if(d>0)sum+=d*d
    worst=Math.max(worst,d)
  }
  return sum?Math.sqrt(sum):-worst
}

// A design grid is an optional assertion by the author. Fit freely first.
// For a known orthogonal grid, allow at most one quarter of a step of
// disagreement (including the displacement of the end of each axis).
function snap(report,step){
  const p=report.proposal,c=p.cylinder
  const axes=c?[c.axis]:p.box.axes,extent=c?Math.max(c.radius,c.halfHeight):Math.hypot(...p.box.halfSize)
  const basis=axes.map(a=>a.map(v=>Math.round(v)||0))
  const round=x=>Math.round(x/step)*step||0
  const sizes=c?[c.radius,c.innerRadius,c.halfHeight]:p.box.halfSize
  const moved=Math.max(...p.anchor.concat(sizes).map(x=>Math.abs(x-round(x))),
    ...basis.map((a,i)=>extent*Math.hypot(...a.map((v,k)=>v-axes[i][k]))))
  if(moved>step/4||basis.some(a=>dot(a,a)!==1)||sizes.some(n=>n>0&&!round(n))||
    (c&&round(c.radius)===round(c.innerRadius))){
    report.issues.push('incompatible orthogonalGrid')
    return
  }
  report.unconstrained=p
  const anchor=p.anchor.map(round)
  const [radius,innerRadius,halfHeight]=sizes.map(round)
  report.proposal=c?{id:p.id,anchor,cylinder:{radius,innerRadius,halfHeight,axis:basis[0]}}:
    {id:p.id,anchor,box:{halfSize:sizes.map(round),axes:basis}}
}

// Two independently fitted cylinders can differ slightly in direction.
// A known parallel pair constrains only the axes. Keep their distinct centres
// so a real offset between a pin and a seat remains measurable.
function parallelPair(items,ids,coordinateStep){
  const pair=ids.map(id=>items.get(id)?.report)
  check(pair.every(Boolean),'parallel requires two selected IDs')
  function reject(){
    for(const q of pair){
      q.issues.push('parallel axes not supported by both surfaces')
      if(q.status==='accepted')q.status='uncertain'
    }
  }
  if(pair.some(q=>q.status!=='accepted'||!q.proposal.cylinder))return reject()
  const [a,b]=pair.map(q=>q.proposal.cylinder.axis)
  const sign=dot(a,b)<0?-1:1
  const sum=a.map((v,k)=>v+sign*b[k]),length=Math.hypot(...sum)
  const axis=sum.map(v=>v/length)
  for(const [i,q] of pair.entries()){
    const c=q.proposal.cylinder
    const displacement=Math.hypot(...c.axis.map((v,k)=>v-(i?sign:1)*axis[k]))*Math.hypot(c.radius,c.halfHeight)
    const budget=Math.max(2*(coordinateStep??0),4*q.sampleRms,1e-6*Math.max(c.halfHeight,c.radius))
    if(displacement>budget)return reject()
  }
  for(const [i,q] of pair.entries()){
    q.unconstrained=q.proposal
    q.proposal={...q.proposal,cylinder:{...q.proposal.cylinder,axis:axis.map(v=>(i?sign:1)*v)}}
  }
}

function fit(item,manual){
  const {id,count,points}=item
  const report={id,count,sampled:points.length,status:'insufficient',issues:[]}
  if(!count){report.issues.push('missing part');return report}
  if(manual)return {...report,status:'manual',proposal:manual}
  if(count<64){report.issues.push('fewer than 64 samples');return report}
  const candidates=[fitCylinder(points),fitBox(points)].filter(f=>f&&Number.isFinite(f.rms)&&
    Number.isFinite(f.maxError)&&Number.isFinite(f.coverage))
  if(!candidates.length){report.issues.push('no supported solid');return report}
  candidates.sort((a,b)=>a.rms-b.rms)
  const [best,other]=candidates
  const proposal=shape(id,best)
  const issues=[...best.issues]
  if(other){
    report.alternative={type:other.box?'box':'cylinder',sampleRms:other.rms,coverage:other.coverage,issues:other.issues}
    if(!other.issues.length&&other.rms<=best.rms*1.5+1e-10)issues.push('multiple plausible solids')
  }
  return {...report,status:issues.length?'uncertain':'accepted',proposal,coverage:best.coverage,
    sampleRms:best.rms,support:best.support??best.faceSupport,issues}
}

function bucket(id){
  return {id,count:0,points:[],seed:0x9e3779b9,sum:0,max:0}
}
function include(item,x,y,z){
  const n=++item.count
  let k=n-1
  if(n>capacity){
    let s=item.seed
    s^=s<<13;s^=s>>>17;s^=s<<5
    item.seed=s>>>0
    k=Math.floor(item.seed*(n/4294967296))
    if(k>=capacity)return
  }
  item.points[k]=[x,y,z]
}
function measure(item,x,y,z){
  if(!item?.report.proposal||item.reused)return
  const d=residual(item.report.proposal,x,y,z)
  item.sum+=d*d
  item.max=Math.max(item.max,d)
}

export function recognitionCollector(options={}){
  fields(options,['ids','manual','metresPerUnit','maxError','orthogonalGrid','parallel'])
  const {ids,manual=[],metresPerUnit,maxError,orthogonalGrid,parallel}=options
  check(ids===undefined||(Array.isArray(ids)&&ids.length&&ids.length<=limit&&ids.every(validID)&&
    new Set(ids).size===ids.length),'ids must contain 1..8 distinct RVP part IDs')
  check(metresPerUnit===undefined||positive(metresPerUnit),'metresPerUnit must be positive')
  check(maxError===undefined||positive(maxError),'maxError must be positive in local units')
  check(orthogonalGrid===undefined||(positive(orthogonalGrid)&&orthogonalGrid>=1e-9&&orthogonalGrid<=1800),
    'orthogonalGrid must be 1e-9..1800 in native units')
  check(Array.isArray(manual)&&manual.length<=limit,'manual must be a list of up to 8 parts')
  const authored=new Map(),items=new Map((ids??[]).map(id=>[id,bucket(id)]))
  for(const entry of manual){
    fields(entry,['id','anchor','cylinder','box'])
    const id=entry.id
    check(validID(id)&&(!ids||items.has(id))&&!authored.has(id),'invalid, duplicate or unselected manual ID')
    authored.set(id,shape(id,entry))
  }
  if(parallel!==undefined)check(Array.isArray(parallel)&&parallel.length===2&&parallel[0]!==parallel[1]&&
    parallel.every(id=>validID(id)&&!authored.has(id))&&orthogonalGrid===undefined,
    'parallel expects two distinct inferred IDs without orthogonalGrid')
  function collect(rows){
    for(let j=0;j<rows.length;j+=12){
      const id=rows[j+11]
      let item=items.get(id)
      if(!item){
        if(ids)continue
        check(items.size<limit,'more than 8 parts, select up to 8 with ids')
        item=bucket(id)
        items.set(id,item)
      }
      include(item,rows[j],rows[j+1],rows[j+2])
    }
  }
  function finish(file,meta){
    for(const id of authored.keys())check(items.get(id)?.count,'manual ID absent from file')
    const selected=[...items.values()].sort((a,b)=>a.id-b.id)
    const coordinateStep=meta.storage==='compact'?900/32767:undefined
    for(const item of selected){
      if(!parallel?.includes(item.id)&&!authored.has(item.id)&&item.count&&meta.identity){
        item.key=meta.identity+':'+item.id+':'+(orthogonalGrid??'')
        const cached=recent.get(item.key)
        if(cached){
          Object.assign(item,structuredClone(cached),{reused:true})
          continue
        }
      }
      item.report=fit(item,authored.get(item.id))
      if(orthogonalGrid!==undefined&&item.report.status==='accepted'){
        if(coordinateStep&&orthogonalGrid<=coordinateStep)item.report.issues.push('grid finer than compact resolution')
        else snap(item.report,orthogonalGrid)
      }
    }
    if(parallel)parallelPair(items,parallel,coordinateStep)
    const recheck=selected.some(item=>!item.reused&&item.count>capacity&&item.report.proposal)
    if(recheck){
      const again=visitParticlePack(file,undefined,rows=>{
        for(let j=0;j<rows.length;j+=12)measure(items.get(rows[j+11]),rows[j],rows[j+1],rows[j+2])
      })
      check(meta.count===again.count&&meta.identity===again.identity,'RVP changed while verifying residuals')
    }else{
      for(const item of selected)if(!item.reused)for(const p of item.points)measure(item,...p)
    }
    const parts=[],fitParts=[]
    for(const item of selected){
      const q=item.report,p=q.proposal
      parts.push(q)
      if(item.key&&!item.reused){
        recent.set(item.key,{report:structuredClone(q),sum:item.sum,max:item.max})
        if(recent.size>32)recent.delete(recent.keys().next().value)
      }
      if(!p)continue
      q.rms=Math.sqrt(item.sum/item.count)
      q.maxError=item.max
      check(Number.isFinite(q.rms)&&Number.isFinite(q.maxError),'residual outside numeric range')
      q.dimensions=dimensions(p,1)
      if(metresPerUnit!==undefined){
        q.metres={...dimensions(p,metresPerUnit),rms:q.rms*metresPerUnit,maxError:q.maxError*metresPerUnit}
        check(Number.isFinite(q.metres.maxError),'metric residual outside numeric range')
      }
      const c=p.cylinder
      const feature=c?Math.min(c.radius-c.innerRadius,2*c.halfHeight):2*Math.min(...p.box.halfSize)
      if(q.rms>feature*.04||q.maxError>feature*.2)q.issues.push('residual large relative to smallest feature')
      if(maxError!==undefined){
        if(q.maxError>maxError)q.issues.push('maxError exceeded')
        if(coordinateStep&&maxError<coordinateStep/2)q.issues.push('maxError below compact half step')
      }
      if(q.status==='accepted'&&q.issues.length)q.status='uncertain'
      if(q.status==='accepted'||q.status==='manual')fitParts.push(p)
    }
    return {units:'RVP',metresPerUnit,storage:meta.storage,coordinateStep,orthogonalGrid,parallel:parallel?.slice(),parts,fitParts,complete:fitParts.length===parts.length,
      limits:'Rest surface estimates by ID. Cylinder axes do not establish pivots. Unseen cavities cannot be excluded. Residuals are not tolerances: grazing contacts can change, especially in compact. Confirm dimensions and keep each ID in the runtime prefix.'}
  }
  return {collect,finish}
}

export function recognizeParts(file,options={}){
  const {collect,finish}=recognitionCollector(options)
  return finish(file,visitParticlePack(file,undefined,collect))
}
