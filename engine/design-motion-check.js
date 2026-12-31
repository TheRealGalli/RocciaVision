// Nominal rigid joint samples, in the unit of the design. This diagnostic
// never evaluates a soundtrack, advances a simulation or infers impact time.
import {fields,requireDesign as check} from './design-geometry.js'
import {refineMotion} from './design-adaptive.js'
import {poseAt,poseGrid} from './design-poses.js'
import {clearanceWitness} from './design-witness.js'
import {designInsertion} from './design-insertion.js'
import {designSweep} from './design-sweep.js'
import {stagedProbe} from './design-explode.js'
import {resolveDesignJoints} from './design-joints.js'
import {designContact} from './design-contact.js'

const priority=['sampledClear','uncertain','belowMinimum','touching','interference']
const worse=(a,b)=>priority.indexOf(a)>priority.indexOf(b)?a:b
function classify({gap,method},min,tol){
 if(gap===null)return 'uncertain'
 if(method==='separation-bound')return gap>tol&&gap>=min-tol?'sampledClear':'uncertain'
 if(gap< -tol)return 'interference'
 if(gap<=tol)return 'touching'
 return gap<min-tol?'belowMinimum':'sampledClear'
}

function motionPairs(layout,nominal,opts){
 const pairs=[],seen=new Set()
 layout.expand(opts.pairs,'motionCheck.pairs',pair=>{
  fields(pair,['a','b'],'motionCheck.pairs')
  const {a,b}=pair,key=[a,b].sort().join('|')
  check(a!==b&&layout.table.has(a)&&layout.table.has(b),'motionCheck needs two distinct part names')
  check(nominal.has(a)||nominal.has(b),'motionCheck needs a joint on at least one of '+a+', '+b)
  check(!seen.has(key),'motionCheck duplicate pair '+key)
  seen.add(key)
  pairs.push({a,b,status:'sampledClear',contactAt:[],uncertainAt:[],belowMinimumAt:[],observations:[]})
 })
 check(pairs.length>=1&&pairs.length<=16,'motionCheck needs 1..16 pairs after expansion')
 return pairs
}

function motionLimits(opts,value,report){
 const min=opts.min===undefined?0:value(opts.min,'motionCheck.min')
 const tolerance=opts.tolerance===undefined?report.tolerance:value(opts.tolerance,'motionCheck.tolerance')
 check(min>=0&&tolerance>=0,'motionCheck needs nonnegative min and tolerance')
 return {min,tolerance}
}

// Parameter trials need the selected pairs and their continuous minimum.
// Sample grids and the full disassembly path belong to the final report.
function probeMotion(args,layout,value,report){
 return args.explode!==undefined?stagedProbe(layout,args.explode,value,report):
  resolveDesignJoints(layout,args.joints,report.frame).nominal
}

export function probeInsertion(args,layout,value,report,measurements){
 const nominal=probeMotion(args,layout,value,report)
 return designInsertion(layout,nominal,measurements,args.motionCheck.insertion,report.tolerance)
}

export function probeSweep(args,layout,value,report){
 const nominal=probeMotion(args,layout,value,report)
 const pairs=motionPairs(layout,nominal,args.motionCheck)
 const {min,tolerance}=motionLimits(args.motionCheck,value,report)
 const sweep=designSweep(layout,nominal,pairs,min,tolerance)
 const id=JSON.stringify(pairs.map(({a,b})=>[a,b]))
 return {sweep,id,pairs}
}

