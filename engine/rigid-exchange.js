// Portable contacts from rigidScene. Points start in solver space, before
// any RVP display scale, model transform or camera. No project I/O or runtime.
const check=(ok,message)=>{if(!ok)throw Error('rigid exchange: '+message)}
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)
const positive=x=>Number.isFinite(x)&&x>0
const integer=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max
const xyz=v=>Array.isArray(v)&&v.length===3&&Array.from(v).every(Number.isFinite)
const id=x=>Number.isSafeInteger(x)||typeof x==='string'&&x.length>0&&x.length<=128
const epsilon=1e-9

// An intact box occupies the union of its eventual fragment parts. Null is
// the floor. An invisible collider has a real body ID but no drawable part.
function partIndex({parts,hidden=[],fracture}){
 check(Array.isArray(parts)&&parts.length>=1&&Array.isArray(hidden)&&parts.length+hidden.length<=64,'invalid part table')
 const ids=new Map([[null,[]]]),used=new Set(),fragments=new Set()
 for(const row of parts){
   check(obj(row)&&id(row.id)&&!ids.has(row.id),'invalid or duplicate body ID')
   check(integer(row.part,0,0xffffff)&&!used.has(row.part),'invalid or duplicate part')
   ids.set(row.id,[row.part]);used.add(row.part)
 }
 for(const body of hidden){
   check(id(body)&&!ids.has(body),'invalid or duplicate hidden body')
   ids.set(body,[])
 }
 if(fracture!==undefined){
   check(obj(fracture)&&id(fracture.body)&&!ids.has(fracture.body),'invalid fracture body')
   const {body,firstPart,count}=fracture
   check(integer(count,2,32)&&integer(firstPart,0,0x1000000-count),'invalid fracture range')
   const group=Array.from({length:count},(_,i)=>firstPart+i)
   for(const part of group){
     const key='fragment-'+part
     check(ids.get(key)?.[0]===part,'missing or mismatched fragment '+part)
     fragments.add(key)
   }
   ids.set(body,group)
 }
 return (key,tick,split)=>{
   check(ids.has(key),'unknown body ID')
   if(fragments.has(key))check(tick>split,'fragment before separation')
   if(key===fracture?.body)check(tick<=split,'intact body after separation')
   return ids.get(key).slice()
 }
}

