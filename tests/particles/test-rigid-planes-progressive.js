import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'

// The two internal faces have unit area. A quarter turn about Y places
// the negative local X cut near the first sphere at positive world Z.
const spec={hz:100,fps:25,seconds:.22,gravity:[0,0,0],floor:null,units:100,bodies:[
 {id:'pad',mass:4,size:[1,1,1],friction:0,position:[0,0,0],rotation:[0,1,0,1]},
 {id:'first',friction:0,position:[0,.64,.25],radius:.1,velocity:[0,-1,0]},
 {id:'second',friction:0,position:[0,.8,-.4],velocity:[0,-1,0],radius:.1}],
 fracture:{body:'pad',mode:'groups',firstPart:10,cuts:[[.2,.8],[],[]],
   bonds:{radius:.1,detail:true},progressive:true,accumulate:true},
 exchange:{metresPerUnit:.2,kilogramsPerUnit:3}}
const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const weak=.2,strong=.38,total=weak+strong,scale=3*.2**2
// A frictionless off-centre strike with unit approach speed and arm 0.25.
// The cube's principal inertia is 4/6, its effective inverse mass is
// increased by the lever term. The sphere contributes one inverse mass.
const effective=1/(1+1/4+.25**2/(4/6))
const work=.5*effective*(1-.25**2)
async function run(profile,after){
 const planeEnergyPerArea=[profile,[],[]]
 const {report:r}=await rigidScene({...spec,groupInfo:{after},
   fracture:{...spec.fracture,planeEnergyPerArea}})
 const {damage,groupInfo:g}=r
 assert.deepEqual(damage.planeEnergyPerArea,planeEnergyPerArea)
 near(damage.area,2)
 near(damage.threshold,total)
 near(damage.absorbed,total)
 near(damage.remaining,0)
 assert.equal(damage.bonds.planes.length,2)
 for(const [i,p] of damage.bonds.planes.entries()){
   assert.equal(p.axis,'X')
   assert.equal(p.index,i)
   near(p.area,1)
   near(p.capacity,profile[i])
   near(p.absorbed,profile[i])
   near(p.remaining,0)
   assert.equal(damage.bonds.faces[i].plane,i)
 }
 assert.equal(g.unit,'SI')
 assert.equal(g.after,after)
 near(g.capacity,total*scale)
 near(g.opened.area,.2**2*g.opened.faces)
 near(g.absorbed+g.remaining,g.capacity)
 assert.deepEqual(r.exchange.breaks.map(b=>b.tick),r.breaks.map(b=>b.tick))
 for(const b of r.exchange.breaks)near(b.thresholdJ,total*scale)
 return r
}

const early=await run([weak,strong],1)
assert.deepEqual(early.breaks.map(b=>b.tick),[4,22])
const g=early.groupInfo
assert.equal(g.tick,4)
assert.deepEqual(g.groups.map(row=>row.parts),[[10],[11,12]])
assert.equal(g.opened.faces,1)
near(g.opened.absorbed,weak*scale)
near(g.groups[1].capacity,strong*scale)
near(g.groups[1].absorbed,(work-weak)*scale)
near(g.remaining,(total-work)*scale)
near(early.exchange.breaks[0].energyJ,work*scale)
near(early.exchange.breaks[1].absorbedJ,g.remaining)
assert.deepEqual(early.exchange.breaks[1].sourceParts,[11,12])

// Swapping just the interface strengths leaves the first impact unchanged.
// No cut opens until the second blow, which now splits all three cells.
const late=await run([strong,weak],1)
assert.deepEqual(late.events[0],early.events[0])
assert.deepEqual(late.breaks.map(b=>b.tick),[22])
near(late.exchange.breaks[0].remainingBeforeJ,g.remaining)
const final=await run([weak,strong],2)
for(const r of [late,final]){
 assert.equal(r.groupInfo.tick,22)
 assert.deepEqual(r.groupInfo.groups.map(row=>row.parts),[[10],[11],[12]])
 assert.equal(r.groupInfo.opened.faces,2)
 near(r.groupInfo.opened.absorbed,total*scale)
 near(r.groupInfo.remaining,0)
}
console.log('Progressive plane capacities OK · equal budgets, different detachments and SI group history')
