// Optional post-process. Input tracks already omit stationary tails and
// fixed parts. Neither the solver nor the geometry sees reduced poses.
import {reduceRigidTrack} from './core/rigid-reduce.js'
export {reductionOptions} from './core/rigid-reduce.js'

const same=(a,b)=>a.every((x,k)=>x===b[k])

function protectedSamples(track,contacts,intactUntil){
 const {poses,times,fps}=track
 const locked=[]
 let contact=0
 for(let i=0;i<poses.length;i++){
   const t=times?times[i]:i/fps
   const impact=contacts[contact]===i
   if(impact)contact++
   // A stationary pause must not turn into a slow drift, even with very
   // loose tolerances. Pin only the two ends of each constant run.
   const boundary=i>0&&i<poses.length-1&&
     same(poses[i-1],poses[i])!==same(poses[i],poses[i+1])
   if(impact||boundary||t<=intactUntil+1e-9)locked.push(i)
 }
 return locked
}

export function reduceScene(scene,options,contacts){
 const {motion,tracks,report}=scene
 const {fracture,breaks,at}=report
 const stats={beforePoses:report.poses,beforeBytes:0,afterBytes:0,checks:0,
   maxPosition:0,maxAngle:0,reduced:0,budgetSkipped:0}
 const seen=new Set()
 for(const {firstPart,rigid} of motion){
   if(seen.has(rigid))continue
   seen.add(rigid)
   const track=tracks[rigid]
   // Reducing cells independently before detachment could open false seams
   // on a turning box, even if each centre is within the user's tolerance.
   const cell=fracture&&firstPart>=fracture.firstPart&&firstPart<fracture.firstPart+fracture.count
   const intactUntil=cell?(breaks.length?breaks.at(-1).detachedAt-at:Infinity):-Infinity
   const locked=protectedSamples(track,contacts,intactUntil)
   const result=reduceRigidTrack(track,{...options,locked,maxChecks:options.maxChecks-stats.checks})
   tracks[rigid]=result.track
   stats.beforeBytes+=result.beforeBytes
   stats.afterBytes+=result.afterBytes
   stats.checks+=result.checks
   stats.maxPosition=Math.max(stats.maxPosition,result.maxPosition)
   stats.maxAngle=Math.max(stats.maxAngle,result.maxAngle)
   if(result.reason==='reduced')stats.reduced++
   if(result.reason==='budget')stats.budgetSkipped++
 }
 report.poses=tracks.reduce((sum,t)=>sum+t.poses.length,0)
 report.reduction=stats
}
