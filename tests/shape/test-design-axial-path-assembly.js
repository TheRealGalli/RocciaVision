// A sleeve slides up a fixed square guide. A sideways slider passes the
// guide but would cross both sleeve walls if extracted before the sleeve.
// The cylinder axis is parallel to the slider's rotated local X axis.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const tol=.1
// In the XZ section the slider spans [x-1,x+1] by [1,3] mm.
// The closest corner reaches R-tol and the farthest one reaches r+tol.
// The asymmetric travel from -12 to +16 distinguishes the two directions.
const outer=1+Math.sqrt((6-tol)**2-1)
const inner=Math.sqrt((4+tol)**2-9)-1
function windows(hollow,assemble){
 const boundary=hollow?[-outer,-inner,inner,outer]:[-outer,outer]
 const p=boundary.map(x=>(12+x)/56)
 return assemble?p.reverse().map(t=>1-t):p
}

function fixture(unit,k,hollow){
 const xyz=v=>v.map(x=>x*k)
 const parts=[
  {name:'slider',part:71,size:xyz([4,2,2]),rotate:[0,0,90],at:xyz([-12,0,2])},
  {name:'sleeve',part:9,radius:6*k,height:10*k,at:[0,0,0],...(hollow?{innerRadius:4*k}:{})}
 ]
 if(hollow)parts.push({name:'guide',part:32,size:xyz([1,18,1]),at:[0,0,0]})
 const design={unit,tolerance:tol*k,parts}
 const steps=[{parts:['slider'],axis:'x',travel:28*k},{parts:['sleeve'],axis:'y',travel:12*k}]
 return {design,explode:{steps},detail:'full',bom:{limit:1,stages:true}}
}

function verifyPlan(report,hollow,assemble,safe,k){
 const {explode:e,bom}=report
 assert(report.pass)
 const order=safe?[1,0]:[0,1]
 if(safe)assert.deepEqual(e.ordering.order,order)
 if(assemble){
  order.reverse()
  assert.deepEqual(e.assemblyOrder,order)
 }
 const status=safe?'clear':'interference'
 assert.equal(e.path.tested,hollow?4:2)
 assert.equal(e.path.unresolved,0)
 assert.equal(e.path.status,status)
 assert.equal(e.path.blocked,safe?0:1)
 const plan=bom.stages
 assert.equal(plan.direction,assemble?'assemble':'extract')
 assert.equal(plan.status,status)
 assert.deepEqual(plan.fixed,hollow?[{group:3,quantity:1,ids:[32]}]:[])
 assert.deepEqual(plan.rows.map(r=>r.index),order)
 for(const [i,row] of plan.rows.entries()){
  const index=order[i],step=e.steps[i]
  assert.equal(row.step,i)
  assert.equal(step.index,index)
  assert.equal(row.from,i/2)
  assert.equal(row.to,(i+1)/2)
  assert.equal(row.status,index===0?status:'clear')
  assert.equal(row.status,step.path.status)
  assert.deepEqual(row.shift,step.shift)
  near(row.shift[index]/k,(assemble?-1:1)*(index?12:28))
  assert.deepEqual(row.items,[{group:index+1,quantity:1,ids:[index?9:71]}])
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 for(const hollow of [true,false]){
  const args=fixture(unit,k,hollow),saved=structuredClone(args)
  const pairs=[{a:'slider',b:'sleeve'}]
  if(hollow)pairs.push({a:'sleeve',b:'guide'})
  for(const assemble of [false,true]){
   const run=(order,progress)=>design3d({...args,explode:{...args.explode,order,assemble},
    motionCheck:{pairs,progress}})
   const safe=run('auto',[0,.25,.5,.75,1])
   verifyPlan(safe,hollow,assemble,true,k)
   assert.equal(safe.motionCheck.status,'sampledClear')
   if(hollow){
    // The guide lies wholly inside the bore even though the bounding
    // projections overlap. Its axial motion used to remain unresolved.
    const guide=safe.motionCheck.pairs[1]
    near(guide.minimumObserved.gap/k,4-Math.SQRT1_2)
    assert.equal(guide.minimumObserved.method,'axial-box-cylinder')
   }

   const endpoints=windows(hollow,assemble)
   const progress=[0,...endpoints.flatMap(t=>[t-1e-5,t,t+1e-5]),1]
   const blocked=run([0,1],progress)
   verifyPlan(blocked,hollow,assemble,false,k)
   assert.deepEqual(blocked.source,safe.source)
   assert.equal(blocked.bom.revision,safe.bom.revision)
   assert.notEqual(blocked.bom.stages.revision,safe.bom.stages.revision)
   const step=assemble?1:0
   const first=blocked.explode.path.first
   assert.equal(first.step,step)
   assert.deepEqual(first,blocked.explode.steps[step].path.first)
   assert.deepEqual(new Set([first.a,first.b]),new Set(['slider','sleeve']))
   near(first.enter,endpoints[0])
   near(first.exit,endpoints[1])
   if(hollow){
    assert.equal(first.intervals.length,2)
    const flat=first.intervals.flat()
    assert.equal(flat.length,4)
    flat.forEach((t,i)=>near(t,endpoints[i]))
   }else assert(!Object.hasOwn(first,'intervals'))

   // Static signed distances immediately around every analytic crossing
   // verify the strict threshold, including the two inner-wall crossings.
   const {observations}=blocked.motionCheck.pairs[0]
   for(const [i,t] of endpoints.entries()){
    const [before,edge,after]=observations.slice(1+i*3,4+i*3)
    assert.equal(edge.method,'axial-box-cylinder')
    near(edge.p,t)
    near(edge.gap/k,-tol)
    assert.equal(before.gap/k< -tol,i%2===1)
    assert.equal(after.gap/k< -tol,i%2===0)
   }
  }
  assert.deepEqual(args,saved)
 }
}
console.log('design_3d axial assembly OK · guide inside sleeve, auto precedence, signed windows and staged BOM in mm/cm/m')
