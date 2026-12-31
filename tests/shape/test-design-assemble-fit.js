// The retaining stop must leave before the pin can be pulled. On the way
// back, the pin must enter the bush before the two-piece stop returns.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {compileParticleMotion,motionPoint,motionRows,writeParticleMotion} from '../../engine/core/particle-motion.js'
import {fn} from '../../engine/formula.js'

const near=(x,y,tol=1e-9)=>assert(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' != '+y)
const rest={pin:[18.06,33,-11.92],bush:[18,30,-12],stop:[18,42,-12],ring:[18,44,-12]}
const ids={pin:7,bush:41,stop:83,ring:12}
function fixture(unit,k){
 const mm=x=>x*k
 function cylinder(name,radius,height,innerRadius){
  return {name,part:ids[name],at:rest[name].map(mm),radius:mm(radius),height:mm(height),
   ...(innerRadius?{innerRadius:mm(innerRadius)}:{})}
 }
 const fit={shaft:[-.02,.04].map(mm),hole:[-.04,.02].map(mm),
  radial:mm(.03),axial:mm(.2),minOverlap:mm(7.8)}
 const design={unit,tolerance:mm(1e-9),frame:{center:[10,33,-6].map(mm),span:mm(100)},
  parts:[cylinder('bush',8,10,5),cylinder('ring',6,2,5),cylinder('pin',4.5,12),cylinder('stop',6,2)],
  checks:[{kind:'bore',a:'pin',b:'bush',min:mm(.3),max:mm(.46),fit}]}
 const steps=[{parts:['pin'],axis:'y',travel:mm(20)},{parts:['stop','ring'],axis:'y',travel:mm(28)}]
 return {design,explode:{steps,order:'auto'},motionCheck:{insertion:0,samples:3},detail:'full'}
}

function native(report,k){
 const joints=compileParticleMotion(report.set.motion)
 const rows=Array.from({length:motionRows(joints.length)},()=>[0,0,0,0])
 assert(!joints.some(j=>j.first===ids.bush))
 return (name,p)=>{
  const {part,pivot}=report.parts.find(q=>q.name===name)
  const joint=joints.find(j=>part>=j.first&&part<=j.last)
  writeParticleMotion(rows,34,joints,x=>typeof x==='number'?x:fn(x,['p'])(p))
  const point=motionPoint(rows,joint.slot,pivot)
  return point.map((x,i)=>(x/report.frame.scale+report.frame.center[i])/k)
 }
}

function centers(report,k,steps,outward){
 const play=native(report,k)
 for(const [phase,row] of report.explode.steps.entries()){
  const {parts,travel}=steps[row.index]
  assert.deepEqual(row.parts,parts)
  assert.deepEqual(row.ids,parts.map(name=>ids[name]))
  assert.equal(row.centers.length,parts.length)
  near(row.from,phase/2)
  near(row.to,(phase+1)/2)
  for(const [j,name] of parts.entries()){
   const {start,end}=row.centers[j]
   for(let axis=0;axis<3;axis++){
    const offset=axis===1?travel/k:0
    near(row.shift[axis]/k,-offset)
    near(start[axis]/k,rest[name][axis]+offset)
    near(end[axis]/k,rest[name][axis])
   }
   for(const p of [0,.295,.3,.305,.5,.75,1,0]){
    const q=Math.max(0,Math.min(1,2*p-phase))
    const actual=play(name,p),reverse=outward(name,1-p)
    for(let i=0;i<3;i++){
     near(actual[i],(start[i]+q*(end[i]-start[i]))/k,2e-5)
     near(actual[i],reverse[i],2e-5)
    }
   }
  }
 }
}

function insertion(report,k,phase){
 const s=report.motionCheck.insertion
 assert.equal(s.status,'clear')
 assert.equal(s.nominalInterference,false)
 // Axial distance falls from 23 to 3 mm. The sum of half-lengths
 // is 11 mm, with 0.2 mm axial uncertainty on either side.
 const delay=phase/2
 for(const [field,t] of [['possible',.295],['nominal',.3],['guaranteed',.305]]){
  assert.equal(s[field].length,1)
  near(s[field][0][0],delay+t)
  near(s[field][0][1],1)
 }
 near(s.peakOverlap.value/k,7.8)
 near(s.peakOverlap.p,delay+.5)
 for(const [field,gap,t] of [['minimum',.33,.295],['maximum',.45,.295],['nominalMinimum',.4,.3]]){
  near(s[field].gap/k,gap)
  near(s[field].p,delay+t)
  assert.equal(s[field].step,phase)
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const args=fixture(unit,k)
 const saved=structuredClone(args)
 const out=design3d(args)
 assert.deepEqual(out.explode.ordering.order,[1,0])
 assert.equal(out.explode.path.status,'clear')
 const assemble=order=>design3d({...args,explode:{...args.explode,order,assemble:true}})
 const back=assemble('auto')
 assert(back.pass)
 const plan=back.explode
 assert.equal(plan.assemble,true)
 assert.equal(plan.unit,unit)
 assert.deepEqual(plan.ordering.order,[1,0])
 assert.deepEqual(plan.assemblyOrder,[0,1])
 assert.deepEqual(plan.steps.map(s=>s.index),[0,1])
 assert.equal(plan.path.status,'clear')
 for(const field of ['source','parts','checks','frame'])assert.deepEqual(back[field],out[field])
 centers(back,k,args.explode.steps,native(out,k))
 insertion(back,k,0)
 const manual=assemble([1,0])
 assert.deepEqual(manual.explode.steps,plan.steps)
 assert.deepEqual(manual.motionCheck,back.motionCheck)
 assert.deepEqual(manual.set,back.set)

 // The wrong disassembly order returns the stop first. Its centre
 // traverses Y=70..42 mm past the extended pin at Y=53 mm. Contact
 // spans 60..46 mm, then the pin also crosses the seated stop.
 const wrong=assemble([0,1])
 assert.deepEqual(wrong.explode.assemblyOrder,[1,0])
 const path=wrong.explode.path
 assert.equal(path.status,'interference')
 assert.equal(path.blocked,2)
 assert.deepEqual(new Set([path.first.a,path.first.b]),new Set(['pin','stop']))
 assert.equal(path.first.step,0)
 near(path.first.enter,10/56)
 near(path.first.exit,24/56)
 const second=wrong.explode.steps[1].path.first
 assert.equal(second.step,1)
 near(second.enter,.6)
 near(second.exit,.95)
 insertion(wrong,k,1)
 assert.deepEqual(args,saved)
}
console.log('design_3d assembly fit OK · reversed auto order, native centres, fit windows and stop interference in mm/cm/m')
