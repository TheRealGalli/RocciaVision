// Spatial and temporal checks on sampled sphere proxies, independent of the renderer.
export const example = {
  frames: [
    {time:0,objects:[{id:'a',center:[-2,0,0],radius:0.5},{id:'b',center:[0,0,0],radius:0.5}]},
    {time:0.04,objects:[{id:'a',center:[2,0,0],radius:0.5},{id:'b',center:[0,0,0],radius:0.5}]},
    {time:0.08,objects:[{id:'a',center:[2,0,0],radius:0.5},{id:'b',center:[0,0,0],radius:0.5}]}
  ],
  pairs:[['a','b']],maxStep:1,maxVelocityJump:5,maxGap:0.05
}

const TOL=1e-9, MAX_EVENTS=100
function check(value,message) {
  if(!value) throw new RangeError('audit: '+message)
}
function record(x,keys,path) {
  check(x&&typeof x==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(x)),path+' richiede un oggetto JSON')
  const out=Object.create(null)
  for(const key of Reflect.ownKeys(x)) {
    const d=Object.getOwnPropertyDescriptor(x,key)
    check(keys.includes(key)&&d.enumerable&&Object.hasOwn(d,'value')&&d.value!==undefined,path+'.'+String(key)+' non valido')
    out[key]=d.value
  }
  return out
}
function list(x,lo,hi,path) {
  check(Array.isArray(x)&&Object.getPrototypeOf(x)===Array.prototype&&x.length>=lo&&x.length<=hi&&
    Reflect.ownKeys(x).length===x.length+1,path+' richiede un array di lunghezza '+lo+'..'+hi)
  return Array.from({length:x.length},(_,i)=>{
    const d=Object.getOwnPropertyDescriptor(x,i)
    check(d?.enumerable&&Object.hasOwn(d,'value'),path+'['+i+'] non valido')
    return d.value
  })
}
function number(x,lo,hi,path) {
  check(Number.isFinite(x)&&x>=lo&&x<=hi,path+' deve essere finito in ['+lo+', '+hi+']')
  return x
}
function identifier(id,path) {
  check(typeof id==='string'&&id.length>=1&&id.length<=64&&id===id.trim()&&!/[\x00-\x1f\x7f]/.test(id),path+' richiede un ID valido')
  return id
}

function parse(input) {
  const {frames,pairs=[],cuts=[],maxStep=1,maxVelocityJump=5,maxGap=1/12}=
    record(input,['frames','pairs','cuts','maxStep','maxVelocityJump','maxGap'],'input')
  number(maxStep,0,1e7,'maxStep')
  number(maxVelocityJump,0,1e13,'maxVelocityJump')
  number(maxGap,1e-6,86400,'maxGap')
  const raw=list(frames,2,4096,'frames')
  let previous=0
  const edits=new Set(list(cuts,0,raw.length-1,'cuts').map(index=>{
    check(Number.isInteger(index)&&index>previous&&index<raw.length,'cuts richiede indici crescenti fra 1 e N−1')
    previous=index
    return index
  }))
  const ids=new Map(), samples=[]
  let total=0
  for(const [i,frame] of raw.entries()) {
    const path='frames['+i+']'
    const {time,objects}=record(frame,['time','objects'],path)
    number(time,0,86400,path+'.time')
    const last=samples[i-1]
    check(!last||time-last.time>=1e-6-1e-11,path+'.time deve crescere di almeno 1 µs')
    const row=list(objects,1,128,path+'.objects'), byId=new Map()
    total+=row.length
    check(total<=32768,'massimo 32768 pose')
    for(const [j,obj] of row.entries()) {
      const field=path+'.objects['+j+']'
      const {id,center,radius}=record(obj,['id','center','radius'],field)
      identifier(id,field+'.id')
      check(!byId.has(id),field+' ID duplicato')
      if(last&&!edits.has(i)) check(last.byId.has(id),field+' ID nuovo senza taglio')
      if(!ids.has(id)) ids.set(id,ids.size)
      const point=list(center,3,3,field+'.center').map(x=>number(x,-1e6,1e6,field+'.center'))
      byId.set(id,{center:point,radius:number(radius,0,1e6,field+'.radius')})
    }
    check(!last||edits.has(i)||last.byId.size===byId.size,path+' ID mancante senza taglio')
    samples.push({time,byId})
  }
  const seen=new Set()
  const tracks=list(pairs,0,128,'pairs').map((p,i)=>{
    const key='pairs['+i+']', pair=list(p,2,2,key)
    const [a,b]=pair.map(id=>ids.get(identifier(id,key)))
    check(a!==undefined&&b!==undefined&&a!==b,key+' richiede due ID presenti e distinti')
    const token=Math.min(a,b)+':'+Math.max(a,b)
    check(!seen.has(token),key+' coppia duplicata')
    seen.add(token)
    return {pair,samples:0,intervals:0,active:null}
  })
  check(tracks.length*raw.length<=100000,'massimo 100000 confronti coppia × frame')
  return {samples,edits,tracks,thresholds:{maxStep,maxVelocityJump,maxGap,depthTolerance:TOL}}
}

