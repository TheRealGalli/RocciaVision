// The stationary support has no density. The three moving groups are
// independent, with a two-piece lid, a lower block and a lateral slide.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const gravity=9.81
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const cube=(name,at,density)=>({name,at:xyz(at),size:xyz([100,100,100]),density})
 const design={unit,frame:{center:xyz([30,40,-20]),span:1000*k},parts:[
  {name:'post',at:xyz([0,0,0]),size:xyz([60,400,60])},
  cube('plate',[-150,100,10],1000),
  cube('cap',[-110,200,30],3000),
  cube('lower',[150,-100,10],2000),
  cube('slide',[150,100,10],1500)
 ]}
 const steps=[
  {parts:['cap','plate'],axis:'y',travel:250*k},
  {parts:['lower'],axis:'y',travel:-150*k},
  {parts:['slide'],axis:'x',travel:120*k}
 ]
 return {design,explode:{steps,order:[1,2,0],loads:true},detail:'full'}
}

// Each moving cube has volume 0.001 m³. The two lid pieces weigh 3:1,
// so the centre is 3/4 of the way from plate to cap along all three axes.
const expected=[
 {mass:4,rest:[-120,175,25],out:[-120,425,25]},
 {mass:2,rest:[150,-100,10],out:[150,-250,10]},
 {mass:1.5,rest:[150,100,10],out:[270,100,10]}
]

function checkPlan(report,k,assemble){
 assert(report.pass)
 assert.deepEqual(report.massProperties.missing,['post'])
 near(report.massProperties.known.mass,7.5)
 const {steps,loads,path}=report.explode
 assert.equal(path.status,'clear')
 assert.deepEqual(steps.map(s=>s.index),assemble?[0,2,1]:[1,2,0])
 assert.equal(loads.complete,true)
 near(loads.gravityMps2,gravity)
 assert.equal(loads.heaviestStep,assemble?0:2)
 near(loads.liftJ,assemble?2.943:9.81)
 near(loads.lowerJ,assemble?9.81:2.943)
 near(loads.netJ,assemble?-6.867:6.867)
 near(loads.netJ,steps.reduce((sum,s)=>sum+s.load.deltaPotentialJ,0))
 const byName=new Map(report.parts.map(p=>[p.name,p.mass]))
 for(const row of steps){
  const {mass,rest,out}=expected[row.index]
  const [start,end]=assemble?[out,rest]:[rest,out]
  const l=row.load
  near(l.massKg,mass)
  near(l.weightN,gravity*mass)
  near(l.deltaPotentialJ,gravity*mass*(end[1]-start[1])/1000)
  near(l.massKg,row.parts.reduce((sum,name)=>sum+byName.get(name),0))
  for(let j=0;j<3;j++){
   near(l.startCenter[j]/k,start[j])
   near(l.endCenter[j]/k,end[j])
   near((l.endCenter[j]-l.startCenter[j])/k,row.shift[j]/k)
   if(assemble){
    // Cross-check the independently reported plan coordinates.
    const weighted=side=>row.centers.reduce((sum,c,i)=>
     sum+c[side][j]*byName.get(row.parts[i]),0)/l.massKg
    near(weighted('start')/k,start[j])
    near(weighted('end')/k,end[j])
   }
  }
 }
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const args=fixture(unit,k),saved=structuredClone(args)
 const run=(input,assemble)=>design3d({...input,explode:{...input.explode,assemble}})
 const out=design3d(args),back=run(args,true)
 checkPlan(out,k,false)
 checkPlan(back,k,true)
 assert.deepEqual(back.source,out.source)
 assert.deepEqual(back.parts,out.parts)
 for(const [i,row] of out.explode.steps.entries()){
  const reverse=back.explode.steps[2-i]
  assert.equal(row.index,reverse.index)
  near(row.load.deltaPotentialJ,-reverse.load.deltaPotentialJ)
 }
 const plain=structuredClone(args)
 delete plain.explode.loads
 const without=run(plain,true)
 assert(!Object.hasOwn(without.explode,'loads'))
 assert(without.explode.steps.every(s=>!Object.hasOwn(s,'load')))
 for(const key of ['source','parts','set'])assert.deepEqual(without[key],back[key])

 // A missing moving density invalidates the entire group's estimate,
 // while the slide and the lower block remain fully measurable.
 const missing=structuredClone(args)
 delete missing.design.parts.find(p=>p.name==='cap').density
 const tied=structuredClone(args)
 for(const p of tied.design.parts)if(['lower','slide'].includes(p.name))p.density=5000
 for(const assemble of [false,true]){
  const original=assemble?back:out
  const {loads,steps}=run(missing,assemble).explode
  assert.equal(loads.complete,false)
  near(loads.gravityMps2,gravity)
  for(const key of ['heaviestStep','liftJ','lowerJ','netJ'])assert.equal(loads[key],null,key)
  for(const [i,s] of steps.entries()){
   if(s.index===0)assert.deepEqual(s.load,{missing:['cap']})
   else assert.deepEqual(s.load,original.explode.steps[i].load)
  }
  // With two equal 5 kg loads the earlier chronological step wins,
  // even when it travels horizontally and contributes zero lift.
  const plan=run(tied,assemble).explode
  assert.equal(plan.loads.heaviestStep,assemble?1:0)
  const heavy=plan.steps[plan.loads.heaviestStep]
  near(heavy.load.massKg,5)
  assert.equal(heavy.index,assemble?2:1)
 }
 assert.deepEqual(args,saved)
}
console.log('design_3d stage loads OK · weighted centres, potential reversal, missing density and ties in mm/cm/m')
