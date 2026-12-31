// A view of eligible fracture impacts. The local contact-work estimate
// is an upper bound, not a second source of kinetic energy.
// Retain the same small set of raw scalars for a complete scene and
// for a launch that never produced pose curves or a fragment history.
export function workSummary(damage,breaks,log){
 if(!log)return
 const separation=breaks.reduce((sum,b)=>sum+b.separationEnergy,0)
 return {...log,hits:damage.hits,absorbed:damage.absorbed,separation}
}

export function rigidWorkInfo(report,log,fracture,design,exchange){
 return projectWork(workSummary(report.damage,report.breaks,log),fracture,design,exchange)
}

export function projectWork(log,fracture,design,exchange){
 const si=!!design||exchange?.kilogramsPerUnit!==undefined
 const factor=si&&!design?exchange.kilogramsPerUnit*exchange.metresPerUnit*exchange.metresPerUnit:1
 function scale(x){
   const y=x*factor
   if(!Number.isFinite(y)||y<0||x!==0&&y===0)throw Error('rigid.workInfo: energy outside numeric range')
   return y
 }
 const {eligible,normal,limited,available,skipped,hits,absorbed,separation}=log
 const mode=fracture.accumulate?'cumulative':fracture.mode==='groups'?'last':'peak'
 // A non-accumulating estimate discards previous damage. The skipped
 // fraction is included in dissipation, never available for another cut.
 const dissipated=Math.max(skipped,available-absorbed-separation)
 return {unit:si?'SI':'solver',mode,eligible,hits,normal:scale(normal),
   limited:scale(limited),available:scale(available),skipped:scale(skipped),
   absorbed:scale(absorbed),separation:scale(separation),dissipated:scale(dissipated)}
}