const diff=(a,b)=>a.map((x,i)=>x-b[i])
const norm=v=>Math.hypot(...v)
const exceeds=(x,y)=>x>y+1e-12*Math.max(1,x,y)
const bucket=()=>({count:0,events:[],truncated:false})
function add(group,event) {
  if(++group.count<=MAX_EVENTS) group.events.push(event)
  else group.truncated=true
}

// Relative motion is a segment. Depth = affine radius sum minus a convex norm.
// Project onto the segment line, then offset the maximum for changing radii.
function sweep(a,b,c,d) {
  const start=diff(a.center,b.center),end=diff(c.center,d.center)
  const v=diff(end,start), length=norm(v)
  const r0=a.radius+b.radius, r1=c.radius+d.radius, dr=r1-r0
  const left=r0-norm(start),right=r1-norm(end)
  let peak=left,u=0
  if(right>peak) {peak=right;u=1}
  function depth(t) {
    return r0+dr*t-Math.hypot(start[0]+v[0]*t,start[1]+v[1]*t,start[2]+v[2]*t)
  }
  if(length>Math.abs(dr)) {
    const dir=v.map(x=>x/length)
    const projection=-start.reduce((s,x,i)=>s+x*dir[i],0)
    const perpendicular=norm(start.map((x,i)=>x+projection*dir[i]))
    const ratio=dr/length
    const offset=perpendicular*ratio/Math.sqrt((1-Math.abs(ratio))*(1+Math.abs(ratio)))
    const t=(projection+offset)/length
    if(t>0&&t<1) {
      const value=depth(t)
      if(value>peak) {peak=value;u=t}
    }
  }
  // Opposite sides of the unique interval of positive penetration.
  function boundary(outside,inside) {
    for(let i=0;i<48;i++) {
      const middle=(outside+inside)/2
      if(depth(middle)>TOL) inside=middle
      else outside=middle
    }
    return inside
  }
  return {left,right,peak,u,boundary}
}

function observe(track,prev,frame,group) {
  const [x,y]=track.pair, c=frame.byId.get(x), d=frame.byId.get(y)
  if(!prev) track.active=null
  if(!c||!d) return
  track.samples++
  const begin=prev?.time??frame.time, dt=frame.time-begin
  if(prev) track.intervals++
  const {left,right,peak,u,boundary}=sweep(prev?prev.byId.get(x):c,prev?prev.byId.get(y):d,c,d)
  if(peak<=TOL) return
  if(!track.active) {
    const startTime=left>TOL?begin:begin+dt*boundary(0,u)
    track.active={pair:track.pair,startTime,endTime:startTime,peakTime:startTime,maxDepth:0,
      observedSamples:0,betweenOnly:true}
    add(group,track.active)
  }
  const event=track.active
  if(peak>event.maxDepth) {
    event.maxDepth=peak
    event.peakTime=begin+dt*u
  }
  if(right>TOL) {
    event.observedSamples++
    event.betweenOnly=false
    event.endTime=frame.time
  } else {
    event.endTime=begin+dt*boundary(1,u)
    track.active=null
  }
}

export function run(input) {
  const {samples,edits,tracks,thresholds}=parse(input)
  const {maxStep,maxVelocityJump,maxGap}=thresholds
  const jumps=bucket(), velocityJumps=bucket(), penetrations=bucket(), gaps=bucket()
  const steps=[],velocities=new Map()
  let continuousIntervals=0,maxSpeed=0
  for(const [i,current] of samples.entries()) {
    const previous=samples[i-1],time=current.time
    const dt=i?time-previous.time:0
    if(i) {
      steps.push(dt)
      if(exceeds(dt,maxGap)) add(gaps,{index:i,from:previous.time,to:time,dt,cut:edits.has(i)})
    }
    const prev=edits.has(i)?null:previous
    if(!prev) velocities.clear()
    else {
      continuousIntervals++
      for(const [id,obj] of current.byId) {
        const move=diff(obj.center,prev.byId.get(id).center), distance=norm(move)
        const velocity=move.map(v=>v/dt), speed=distance/dt
        maxSpeed=Math.max(speed,maxSpeed)
        if(exceeds(distance,maxStep)) add(jumps,{id,index:i,from:prev.time,to:time,distance,speed})
        const last=velocities.get(id)
        if(last) {
          const delta=norm(diff(velocity,last))
          if(exceeds(delta,maxVelocityJump)) add(velocityJumps,
            {id,index:i-1,time:prev.time,from:samples[i-2].time,to:time,before:last,after:velocity,delta})
        }
        velocities.set(id,velocity)
      }
    }
    for(const track of tracks) observe(track,prev,current,penetrations)
  }
  for(const track of tracks) check(track.samples>0,'coppia senza pose simultanee')
  const startTime=samples[0].time,endTime=samples.at(-1).time,duration=endTime-startTime
  return {
    model:'linear-spheres',thresholds,cuts:[...edits],
    sampling:{frames:samples.length,startTime,endTime,duration,continuousIntervals,
      minDt:Math.min(...steps),maxDt:Math.max(...steps),meanDt:duration/steps.length,
      effectiveFps:steps.length/duration,gaps},
    pairs:tracks.map(({pair,samples,intervals})=>({pair,samples,intervals})),
    maxSpeed,jumps,velocityJumps,penetrations
  }
}
