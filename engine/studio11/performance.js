// Local seconds, Y up. Source ownership is resolved before applying delays.
import {json, record, number, integer, readAV, clipTime} from '../toolkit/sync/av.js'
import {ns} from '../toolkit/sync/cues.js'
import {goodName} from '../formula.js'

export const example = {
  duration:2, fps:24, time:0.3, cues:[0.25,[1.25,0.5]],
  mappings:[
    {target:'rotation.y',amp:45,attack:0.05,decay:0.35,shape:'smoothstep'},
    {target:'scale',amp:0.15,attack:0.05,decay:0.25},
    {target:'particles.intensity',amp:0.8,attack:0.05,decay:0.3},
    {target:'light.0.power',base:2,amp:8,attack:0.05,hold:0.05,decay:0.1}
  ]
}

function requireValue(ok, message) {
  if (!ok) throw new RangeError(message)
}

function source(input) {
  const {av,cues}=input
  requireValue((av===undefined)!==(cues===undefined),'choose exactly one of av or cues')
  if (av!==undefined) {
    record(av,'av',['score','timing','verification','version'])
    record(av.score,'av.score')
    record(av.timing,'av.timing')
    requireValue(input.duration===undefined && input.fps===undefined,'av supplies duration and fps')
    const {events,clock,identity}=readAV(av)
    // Published score marks already use local seconds. A mark and a timing
    // channel may share a name, so keep their lookup keys disjoint.
    const {events:marks=[]}=av.score
    requireValue(Array.isArray(marks) && marks.length<=50000,'expected up to 50000 score events')
    for (const mark of marks) {
      record(mark,'score event')
      requireValue(typeof mark.id==='string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/.test(mark.id),'invalid event id')
      const key='event:'+mark.id
      requireValue(!events.has(key),'duplicate event id '+mark.id)
      const at=number(mark.at,0,clock.duration,'event.at')
      requireValue(at<clock.duration,'event.at must precede the end of the clip')
      events.set(key,[[ns(at),1]])
    }
    return {events,clock,source:{kind:'av',...identity}}
  }
  const {duration,fps=30}=input
  number(duration,0.001,36000,'duration')
  number(fps,1,240,'fps')
  const clock={duration,fps,start:0,frames:Math.round(duration*fps)}
  requireValue(clock.frames>0,'duration rounds to zero frames')
  const channels=Array.isArray(cues) ? {tap:cues} : cues
  record(channels,'cues')
  const events=new Map()
  integer(Object.keys(channels).length,1,128,'cue channels')
  let count=0
  for (const [name,list] of Object.entries(channels)) {
    goodName(name,'cues')
    requireValue(Array.isArray(list) && (count+=list.length)<=50000,'expected lists with at most 50000 cues total')
    const rows=[]
    let previous=0
    for (const cue of list) {
      requireValue(typeof cue==='number'||(Array.isArray(cue)&&cue.length===2),'expected seconds or [seconds,level]')
      const [at,level]=Array.isArray(cue)?cue:[cue,1]
      previous=number(at,previous,duration,'ordered cue seconds')
      number(level,0,1e6,'cue level')
      const local=clipTime(at,clock)
      if (local!==null) rows.push([ns(local),level])
    }
    events.set(name,rows)
  }
  return {events,clock,source:{kind:'cues'}}
}

// [unit, minimum, maximum, rest value]
function limits(target) {
  requireValue(typeof target==='string' && target.length<=32,'invalid target')
  if (/^rotation\.[xyz]$/.test(target)) return ['deg',-360000,360000,0]
  if (target==='scale') return ['factor',0.001,1000,1]
  if (target==='particles.intensity') return ['normalized',0,1,0]
  if (/^light\.([0-9]|[12][0-9]|3[01])\.power$/.test(target)) return ['scenePower',0,1e6,0]
  throw new RangeError('unknown target '+target)
}

function compile(mapping,events,budget) {
  record(mapping,'mapping',['target','hit','event','base','amp','attack','hold','decay','delay','combine','shape'])
  const {target,hit='tap',event,amp=1,attack=0,hold=0,decay=0.2,delay=0,combine='max',shape='linear'}=mapping
  const [unit,min,max,rest]=limits(target)
  const {base=rest}=mapping
  number(base,min,max,'base of '+target)
  number(amp,-1e6,1e6,'amp')
  requireValue(event===undefined || (typeof event==='string' && !('hit' in mapping)),'select either event or hit')
  const key=event===undefined ? hit : 'event:'+event
  requireValue(typeof hit==='string' && !hit.includes(':') && events.has(key),'unknown event or hit channel for '+target)
  requireValue(combine==='max'||combine==='sum','combine must be max or sum')
  requireValue(shape==='linear'||shape==='smoothstep','shape must be linear or smoothstep')
  const rows=events.get(key)
  const shift=ns(number(delay,-3600,3600,'delay'))
  const rise=ns(number(attack,0,3600,'attack'))
  const plateau=rise+ns(number(hold,0,3600,'hold'))
  const length=plateau+ns(number(decay,1e-9,3600,'decay'))

  function value(tick) {
    const at=tick-shift
    // Find the first live envelope. Queries may arrive in any order.
    let lo=0, hi=rows.length
    while (lo<hi) {
      const mid=(lo+hi)>>>1
      if (rows[mid][0]<=at-length) lo=mid+1
      else hi=mid
    }
    let level=0
    for (let i=lo;i<rows.length && rows[i][0]<=at;i++) {
      requireValue(++budget.visits<=1048576,'too many overlapping envelopes, reduce frames or cues')
      const age=at-rows[i][0]
      const u=age<rise ? age/rise : age<=plateau ? 1 : (length-age)/(length-plateau)
      const v=rows[i][1]*(shape==='linear' ? u : u*u*(3-2*u))
      level=combine==='sum'?level+v:Math.max(level,v)
    }
    return Math.max(min,Math.min(max,base+amp*level))
  }
  return {target,unit,value}
}

function evaluate(input,live=false) {
  json(input)
  record(input,'input',['av','cues','duration','fps','time','fromFrame','frames','mappings'])
  const {events,clock,source:origin}=source(input)
  const {duration,fps}=clock
  const {time=0,fromFrame=0,frames=clock.frames-fromFrame,mappings}=input
  requireValue(number(time,0,duration,'time')<duration,'time must precede the end of the clip')
  integer(fromFrame,0,clock.frames-1,'fromFrame')
  integer(frames,1,Math.min(4096,clock.frames-fromFrame),'frames')
  requireValue(Array.isArray(mappings) && mappings.length>=1 && mappings.length<=32,'expected 1..32 mappings')
  requireValue(frames*mappings.length<=65536,'too many mapped samples, reduce frames')
  const units={}, budget={visits:0}
  const controls=mappings.map(mapping=>{
    const control=compile(mapping,events,budget)
    requireValue(!Object.hasOwn(units,control.target),'duplicate target '+control.target)
    units[control.target]=control.unit
    return control
  })
  function valuesAt(seconds) {
    const tick=ns(seconds), values={}
    for (const control of controls) values[control.target]=control.value(tick)
    return values
  }
  if(live)return {duration,fps,valuesAt}
  const values=valuesAt(time)
  const samples=Array.from({length:frames},(_,i)=>{
    const frame=fromFrame+i, seconds=frame/fps
    return {frame,time:seconds,values:valuesAt(seconds)}
  })
  return {schema:'roccia.performance/1',source:origin,clock:{start:clock.start,duration,fps,frames:clock.frames},
    units,time,values,samples}
}

export function run(input) {
  try { return evaluate(input) }
  catch (error) { throw new Error('performance: '+error.message.replace(/^sync: /,''),{cause:error}) }
}

export function sampler(input){return evaluate({...input,time:0,fromFrame:0,frames:1},true)}
