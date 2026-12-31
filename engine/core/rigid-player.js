// Portable playback for other local clients. No Node, GPU, project access,
// music or physics solver. Coordinates are in the rest model's own frame.
import {compileRigidPose} from './rigid-pose.js'
import {writeRigidPoseInto} from './rigid-pose-buffer.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid player: '+message)}
const part=n=>Number.isSafeInteger(n)&&n>=0&&n<=0xffffff
const finite=Number.isFinite
const point=p=>p?.length===3&&finite(p[0])&&finite(p[1])&&finite(p[2])
const format='vision-rigid-motion-1'

const compactFormat='vision-rigid-motion-2'
const index=(n,list)=>Number.isSafeInteger(n)&&n>=0&&n<list.length

// Compare exact numeric samples. Matching the endpoints alone could
// erase different paths between them. The solver bounds tracks at 32.
const identical=(a,b)=>a===b||a.length===b.length&&a.every((x,i)=>Object.is(x,b[i]))
const samePivots=(a,b)=>a===b||a&&b&&a.length===b.length&&a.every((p,i)=>identical(p,b[i]))
const sameCurve=(a,b)=>samePivots(a.pivots,b.pivots)&&a.clock===b.clock&&a.fps===b.fps&&a.poses.length===b.poses.length&&
 a.poses.every((p,i)=>identical(p,b.poses[i]))

// The first format embeds each part's track for older clients. JSON
// cannot retain object aliases, so the second uses explicit references.
export function rigidMotion({tracks,motion,report},options={}){
 check(options&&typeof options==='object'&&!Array.isArray(options)&&
   Object.keys(options).every(k=>k==='compact'),'expected {compact?}')
 const {compact=false}=options
 check(typeof compact==='boolean','compact must be boolean')
 return structuredClone(motionDocument({tracks,motion,report},compact))
}

// Return only part references and counts. Use the exporter's exact table
// after pose reduction, without cloning poses or serializing their JSON.
export function rigidMotionInfo(scene){
 const doc=motionDocument(scene,true)
 const tracks=doc.tracks.map(()=>[]),still=[]
 let expandedPoses=0
 for(const p of doc.parts){
   if(p.track===undefined)still.push(p.part)
   else{
     tracks[p.track].push(p.part)
     expandedPoses+=doc.tracks[p.track].poses.length
   }
 }
 const poses=doc.tracks.reduce((n,t)=>n+t.poses.length,0)
 return {tracks,still,poses,expandedPoses,clocks:doc.clocks.length}
}

function motionDocument({tracks,motion,report},compact){
 const {at,seconds,units,origin}=report
 const byPart=new Map()
 for(const {firstPart,rigid} of motion){
   check(index(rigid,tracks)&&!byPart.has(firstPart),'invalid motion binding')
   byPart.set(firstPart,compact?rigid:tracks[rigid])
 }
 const parts=report.parts.map(({id,part})=>({id,part,...(byPart.has(part)?{track:byPart.get(part)}:{})}))
 // The original readers validate track keys strictly. Keep the optional
 // interpolation correction outside those records in both wire formats.
 if(!compact){
   for(const p of parts)if(p.track?.pivots){
     const {pivots,...track}=p.track
     p.track=track
     p.pivots=pivots
   }
   return {format,at,seconds,units,origin,parts}
 }
 const clocks=[],table=[]
 const indices=tracks.map(t=>{
   check(t.at===at,'inconsistent track start')
   const row={fps:t.fps,poses:t.poses}
   if(t.pivots)row.pivots=t.pivots
   if(t.times!==undefined){
     const clock=clocks.findIndex(times=>identical(times,t.times))
     row.clock=clock<0?clocks.push(t.times)-1:clock
   }
   const shared=table.findIndex(other=>sameCurve(other,row))
   return shared<0?table.push(row)-1:shared
 })
 for(const p of parts)if(p.track!==undefined)p.track=indices[p.track]
 const doc={format:compactFormat,at,seconds,units,origin,parts,tracks:table,clocks}
 if(table.some(t=>t.pivots)){
   doc.pivots=table.map(t=>t.pivots??null)
   for(const t of table)delete t.pivots
 }
 return doc
}