export function designMotionCheck(layout,nominal,opts,value,report,detail,measurements){
 fields(opts,['pairs','progress','samples','min','tolerance','adaptive','sweep','witness','insertion'],'motionCheck')
 check(opts.sweep===undefined||typeof opts.sweep==='boolean','motionCheck.sweep needs a boolean')
 check(opts.witness===undefined||opts.witness===false||opts.witness===true&&opts.sweep===true,
   'motionCheck.witness needs a boolean and sweep:true when enabled')
 const adaptive=opts.adaptive!==undefined&&opts.adaptive!==false
 const progress=poseGrid(opts,'motionCheck',adaptive?2:9,33)
 const {min,tolerance}=motionLimits(opts,value,report)
 const result={unit:report.unit,continuous:false,min,tolerance}
 if(!report.constrained)return {...result,status:'unresolved',reason:'unresolvedPlacement'}
 check(nominal,'motionCheck needs joints')
 if(opts.insertion!==undefined){
  const item=designInsertion(layout,nominal,measurements,opts.insertion,report.tolerance)
  result.insertion=item
  if(opts.pairs===undefined)opts={...opts,pairs:[{a:item.a,b:item.b}]}
 }
 const pairs=motionPairs(layout,nominal,opts)
 if(opts.sweep)result.sweep=designSweep(layout,nominal,pairs,min,tolerance)
 if(opts.witness){
  const hit=result.sweep.minimum
  result.sweep.witness=hit?clearanceWitness(poseAt(layout,nominal,hit.p,'motionCheck'),hit):null
 }
 const cache=new Map()
 function read(p,proofs=[]){
  if(cache.has(p))return cache.get(p)
  const posed=poseAt(layout,nominal,p,'motionCheck')
  const row=pairs.map(({a,b},i)=>{
   if(proofs[i]!==undefined)return {p,status:'sampledClear',method:'interval-bound',gap:null,lower:proofs[i]}
   const m=designContact(posed(a),posed(b))
   return {p,status:classify(m,min,tolerance),...m}
  })
  cache.set(p,row)
  return row
 }
 if(adaptive)result.adaptive=refineMotion({layout,nominal,pairs,progress,options:opts.adaptive,
  minGap:min,tolerance,read})
 const last=progress.length-1
 let status='sampledClear',firstSampledContact=null,uncertainCount=0,boundCount=0
 const endpoints=[]
 for(const [index,p] of progress.entries()){
  const row=read(p)
  let worst='sampledClear'
  for(const [i,pair] of pairs.entries()){
   const {a,b}=pair,observation=row[i],{status:state,method,gap}=observation
   if(state==='touching'||state==='interference'){
    pair.contactAt.push(p)
    firstSampledContact??={a,b,...observation}
   }else if(state==='uncertain'){
    pair.uncertainAt.push(p)
    uncertainCount++
   }else if(state==='belowMinimum')pair.belowMinimumAt.push(p)
   if(method!=='separation-bound'&&gap!==null&&(!pair.minimumObserved||gap<pair.minimumObserved.gap))
    pair.minimumObserved=observation
   if(method==='separation-bound'||method==='interval-bound'){pair.hasBounds=true;boundCount++}
   if(detail==='full'||index===0||index===last)pair.observations.push(observation)
   pair.status=worse(state,pair.status)
   worst=worse(state,worst)
  }
  status=worse(status,worst)
  if(index===0||index===last)endpoints.push(worst)
 }
 // unsampled describes where there are no point evaluations. The optional
 // conservative analysis labels a subset of those intervals separately.
 if(adaptive){
  if(status==='sampledClear'&&!result.adaptive.allSeparated)status='uncertain'
  for(const [i,pair] of pairs.entries())
   if(pair.status==='sampledClear'&&!result.adaptive.pairs[i].allSeparated)pair.status='uncertain'
 }
 const unsampled=progress.slice(1).map((right,i)=>[progress[i],right])
 const out={...result,status,progress,endpoints,pairCount:pairs.length,uncertainCount,boundCount,
  firstSampledContact,unsampled,interiorContact:pairs.some(pair=>pair.contactAt.some(p=>p>0&&p<1))}
 if(detail==='summary')return out
 for(const pair of pairs)if(detail!=='full'){
  pair.endpoints=pair.observations
  delete pair.observations
 }
 return {...out,pairs}
}
