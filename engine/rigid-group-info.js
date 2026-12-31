// A one-axis fracture has exactly one interface between neighbouring
// cells. A detached face belongs to neither remaining group and counts
// once in the opened total. All calculations precede the display scale.
import {boxInertia} from './core/rigid-box.js'

const check=(ok,message)=>{if(!ok)throw Error('rigid.groupInfo: '+message)}
export function checkGroupInfo(option,fracture){
 if(option===false)return
 check(fracture?.mode==='groups','requires fracture.mode groups')
 if(option===true)return
 check(option&&typeof option==='object'&&!Array.isArray(option)&&Object.keys(option).length>0&&
   Object.keys(option).every(k=>k==='after'||k==='geometry')&&
   (option.geometry===undefined||typeof option.geometry==='boolean')&&
   (option.after===undefined||Number.isInteger(option.after)&&option.after>=0&&option.after<=31),
   'expected a boolean or {after?:0..31,geometry?:boolean}')
}

export function rigidGroupInfo(report,log,option,design,exchange,massSource,size){
 const {firstPart}=report.fracture
 const {history,final,masses,areas,capacities,tick}=log
 const end=option.after===undefined,after=end?history.length:option.after
 check(after<=history.length,'only '+history.length+' detachments occurred')
 const usage=end?final:after?history[after-1]:null
 // Never combine a metric length with a mass whose scale is unknown.
 const si=!!design||exchange?.kilogramsPerUnit!==undefined
 const kg=si&&!design?exchange.kilogramsPerUnit:1
 const m=si&&!design?exchange.metresPerUnit:1
 const areaScale=m*m,energyScale=kg*m*m
 function scale(x,s){
   const y=x*s
   check(Number.isFinite(y)&&(x===0||y!==0),'conversion outside numeric range')
   return y
 }
 const groups=[],opened={faces:0,area:0,absorbed:0}
 let group,mass=0,capacity=0,absorbed=0,remaining=0
 for(let i=0;i<masses.length;i++){
   if(!group){
     group={parts:[],mass:0,faces:0,area:0,capacity:0,absorbed:0,remaining:0}
     groups.push(group)
   }
   const cell=scale(masses[i],kg)
   group.parts.push(firstPart+i)
   group.mass+=cell
   mass+=cell
   if(i===masses.length-1)break
   const used=usage?.[i]??0
   const a=scale(areas[i],areaScale),total=scale(capacities[i],energyScale)
   const cost=scale(used,energyScale),free=scale(capacities[i]-used,energyScale)
   capacity+=total
   absorbed+=cost
   remaining+=free
   if(used===capacities[i]){
     opened.faces++
     opened.area+=a
     opened.absorbed+=cost
     group=null
   }else{
     group.faces++
     group.area+=a
     group.capacity+=total
     group.absorbed+=cost
     group.remaining+=free
   }
 }
 check([mass,capacity,absorbed,remaining,opened.area,...groups.map(g=>g.area)].every(Number.isFinite),
   'totals outside numeric range')
 if(option.geometry){
   // Coordinates in the original material frame, not the current pose.
   // Uniform mass and contiguous one-axis cuts make each island a box.
   const axis=log.axis,cuts=report.fracture.cuts?.[axis]
   const edge=i=>i===0?0:i===masses.length?1:cuts?cuts[i-1]:i/masses.length
   for(const g of groups){
     const lo=edge(g.parts[0]-firstPart),hi=edge(g.parts.at(-1)-firstPart+1)
     g.size=size.map((x,k)=>scale(k===axis?x*(hi-lo):x,m))
     g.localCenter=[0,0,0]
     g.localCenter[axis]=scale(size[axis]*.5*(lo-(1-hi)),m)
     g.inertia=boxInertia(g.mass,g.size)
     check(g.inertia.every(v=>Number.isFinite(v)&&v>0),'inertia outside numeric range')
   }
 }
 return {unit:si?'SI':'solver',massSource,after,tick:end?tick:after?report.breaks[after-1].tick:0,
   mass,capacity,absorbed,remaining,opened,groups}
}
