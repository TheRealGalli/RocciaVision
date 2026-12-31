import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {rigidScene,rigidCacheInfo} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,x+' != '+y)
const common={mass:1,friction:0,restitution:0}
const arm=1/Math.sqrt(3)
const ball=(id,x)=>({...common,id,radius:.125,position:[x,1.15625,0],velocity:[0,-1,0]})
const spec={hz:32,iterations:1,maxSubsteps:1,floor:null,gravity:[0,0,0],bodies:[
 {...common,id:'block',size:[2,2,2],position:[0,0,0]},
 ball('left',-arm),ball('right',arm)
]}

// One solver pass deliberately leaves a residual after the second hit.
// Izz = 2/3. The first impulse changes its own normal speed by 2.5 J
// and the opposite corner's by .5 J. The second sees only .8 remaining.
const inertia=2/3
const direct=2+arm**2/inertia,cross=1-arm**2/inertia
const j1=1/direct,j2=(1-cross*j1)/direct
const normal=.5*(j1+j2)
near(normal,.36)
const raw=createGranular(spec).prime().step()
assert.equal(raw.events.length,2)
const impulses=raw.events.map(hit=>hit.impulse).sort((a,b)=>b-a)
near(impulses[0],j1)
near(impulses[1],j2)
const [block,...balls]=raw.bodies
near(block.velocity[1],-j1-j2)
near(Math.abs(block.angularVelocity[2]),arm*(j1-j2)/inertia)
for(const ball of balls)near(Math.hypot(...ball.angularVelocity),0)

// Independent kinetic budget before any fracture or separation impulse.
// Two unit masses enter at unit speed, with no external work.
const translation=raw.bodies.reduce((sum,b)=>sum+.5*b.mass*Math.hypot(...b.velocity)**2,0)
const spin=.5*inertia*Math.hypot(...block.angularVelocity)**2
const available=1-translation-spin
near(translation,.6704)
near(spin,.0016)
near(available,.328)
near(normal-available,.032)

// A threshold between .328 and .36 must hold. At .30 the excess .028
// supplies .007 to fragment motion and leaves .021 dissipated.
for(const energy of [.34,.30]){
 const fracture={body:'block',grid:[2,1,1],mode:'groups',progressive:true,accumulate:true,
  bonds:{radius:.1},energy,separation:.25}
 const input={...spec,seconds:1/32,fracture}
 const plain=await rigidScene(input)
 assert.ok(!('workInfo' in plain.report))
 const runs=rigidCacheInfo().runs
 const {report,tracks}=await rigidScene({...input,workInfo:true})
 assert.equal(rigidCacheInfo().runs,runs)
 assert.deepEqual(tracks,plain.tracks)
 assert.deepEqual(report.damage,plain.report.damage)
 assert.deepEqual(report.breaks,plain.report.breaks)
 const {workInfo:w,damage,breaks}=report
 assert.equal(w.unit,'solver')
 assert.equal(w.mode,'cumulative')
 assert.equal(w.eligible,2)
 assert.equal(w.hits,2)
 assert.equal(w.hits,damage.hits)
 near(w.normal,normal)
 near(w.limited,normal-available)
 near(w.available,available)
 near(w.normal,w.limited+w.available)
 near(w.skipped,0)
 near(w.absorbed,Math.min(energy,available))
 near(w.absorbed,damage.absorbed)
 near(w.separation,.25*Math.max(0,available-energy))
 near(w.dissipated,.75*Math.max(0,available-energy))
 near(w.available,w.absorbed+w.separation+w.dissipated)
 assert.equal(breaks.length,Number(energy<available))
 if(breaks.length){
  near(breaks[0].energy,available)
  near(breaks[0].separationEnergy,.007)
  assert.equal(breaks[0].contributors.length,2)
  near(breaks[0].contributors.reduce((sum,c)=>sum+c.energy,0),available)
 }
}