// metresPerUnit and kilogramsPerUnit refer to solver length and mass.
// origin is the XYZ location of the solver origin in metres (+Y up).
// sampleTime is the retained end of the contact tick, not a film frame.
// Normal points from B to A or, for a break, from the support to the body.
export function rigidExchange(report,options={}){
 check(obj(options)&&Object.keys(options).every(k=>['metresPerUnit','origin','kilogramsPerUnit'].includes(k)),'invalid options')
 const {metresPerUnit,origin=[0,0,0],kilogramsPerUnit}=options
 check(positive(metresPerUnit)&&xyz(origin),'positive metresPerUnit and finite origin required')
 const mass=kilogramsPerUnit!==undefined
 check(!mass||positive(kilogramsPerUnit),'positive kilogramsPerUnit required')
 check(obj(report),'expected a rigidScene report')
 const {at,seconds,hz,fps,events,breaks,diagnostics,fracture}=report
 check(Number.isFinite(at)&&at>=0&&positive(seconds)&&at+seconds<=900+epsilon,'invalid simulation interval')
 check(integer(hz,1,10000)&&Number.isFinite(fps)&&fps>=1&&fps<=480&&Math.abs(hz/fps-Math.round(hz/fps))<1e-8,'invalid clock')
 const steps=Math.floor(seconds*hz+1e-8)
 check(integer(steps,1,100000),'invalid step count')
 const progressive=fracture?.progressive===true
 check(!progressive||fracture.mode==='groups','progressive needs groups')
 const maxBreaks=progressive?fracture.count-1:fracture?1:0
 check(Array.isArray(events)&&events.length<=50000&&Array.isArray(breaks)&&breaks.length<=maxBreaks,'invalid event lists')
 const totalImpacts=diagnostics?.impacts
 check(Number.isSafeInteger(totalImpacts)&&totalImpacts>=Math.max(events.length,breaks.length),'invalid impact count')
 const truncated=events.length<totalImpacts
 const partsFor=partIndex(report),split=breaks.length?breaks[0]?.tick:Infinity
 const scale=(value,factor)=>{
   const result=value*factor
   check(Number.isFinite(result)&&(value===0||result!==0),'metric conversion out of range')
   return result
 }
 const impulseScale=mass?kilogramsPerUnit*metresPerUnit:undefined
 const energyScale=mass?impulseScale*metresPerUnit:undefined
 check(!mass||positive(impulseScale)&&positive(energyScale),'unit conversion out of range')
 function contact(entry){
   check(obj(entry)&&integer(entry.tick,1,steps)&&Number.isFinite(entry.time),'invalid contact tick or time')
   const {tick,time,point,normal,impulse}=entry
   const sampleTime=at+tick/hz,delay=sampleTime-time
   check(time>=at&&time<=at+seconds+epsilon&&delay>=-epsilon&&delay<=1/hz+epsilon,'contact outside its tick')
   check(xyz(point)&&xyz(normal)&&Math.abs(Math.hypot(...normal)-1)<=1e-6,'finite point and unit normal required')
   check(positive(impulse),'positive impulse required')
   const pointMetres=point.map((x,i)=>origin[i]+scale(x,metresPerUnit))
   check(xyz(pointMetres),'point out of range')
   return {tick,time,localTime:time-at,sampleTime,sampleError:Math.max(0,delay),
     pointMetres,normal:normal.slice(),...(mass?{impulseNs:scale(impulse,impulseScale)}:{})}
 }
 const impacts=Array.from(events,(e,i)=>{
   const data=contact(e)
   check(!i||e.time>=events[i-1].time&&e.tick>=events[i-1].tick,'contacts out of order')
   check(e.a!==null&&e.a!==e.b&&positive(e.speed),'invalid impact')
   return {...data,a:e.a,b:e.b,partsA:partsFor(e.a,e.tick,split),partsB:partsFor(e.b,e.tick,split),
     speedMps:scale(e.speed,metresPerUnit)}
 })
 const failures=Array.from(breaks,(b,index)=>{
   const data=contact(b)
   const {body,on,detachedAt,energy,threshold,separationEnergy}=b
   const remaining=b.remainingBefore??threshold
   check((index||body===fracture.body)&&body!==on&&Number.isFinite(detachedAt)&&Math.abs(detachedAt-data.sampleTime)<=epsilon,'invalid separation')
   check(positive(energy)&&positive(threshold)&&positive(remaining)&&remaining<=threshold,'invalid fracture energy')
   const partial=b.partial===true
   let sourceParts
   check(index||b.sourceParts===undefined,'invalid initial source parts')
   if(index||partial){
     check(fracture.mode==='groups'&&(index||energy<remaining)&&separationEnergy===0&&
       Array.isArray(b.groups)&&b.groups.length>=2&&b.groups.length<=fracture.count&&
       (partial?b.groups.length<fracture.count:b.groups.length===fracture.count),'invalid partial separation')
     let offset=0
     for(const g of b.groups){
       check(Array.isArray(g)&&g.length&&g.length<=fracture.count,'invalid group')
       for(const id of g)check(id===fracture.firstPart+offset++,'invalid group order')
     }
     check(offset===fracture.count,'incomplete group list')
     if(index){
       const prior=breaks[index-1],prev=prior.groups
       check(prior.partial===true&&b.tick>=prior.tick&&b.time>=prior.time&&threshold===prior.threshold&&
         b.groups.length>prev.length,'invalid progressive separation')
       const part=partsFor(body,b.tick,split)[0]
       const source=prev.find(g=>g.includes(part))
       check(source?.length>1&&body==='fragment-'+part&&
         !prev.some(g=>g.some(p=>on==='fragment-'+p)),'invalid breaking group')
       // Infer the source for older progressive reports. Reject stale or
       // reordered memberships from consumers editing their own copies.
       if(b.sourceParts!==undefined)check(Array.isArray(b.sourceParts)&&b.sourceParts.length===source.length&&
         source.every((id,i)=>b.sourceParts[i]===id),'inconsistent source parts')
       sourceParts=source.slice()
       // Only the struck connected component can subdivide. Its neighbours
       // must survive with the same IDs and cannot reconnect across a gap.
       const sizes=new Map(b.groups.map(g=>[g[0],g.length]))
       for(const g of prev)if(g!==source)check(sizes.get(g[0])===g.length,'unrelated group changed')
       check(positive(b.absorbed)&&b.absorbed<=energy&&b.absorbed<=remaining+epsilon&&
         (partial||Math.abs(remaining-b.absorbed)<=epsilon*Math.max(1,threshold)),'invalid group work')
     }
   }else check(b.groups===undefined&&energy>=remaining&&Number.isFinite(separationEnergy)&&
      separationEnergy>=0&&separationEnergy<=energy-remaining+epsilon,'invalid fracture energy')
   // An optional group of simultaneous contacts shares this time and
   // source. A preview may omit some or all of the corresponding events.
   let contributors
   if(b.contributors!==undefined){
     check(progressive&&Array.isArray(b.contributors)&&b.contributors.length>=2&&
       b.contributors.length<=Math.min(64,totalImpacts),'invalid contributors')
     let total=0,representative=false
     const seen=new Set()
     contributors=Array.from(b.contributors,c=>{
       check(obj(c)&&positive(c.energy)&&!seen.has(c.on),'invalid contribution')
       const parts=partsFor(c.body,b.tick,split),support=partsFor(c.on,b.tick,split)
       check(index?parts.length===1&&sourceParts.includes(parts[0]):c.body===body,'invalid contributor body')
       check(c.on!==fracture.body&&!support.some(p=>p>=fracture.firstPart&&
         p<fracture.firstPart+fracture.count),'invalid contributor support')
       const matching=events.some(e=>e.tick===b.tick&&e.time===b.time&&
         ((e.a===c.body&&e.b===c.on)||(e.b===c.body&&e.a===c.on)))
       check(matching||truncated&&(!events.length||events.at(-1).time<=b.time),'missing contribution')
       if(c.body===body&&c.on===on)representative=true
       seen.add(c.on)
       total+=c.energy
       return {body:c.body,on:c.on,...(mass?{energyJ:scale(c.energy,energyScale)}:{})}
     })
     check(representative&&Math.abs(total-energy)<=epsilon*energy,'inconsistent contribution total')
   }
   // The trigger may fall beyond the preview. Never invent a missing hit.
   const hit=events.find(e=>e.tick===b.tick&&e.time===b.time&&
     ((e.a===body&&e.b===on)||(e.b===body&&e.a===on)))
   if(hit){
     check(hit.impulse===b.impulse&&hit.point.every((v,k)=>v===b.point[k])&&
       hit.normal.every((v,k)=>Math.abs((hit.a===body?v:-v)-b.normal[k])<=1e-6),'inconsistent fracture contact')
   }else check(truncated&&(!events.length||events.at(-1).time<=b.time),'missing fracture contact')
   return {...data,body,on,parts:partsFor(body,b.tick,split),supportParts:partsFor(on,b.tick,split),
     detachedAt,...(contributors?{contributors}:{}),...(index?{sourceParts}:{}),...(partial?{partial:true}:{}),...(b.groups?{groups:b.groups.map(g=>g.slice())}:{}),
     ...(index&&mass?{absorbedJ:scale(b.absorbed,energyScale)}:{}),...(mass?{energyJ:scale(energy,energyScale),thresholdJ:scale(threshold,energyScale),
       remainingBeforeJ:scale(remaining,energyScale),separationEnergyJ:scale(separationEnergy,energyScale)}:{})}
 })
 return {format:'vision-rigid-events-1',at,seconds,hz,fps,metresPerUnit,origin:origin.slice(),
   ...(mass?{kilogramsPerUnit}:{}),totalImpacts,truncated,events:impacts,breaks:failures}
}
