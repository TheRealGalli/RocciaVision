import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'

// The first blow can leave the slab intact, open one cut for the second
// projectile to finish, or open both at once. The number of detachments
// is not monotone in the incoming speed.
const spec={hz:100,fps:25,at:.35,seconds:.25,gravity:[0,0,0],floor:null,units:100,bodies:[
 {id:'pad',mass:4,size:[1,1,1],position:[0,0,0],rotation:[0,1,0,1]},
 {id:'hammer',position:[0,.64,.25],radius:.1,velocity:[0,-.8,0]},
 {id:'side',position:[0,.8,-.4],velocity:[0,-1,0],radius:.1}],
 fracture:{body:'pad',mode:'groups',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.29,
   bonds:{radius:.1},progressive:true,accumulate:true},
 exchange:{metresPerUnit:.2,kilogramsPerUnit:3}}
const compare={body:'hammer',axis:'y',values:[-.5,-1,-1.5,.5],apply:1}
function variant(v){
 const copy=structuredClone(spec)
 copy.bodies[1].velocity[1]=v
 return copy
}
const original=structuredClone({spec,compare})
const rows=[]
for(const value of compare.values){
 const {report:r}=await rigidScene(variant(value))
 const {a,b,time,impulse,speed}=r.events[0]
 rows.push({value,impacts:r.diagnostics.impacts,first:{a,b,time,impulse,speed},
   breaks:r.breaks.length,detachedAt:r.breaks[0]?.detachedAt??null,
   peak:r.damage.peak,remaining:r.damage.remaining,limitedTicks:r.diagnostics.limitedTicks,
   skipped:0,exhausted:0})
}
assert.deepEqual(rows.map(row=>row.breaks),[0,2,1,1])
assert.equal(rows.at(-1).first.b,'side','first includes contacts unrelated to the varied body')

// The selected history exists only for some rows. eventLimit truncates
// the ordinary preview, while the comparison still reports first impacts.
for(const eventLimit of [8,0]){
 const groupInfo=eventLimit?true:{after:1}
 const options={eventLimit,groupInfo}
 const selected=await rigidScene({...variant(compare.values[compare.apply]),...options})
 const result=await rigidScene({...spec,compare,...options})
 const {compare:summary,...report}=result.report
 assert.deepEqual(summary,{body:compare.body,axis:compare.axis,apply:compare.apply,rows})
 assert.deepEqual(report.breaks.map(b=>b.tick),[4,22])
 assert.deepEqual(report.groupInfo.groups.map(g=>g.parts),eventLimit?[[10],[11],[12]]:[[10],[11,12]])
 assert.equal(report.groupInfo.unit,'SI')
 assert.deepEqual({...result,report},selected)
 if(!eventLimit){
   assert.deepEqual(report.events,[])
   assert.deepEqual(report.exchange.events,[])
   assert.equal(summary.rows[1].first.b,'hammer')
   assert.equal(summary.rows[1].first.time,report.breaks[0].time)
 }
}
assert.deepEqual({spec,compare},original)
console.log('Rigid compare groups OK · progressive cuts, independent velocity runs, first contacts and selected groups')
