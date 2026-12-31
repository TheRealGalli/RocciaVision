// JSON interface to a constrained sliding point. The solver advances along y,
// with z up. The catalogue exposes the same motion in Vision's Y-up frame.
import {slopeRide,spline} from './core/slope-ride.js'
import {posePath} from './core/wave-path.js'

const fail=message=>{throw Error('slopeRide: '+message)}
function fields(value,names,where){
 if(!value||typeof value!=='object'||Array.isArray(value))fail(where+' must be an object')
 for(const key of Object.keys(value))if(!names.includes(key))fail('unknown '+where+' field '+key)
}
const position=r=>[r.x,r.z,r.y]
const sample=r=>({t:r.t,position:position(r),velocity:[r.vx,r.vz,r.vy],speed:r.speed,side:r.side,air:r.air,brake:r.brake})

function pathOptions(spec){
 fields(spec,['metresPerUnit','origin','count','span','radius'],'posePath')
 const {metresPerUnit,origin,count=32,span,radius}=spec
 if(!Number.isFinite(metresPerUnit)||metresPerUnit<=0)fail('posePath.metresPerUnit must be positive')
 if(!Array.isArray(origin)||origin.length!==3||!origin.every(Number.isFinite))fail('posePath.origin must be local XYZ')
 if(!Number.isInteger(count)||count<2||count>128)fail('posePath.count must be 2..128')
 if(!Number.isFinite(span)||span<.0001||span>=1)fail('posePath.span must be at least .0001 and below 1')
 if(radius!==undefined&&(!Number.isFinite(radius)||radius<=0||radius>1e5))fail('posePath.radius must be in (0,100000]')
 return {metresPerUnit,origin,count,span,radius}
}

// Include takeoff and landing even for flights shorter than one station.
// Sample the apex, or the middle of a descending arc, as space permits.
function stations(ride,end,count,gravity,warnings){
 if(!end)fail('posePath needs motion between distinct local points')
 const contacts=new Set([0,end]),peaks=[]
 for(const [i,e] of ride.events.entries()){
   if(e.t>end)break
   contacts.add(e.t)
   if(e.type==='leave'){
     const until=ride.events[i+1]?.t??end
     const apex=e.t+ride.at(e.t).vz/gravity
     peaks.push(apex>e.t&&apex<until?apex:(e.t+until)/2)
   }
 }
 if(contacts.size+peaks.length<=count)for(const t of peaks)contacts.add(t)
 else warnings.push('Increase posePath.count to retain every contact and flight arc.')
 if(contacts.size>count)return Array.from({length:count},(_,i)=>end*i/(count-1))
 const times=[...contacts].sort((a,b)=>a-b),parts=times.slice(1).map(()=>1)
 // Split the largest remaining time interval, retaining equal spacing on
 // an uninterrupted run and avoiding consecutive duplicates at contacts.
 for(let i=times.length;i<count;i++){
   let largest=0,index=0
   for(let j=0;j<parts.length;j++){
     const dt=(times[j+1]-times[j])/parts[j]
     if(dt>largest){largest=dt;index=j}
   }
   parts[index]++
 }
 const out=[]
 for(const [i,n] of parts.entries())for(let j=0;j<n;j++)out.push(times[i]+(times[i+1]-times[i])*j/n)
 return [...out,end]
}

function motionPath(ride,duration,{metresPerUnit,origin,count,span,radius},gravity,warnings){
 const clipDuration=duration/(1-span)
 // A stopped object must neither add coincident stations nor stretch the last
 // metre across the entire stationary tail. Keep the actual arrival times.
 const end=ride.events.find(e=>e.type==='stop')?.t??duration
 const points=[],at=[]
 for(const t of stations(ride,end,count,gravity,warnings)){
  const p=position(ride.at(t)).map((v,k)=>origin[k]+v/metresPerUnit)
  if(points.length&&Math.hypot(...p.map((v,k)=>v-points.at(-1)[k]))<1e-6)continue
  points.push(p)
  at.push(t/clipDuration)
 }
 if(points.length<2)fail('posePath needs motion between distinct local points')
 const path={points,at,span,...(radius===undefined?{}:{radius})}
 posePath(path) // Check the same local bounds, precision and timing as the player.
 return {posePath:path,clipDuration}
}

export function slopeCatalog(spec){
 fields(spec,['profile','line','from','speed','duration','gravity','friction','carve','jumps','stop',
   'fps','substeps','minFlight','settle','gradientStep','times','posePath'],'input')
 const {profile,line,from=profile?.[0]?.[0],speed,duration,gravity=9.80665,friction,carve,jumps,
   stop,fps=120,substeps=4,minFlight,settle,gradientStep,times=[0,duration]}=spec
 const altitude=spline(profile),lateral=line===undefined?()=>[0,0,0]:spline(line)
 if(!Array.isArray(times)||times.length>32||!times.every(t=>Number.isFinite(t)&&t>=0&&t<=duration))
   fail('times needs at most 32 values in seconds between 0 and duration')
 const path=spec.posePath===undefined?null:pathOptions(spec.posePath)
 if(stop!==undefined)fields(stop,['t','forward'],'stop')
 const ride=slopeRide({line:lateral,height:(_,forward)=>altitude(forward)[0],from,speed,duration,gravity,
   friction,carve,jumps,stop:stop===undefined?undefined:{t:stop.t,y:stop.forward},fps,substeps,minFlight,settle,gradientStep})
 const extrapolated=[],warnings=[]
 let min=from,max=from,peakSpeed=0
 for(const r of ride.rows){
   min=Math.min(min,r.y);max=Math.max(max,r.y)
   peakSpeed=Math.max(peakSpeed,r.speed)
 }
 for(const [field,stations] of Object.entries({profile,line})){
   if(!stations)continue
   const first=stations[0][0],last=stations.at(-1)[0]
   if(min<first)extrapolated.push({field,side:'before',fromForward:min,toForward:Math.min(first,max)})
   // The final sample of a straight run can exceed the last station by
   // roundoff after thousands of small increments.
   if(max-last>1e-10*Math.max(1,Math.abs(max),Math.abs(last)))extrapolated.push({field,side:'after',fromForward:Math.max(last,min),toForward:max})
 }
 if(extrapolated.length)warnings.push('Outside supplied stations. See extrapolated for forward ranges extended by end tangents.')
 if(stop){
   const rest=ride.events.find(e=>e.type==='stop')
   if(!rest)warnings.push('No stop within the requested duration.')
   else if(rest.reason==='past-target')warnings.push('The point had already passed the requested stop station.')
   else if(rest.reason==='rest'&&rest.y<stop.forward)warnings.push('The point came to rest before the requested stop station.')
 }
 const eventCount=ride.events.length
 if(eventCount>32)warnings.push('Only the first 32 events are shown. Shorten duration for fewer events.')
 const events=ride.events.slice(0,32).map(({x,y,z,...data})=>({...data,position:[x,z,y]}))
 return {units:'m, s',axes:'lateral, up, forward',duration,fps,substeps:ride.substeps,peakSpeed,eventCount,events,
   samples:times.map(t=>sample(ride.at(t))),extrapolated,warnings,...(path?motionPath(ride,duration,path,gravity,warnings):{})}
}
