// Synthetic single-contact rig. Lengths in metres, time in seconds, no audio.
export const example = {
  events:[
    {time:0,duration:.4,pitch:40,string:0},
    {time:.4,duration:.4,pitch:42,string:0},
    {time:.8,duration:.4,pitch:43,string:1,finger:0}
  ],
  time:.15, vibrato:.001
}

const tuning=[36,43,50,57]
const maxStop=24, maxEvents=256, bowLength=.62, bowHeight=.065
const eps=1e-10
const ordinate=(length,step)=>length*2**(-step/12)
const addScaled=(v,axis,k)=>v.map((x,i)=>x+k*axis[i])

function check(ok,message) {
  if(!ok) throw new RangeError('fingering: '+message)
}
function number(x,min,max,key) {
  check(Number.isFinite(x) && x>=min && x<=max,key+' outside '+min+'..'+max)
  return x
}
function field(obj,key) {
  const d=Object.getOwnPropertyDescriptor(obj,key)
  check(d?.enumerable && Object.hasOwn(d,'value') && d.value!==undefined,'expected JSON data at '+key)
  return d.value
}
function fields(obj,keys,path) {
  check(obj && typeof obj==='object' && [Object.prototype,null].includes(Object.getPrototypeOf(obj)),path+' must be an object')
  const result=Object.create(null)
  for(const key of Reflect.ownKeys(obj)) {
    check(keys.includes(key),path+' unknown field '+String(key))
    result[key]=field(obj,key)
  }
  return result
}
function parse(input) {
  const {events,scaleLength=.69,reach=.11,maxShiftSpeed=.8,vibrato=0,time}=fields(input,
    ['events','scaleLength','reach','maxShiftSpeed','vibrato','time'],'input')
  number(scaleLength,.5,.8,'scaleLength')
  number(reach,.01,.16,'reach')
  number(maxShiftSpeed,0,3,'maxShiftSpeed')
  number(vibrato,0,.003,'vibrato')
  check(Array.isArray(events) && events.length>0 && events.length<=maxEvents &&
    Reflect.ownKeys(events).length===events.length+1,'expected 1..256 dense events')
  const rows=[]
  let end=0
  for(let i=0;i<events.length;i++){
    const path='events['+i+']'
    const e=fields(field(events,String(i)),['time','duration','pitch','string','finger','direction'],path)
    number(e.time,0,3600,path+'.time')
    number(e.duration,.01,3600,path+'.duration')
    check(e.time>=end-eps && e.time+e.duration<=3600+eps,path+' overlaps, is unordered or exceeds 3600 s')
    end=e.time+e.duration
    for(const [k,min,max] of [['pitch',36,81],['string',0,3],['finger',0,4]]) {
      if(k!=='pitch' && e[k]===undefined)continue
      check(Number.isInteger(e[k]),path+'.'+k+' must be an integer')
      number(e[k],min,max,path+'.'+k)
    }
    if(e.direction===undefined)e.direction=i ? -rows[i-1].direction : 1
    check(e.direction===1 || e.direction===-1,path+'.direction must be 1 or -1')
    rows.push(e)
  }
  if(time!==undefined)number(time,0,3600,'time')
  return {rows,scaleLength,reach,maxShiftSpeed,vibrato,time}
}

// The bow is tangent to the circular crown and clears the neighbouring strings.
function stringGeometry(length) {
  const radius=.066,spacing=.016
  return tuning.map((pitch,index)=>{
    const x=(index-1.5)*spacing,z=Math.sqrt(radius*radius-x*x)
    return {index,pitch,nut:[x,length,z-radius],bridge:[x,0,z-radius],
      bowContact:[x,bowHeight,z-radius],bowAxis:[z/radius,0,-x/radius]}
  })
}
function choices(event,{scaleLength,reach}) {
  const list=[]
  for(let string=0;string<4;string++){
    if(event.string!==undefined && string!==event.string)continue
    const stop=event.pitch-tuning[string]
    if(stop<0 || stop>maxStop)continue
    const y=ordinate(scaleLength,stop)
    // An open string leaves the hand free to stay put or prepare the next stop.
    for(let position=1;position<=maxStop;position++){
      const finger=stop===0 ? 0 : stop-position+1
      if((stop!==0 && (finger<1 || finger>4)) ||
        (event.finger!==undefined && finger!==event.finger))continue
      const handY=ordinate(scaleLength,position)
      const span=finger ? handY-y : 0
      if(span>reach+eps)continue
      list.push({string,stop,finger,position,handY,y,span})
    }
  }
  return list
}

