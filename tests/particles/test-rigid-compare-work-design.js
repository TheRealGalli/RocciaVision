// A sphere strikes a free layered panel at its centre. Launches produce
// partial release, complete release, no contact, then a repeated speed.
import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Number.isFinite(x)&&Math.abs(x-y)<1e-9,x+' != '+y)
const compare={body:'ball',axis:'y',values:[-1,-1.5,.5,-1]}
function fixture(unit,k){
 const xyz=v=>v.map(x=>x*k)
 const design={unit,frame:{center:xyz([50,100,-25]),span:1500*k},parts:[
  {name:'panel',part:77,size:xyz([1000,500,400]),rotate:[0,90,0],at:[0,0,0],density:20},
  {name:'ball',part:7,radius:100*k,at:xyz([0,385,0]),density:3/(4*Math.PI*.1**3)}
 ]}
 const material={friction:0,restitution:.5}
 return {design,hz:100,fps:100,at:.5,seconds:.06,gravity:[0,0,0],floor:null,
  properties:{panel:{...material},ball:{...material,velocity:[0,-.2,0]}},
  fracture:{body:'panel',mode:'groups',firstPart:501,cuts:[[.2,.75],[],[]],separation:.5,
   planeEnergyPerArea:[[.4,1.8],[],[]],bonds:{radius:.1}}}
}

// Reduced mass 0.8 kg, restitution 0.5. At the higher speed each of
// the two planes reaches capacity and half the surplus drives separation.
function checkWork(w,v){
 const energy=v<0 ? .5*.8*(1-.5**2)*v**2 : 0
 const absorbed=Math.min(energy,.2*(.4+1.8))
 assert.equal(w.unit,'SI')
 assert.equal(w.mode,'last')
 assert.equal(w.eligible,Number(v<0))
 assert.equal(w.hits,Number(v<0))
 near(w.normal,energy)
 near(w.limited,0)
 near(w.available,energy)
 near(w.skipped,0)
 near(w.absorbed,absorbed)
 near(w.separation,(energy-absorbed)/2)
 near(w.dissipated,(energy-absorbed)/2)
 near(w.available,w.absorbed+w.separation+w.dissipated)
}

for(const [unit,k] of [['mm',1],['cm',.1],['m',.001]]){
 const spec=fixture(unit,k),saved=structuredClone({spec,compare})
 const model=design3d({design:spec.design,detail:'full'})
 near(model.parts[0].mass,4)
 near(model.parts[1].mass,1)
 const singles=new Map()
 for(const velocity of new Set(compare.values)){
  const direct=structuredClone(spec)
  direct.properties.ball.velocity[1]=velocity
  const scene=await rigidScene({...direct,workInfo:true,exchange:{}})
  const {workInfo:w,exchange:x}=scene.report
  checkWork(w,velocity)
  if(velocity<0){
   near(x.breaks[0].energyJ,w.available)
   near(x.breaks[0].separationEnergyJ,w.separation)
   assert.equal(Boolean(x.breaks[0].partial),velocity===-1)
  }else assert.equal(x.breaks.length,0)
  singles.set(velocity,scene)
 }

 const run=(apply,perRow,options={})=>rigidScene({...spec,...options,
  compare:{...compare,apply,...(perRow?{workInfo:true}:{})}})
 function verify(scene,apply,perRow,top){
  const r=scene.report,summary=r.compare
  assert.equal(summary.apply,apply)
  assert.deepEqual(summary.rows.map(row=>row.value),compare.values)
  for(const row of summary.rows){
   const ref=singles.get(row.value).report
   assert.equal(row.breaks,ref.breaks.length)
   near(row.remaining,ref.damage.remaining)
   if(perRow){
    checkWork(row.workInfo,row.value)
    assert.deepEqual(row.workInfo,ref.workInfo)
   }else assert(!Object.hasOwn(row,'workInfo'))
  }
  const chosen=singles.get(compare.values[apply])
  for(const key of ['motion','source','tracks'])assert.deepEqual(scene[key],chosen[key])
  for(const key of ['damage','breaks','parts','diagnostics','poses'])
   assert.deepEqual(r[key],chosen.report[key])
  if(top)assert.deepEqual(r.workInfo,chosen.report.workInfo)
  else assert(!Object.hasOwn(r,'workInfo'))
 }

 const start=rigidCacheInfo().runs
 const plain=await run(0,false)
 verify(plain,0,false,false)
 assert.equal(rigidCacheInfo().runs,start+3)
 // Ask for the duplicate with row balances, then change the exchange
 // origin and hide events. Neither change needs a simulation.
 const rowsOnly=await run(3,true,{exchange:{}})
 verify(rowsOnly,3,true,false)
 const rows=rowsOnly.report.compare.rows
 assert.deepEqual(rows[0],rows[3])
 rows[0].workInfo.available=99
 near(rows[3].workInfo.available,.3)
 const both=await run(0,true,{workInfo:true,eventLimit:0,exchange:{origin:[1,2,3]}})
 verify(both,0,true,true)
 assert.equal(both.report.exchange.events.length,0)
 assert.deepEqual(both.report.exchange.origin,[1,2,3])
 near(both.report.exchange.breaks[0].energyJ,.3)
 const topOnly=await run(0,false,{workInfo:true})
 verify(topOnly,0,false,true)
 assert.deepEqual(topOnly.report.compare,plain.report.compare)
 assert.equal(rigidCacheInfo().runs,start+3)

 // A new selection requires just its own pose history, while all
 // balances remain in the original order and match the isolated runs.
 for(const apply of [1,2]){
  const changed=await run(apply,true,{workInfo:true,exchange:{}})
  verify(changed,apply,true,true)
  assert.deepEqual(changed.report.compare.rows,both.report.compare.rows)
  assert.deepEqual(changed.report.exchange,singles.get(compare.values[apply]).report.exchange)
  assert.notDeepEqual(changed.tracks,plain.tracks)
  assert.equal(rigidCacheInfo().runs,start+3+apply)
 }
 assert.deepEqual({spec,compare},saved)
}
console.log('rigid compare work design OK · SI row budgets, duplicate isolation, pose selection and reuse in mm/cm/m')