export function createRigidPlayer(doc){
 const compact=doc?.format===compactFormat
 check(compact||doc?.format===format,'unknown format')
 const {at,seconds,parts,units,origin,tracks,clocks}=doc
 check(finite(at)&&at>=0&&finite(seconds)&&seconds>0&&at+seconds<=900+1e-9,'invalid time span')
 check(finite(units)&&units>0&&point(origin),'invalid coordinates')
 check(Array.isArray(parts)&&parts.length>0&&parts.length<=64,'invalid part list')
 if(compact)check(Array.isArray(tracks)&&tracks.length<=32&&Array.isArray(clocks)&&
   clocks.length<=tracks.length,'invalid track or clock table')
 if(doc.pivots!==undefined)check(compact&&Array.isArray(doc.pivots)&&doc.pivots.length===tracks.length&&
   Array.from(doc.pivots).every(p=>p===null||Array.isArray(p)),'invalid pivot table')
 const slots=new Map(),ids=new Set(),curves=[],owners=new Map(),usedClocks=new Map()
 const mirror=new Int16Array(parts.length).fill(-1)
 let count=0,moving=0
 for(const p of parts){
   check(part(p?.part)&&!slots.has(p.part),'unknown or duplicate part')
   check((Number.isSafeInteger(p.id)||typeof p.id==='string'&&p.id.length>0&&p.id.length<=128)&&!ids.has(p.id),'invalid or duplicate ID')
   slots.set(p.part,curves.length)
   ids.add(p.id)
   if(p.pivots!==undefined)check(!compact&&p.track&&p.track.pivots===undefined,'invalid part pivots')
   if(p.track===undefined){curves.push(null);continue}
   check(++moving<=32,'too many poses or moving parts')
   let clock,track=p.track
   if(compact){
     check(index(p.track,tracks),'invalid track index')
     if(owners.has(p.track)){
       mirror[curves.length]=owners.get(p.track)
       curves.push(null)
       continue
     }
     owners.set(p.track,curves.length)
     const raw=tracks[p.track]
     check(raw&&typeof raw==='object'&&!Array.isArray(raw)&&
       Object.keys(raw).every(k=>['fps','poses','clock'].includes(k)),'invalid shared track')
     track={at,fps:raw.fps,poses:raw.poses}
     if(raw.clock!==undefined){
       check(index(raw.clock,clocks)&&Array.isArray(clocks[raw.clock]),'invalid clock index')
       clock=raw.clock
       track.times=clocks[raw.clock]
     }
   }
   const pivots=compact?doc.pivots?.[p.track]??undefined:p.pivots
   if(pivots!==undefined)track={...track,pivots}
   const {poses}=track??{}
   check(Array.isArray(poses)&&track.at===at,'invalid track')
   count+=poses.length
   check(count<=10000,'too many poses or moving parts')
   const curve=compileRigidPose(track,'part '+p.part)
   check((curve.times?.at(-1)??(poses.length-1)/curve.fps)<=seconds+1e-8,'track exceeds duration')
   if(clock!==undefined){
     // All table tracks have the same absolute origin. Interpolate each
     // irregular timeline once per seek, even across different curves.
     if(!usedClocks.has(clock))usedClocks.set(clock,{times:curve.times,time:NaN,index:0})
     curve.sharedClock=usedClocks.get(clock)
     curve.times=curve.sharedClock.times
   }
   curves.push(curve)
 }
 if(compact)check(owners.size===tracks.length&&usedClocks.size===clocks.length,'unused track or clock')
 const matrices=new Float64Array(12*curves.length)
 const partIds=Object.freeze(parts.map(p=>p.part))
 const slot=id=>{
   const index=slots.get(id)
   check(index!==undefined,'unknown part '+id)
   return index
 }
 let last
 // The matrix buffer belongs to this player and is updated in place.
 // Sampling a different instant always starts from the original poses.
 function sample(time){
   check(finite(time),'expected video seconds')
   const t=Math.max(at,Math.min(time,at+seconds))
   if(last===t)return matrices
   for(let i=0;i<curves.length;i++){
     // Owners always precede their aliases, even for reordered parts.
     if(curves[i])writeRigidPoseInto(curves[i],t,matrices,i*12)
     else if(mirror[i]>=0){
       const src=mirror[i]*12
       matrices.copyWithin(i*12,src,src+12)
     }
   }
   last=t
   return matrices
 }
 for(let i=0;i<curves.length;i++)if(!curves[i]&&mirror[i]<0){
   for(let k=0;k<3;k++)matrices[12*i+5*k]=1
 }
 sample(at)
 // Transform a marker or a direction. The inverse maps an observed point
 // back to the material it touched. Input and output may be the same vector.
 function transform(id,p,out=[0,0,0],{inverse=false,direction=false}={}){
   const b=slot(id)*12,m=matrices
   check(point(p)&&out?.length===3,'expected XYZ')
   const shift=inverse&&!direction
   const x=p[0]-(shift?m[b+3]:0),y=p[1]-(shift?m[b+7]:0),z=p[2]-(shift?m[b+11]:0)
   for(let k=0;k<3;k++){
     const j=b+4*k
     out[k]=inverse?m[b+k]*x+m[b+k+4]*y+m[b+k+8]*z:
       m[j]*x+m[j+1]*y+m[j+2]*z+(direction?0:m[j+3])
   }
   return out
 }
 return {at,seconds,units,origin:Array.from(origin),partIds,slot,sample,transform}
}