// Dynamic programming over all viable position/string/finger states per onset.
// Cost units are metres of shift plus explicit equivalent movement penalties.
function plan(config) {
  const {rows,maxShiftSpeed}=config
  const layers=[]
  for(let i=0;i<rows.length;i++){
    const next=[]
    const dt=i ? rows[i].time-rows[i-1].time : 0
    for(const c of choices(rows[i],config)){
      let best=i ? Infinity : 0,parent=-1
      if(i)for(const [k,p] of layers[i-1].entries()){
        const shift=Math.abs(p.handY-c.handY)
        if(shift>dt*maxShiftSpeed+eps)continue
        const score=p.cost+shift+.012*Math.abs(c.string-p.string)+(shift>eps ? .004 : 0)
        if(score<best){best=score;parent=k}
      }
      if(Number.isFinite(best))next.push({...c,cost:best+.001*c.finger+.0002*c.position,parent})
    }
    check(next.length,'no reachable fingering at event '+i+' (pitch, string, finger, reach or shift speed)')
    layers.push(next)
  }
  const last=layers.at(-1),path=[]
  let index=0
  for(let i=1;i<last.length;i++)if(last[i].cost<last[index].cost)index=i
  for(let i=layers.length-1;i>=0;i--){
    const c=layers[i][index]
    path[i]=c
    index=c.parent
  }
  return path
}

// Same-direction events share one stroke. At a reversal both groups share the
// same endpoint, even for very short events. Offset is measured from bow centre.
function strokes(events) {
  const groups=[]
  for(const e of events){
    let g=groups.at(-1)
    if(!g || g.direction!==e.direction){
      g={direction:e.direction,events:[],length:0}
      groups.push(g)
    }
    g.length+=e.duration
    g.events.push(e)
  }
  for(const [i,g] of groups.entries()){
    const reach=other=>Math.min(.25,.3*g.length,.3*(other?.length??g.length))
    const start=-g.direction*reach(groups[i-1]),end=g.direction*reach(groups[i+1])
    let elapsed=0
    for(const e of g.events){
      e.bowStart=start+(end-start)*elapsed/g.length
      elapsed+=e.duration
      e.bowEnd=start+(end-start)*elapsed/g.length
    }
  }
}

function poseAt(events,time) {
  number(time,0,3600,'time')
  const i=events.findIndex(e=>time>=e.time-eps && time<e.time+e.duration-eps)
  if(i<0)return null
  const e=events[i],t=Math.max(0,time-e.time),u=t/e.duration
  const displacement=e.vibrato*Math.sin(2*Math.PI*5*t)*Math.sin(Math.PI*u)**2
  const offset=e.bowStart+(e.bowEnd-e.bowStart)*u
  return {index:i,string:e.string,finger:e.finger,direction:e.direction,handPosition:e.handPosition,
    fingerContact:e.fingerContact && addScaled(e.fingerContact,[0,1,0],displacement),
    bowContact:e.bowContact,bowAxis:e.bowAxis,
    frog:addScaled(e.bowContact,e.bowAxis,offset-bowLength/2),
    tip:addScaled(e.bowContact,e.bowAxis,offset+bowLength/2)}
}

export function run(input) {
  const cfg=parse(input),strings=stringGeometry(cfg.scaleLength),path=plan(cfg)
  let travel=0,shifts=0,changes=0
  const events=path.map((c,i)=>{
    const prev=path[i-1],s=strings[c.string],[x,,z]=s.nut
    const shift=i ? Math.abs(prev.handY-c.handY) : 0
    travel+=shift
    if(shift>eps)shifts++
    if(i && prev.string!==c.string)changes++
    return {...cfg.rows[i],string:c.string,finger:c.finger,stop:c.stop,position:c.position,
      handPosition:[0,c.handY,0],span:c.span,shift,
      fingerContact:c.finger ? [x,c.y,z] : null,
      vibrato:c.finger ? Math.min(cfg.vibrato,Math.max(0,cfg.reach-c.span)) : 0,
      bowAxis:s.bowAxis,bowContact:s.bowContact}
  })
  strokes(events)
  return {strings,events,limits:{scaleLength:cfg.scaleLength,reach:cfg.reach,maxShiftSpeed:cfg.maxShiftSpeed,
    maxStop,bowLength,bowHeight,maxBowSpeed:.6},stats:{travel,shifts,changes,cost:path.at(-1).cost},
    ...(cfg.time===undefined?{}:{pose:poseAt(events,cfg.time)})}
}
