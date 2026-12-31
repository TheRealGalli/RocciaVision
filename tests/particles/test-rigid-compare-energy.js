import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
const hammer={id:'hammer',radius:.125,mass:2,position:[0,0,2.5],velocity:[1,-2,3],friction:0,restitution:.5}
const plate={id:'plate',size:[1,1,.25],mass:6,position:[0,0,0],velocity:[1,-2,2],friction:0,restitution:.5}
const fracture={body:'plate',grid:[2,1,1],energy:100,accumulate:true,separation:0}
const spec={seconds:.3,hz:10,maxSubsteps:1,linearCCD:true,gravity:[0,0,0],floor:null,bodies:[hammer,plate],fracture}
const compare={body:'hammer',axis:'z',values:[-10,-8,-14,6],apply:2}
const single=value=>rigidScene({...spec,bodies:[{...hammer,velocity:[1,-2,value]},plate]})
const input=structuredClone({ ...spec,compare })
const scene=await rigidScene(input)
assert.deepEqual(input,{...spec,compare})
const {report}=scene
assert.ok(report.compare,'Expected rigid.compare rows')
const {rows,body,axis,apply}=report.compare
assert.deepEqual({body,axis,apply,values:rows.map(r=>r.value)},compare)

// In the moving plate frame the initial face gap is 2.25. Common XY
// drift drops out. Restitution reverses half the relative normal speed.
// With accumulate enabled the first two losses sum to 137.25, but each
// variant starts with the entire 100 available. Neither can detach.
const mu=2*6/(2+6),e=.5
for(const row of rows){
 const speed=Math.max(0,2-row.value)
 const impulse=mu*(1+e)*speed
 const work=.5*mu*(speed**2-(e*speed)**2)
 const broken=work>fracture.energy
 assert.equal(row.impacts,Number(speed>0))
 assert.equal(row.breaks,Number(broken))
 near(row.peak,work)
 near(row.remaining,Math.max(0,fracture.energy-work))
 assert.equal(row.skipped,0)
 assert.equal(row.exhausted,0)
 if(speed){
  assert.deepEqual([row.first.a,row.first.b],['hammer','plate'])
  near(row.first.time,2.25/speed)
  near(row.first.speed,speed)
  near(row.first.impulse,impulse)
 }else assert.equal(row.first,null)
 if(broken)near(row.detachedAt,.2)
 else assert.equal(row.detachedAt,null)
}

// The selected hit dissipates 144, of which only 100 goes into the cut.
// Compare the actual tracks, source and damage with an isolated replay.
const selected=await single(compare.values[apply])
for(const key of ['source','tracks','motion'])assert.deepEqual(scene[key],selected[key])
for(const key of ['events','breaks','damage'])assert.deepEqual(report[key],selected.report[key])
assert.equal(rows[apply].limitedTicks,selected.report.diagnostics.limitedTicks)
assert.equal(report.damage.hits,1)
near(report.damage.peak,144)
near(report.damage.absorbed,100)
near(report.breaks[0].energy,144)
near(report.breaks[0].remainingBefore,100)
