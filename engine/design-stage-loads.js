// Nominal change of gravitational potential under rigid translation.
// Use the mass model of the solved solids, independent of display scale.
// Only the moving group needs known densities for an individual stage.
import {movingCenter,sum} from './design-mass.js'
import {add,sub} from './design-geometry.js'

export function stageLoads(parts,physical,plan){
 const {unit,steps,assemble}=plan
 const metres={mm:.001,cm:.01,m:1}[unit],gravityMps2=9.81
 const byName=new Map(parts.map((part,i)=>[part.name,{part,row:physical[i]}]))
 let complete=true,heaviestStep=null
 for(const [index,step] of steps.entries()){
   const group=step.parts.map(name=>byName.get(name))
   const missing=group.filter(g=>g.part.density===undefined).map(g=>g.part.name)
   if(missing.length){
     complete=false
     step.load={missing}
     continue
   }
   const solids=group.map(g=>g.part),rows=group.map(g=>g.row)
   const massKg=sum(group,g=>g.row.volume*metres**3*g.part.density)
   const weightN=massKg*gravityMps2
   const center=movingCenter(solids,rows,unit)(solids).map(x=>x/metres)
   const startCenter=assemble?sub(center,step.shift):center
   const endCenter=assemble?center:add(center,step.shift)
   const deltaPotentialJ=weightN*(step.shift[1]*metres)
   step.load={massKg,weightN,deltaPotentialJ,startCenter,endCenter}
   if(heaviestStep===null||massKg>steps[heaviestStep].load.massKg)heaviestStep=index
 }
 const result={gravityMps2,complete,heaviestStep:null,liftJ:null,lowerJ:null,netJ:null}
 if(complete){
   result.heaviestStep=heaviestStep
   result.liftJ=sum(steps,s=>Math.max(0,s.load.deltaPotentialJ))
   result.lowerJ=sum(steps,s=>Math.max(0,-s.load.deltaPotentialJ))
   result.netJ=sum(steps,s=>s.load.deltaPotentialJ)
 }
 return result
}
