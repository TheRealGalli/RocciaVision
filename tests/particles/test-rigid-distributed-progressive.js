import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'

// The first hammer hits at tick 2. Along X it gives the four-unit block
// speed 0.25, opening only the left bond. Four ticks later the three-unit
// survivor has moved 0.015625. Its centre is now under the second hammer.
const spec={hz:64,fps:32,seconds:6/64,gravity:[0,0,0],iterations:32,floor:null,bodies:[
 {id:'pad',mass:4,size:[1,1,1],friction:0,position:[0,0,0]},
 {id:'left',size:[.25,.5,.5],friction:0,position:[-.65625,0,0],velocity:[1,0,0]},
 {id:'top',size:[.5,.25,.5],friction:0,position:[.140625,.71865,0],velocity:[0,-1,0]}],
 fracture:{body:'pad',mode:'groups',firstPart:10,grid:[4,1,1],
   planeEnergyPerArea:[[.2,.35,.29],[],[]],bonds:{radius:.01,detail:true},progressive:true,accumulate:true}}
const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const work=m=>.5*(m/(m+1))*(1-.25**2)
const left=work(4),top=work(3)
async function run(distributed,seconds,capacity=.35){
 const fracture=structuredClone(spec.fracture)
 if(distributed)fracture.bonds.distributed=true
 fracture.planeEnergyPerArea[0][1]=capacity
 const {report}=await rigidScene({...spec,seconds,fracture,groupInfo:true})
 return report
}
const legacy=await run(false,6/64)
assert.equal(legacy.damage.bonds.distribution,undefined)
assert.deepEqual(legacy.breaks.map(b=>b.tick),[2,6])
const first=await run(true,2/64)
const both=await run(true,6/64)
assert.deepEqual(first.breaks[0].groups,[[10],[11,12,13]])
assert.deepEqual(both.events.map(e=>e.tick),[2,6])
assert.deepEqual(both.breaks.map(b=>b.tick),[2])
assert.deepEqual(both.groupInfo.groups.map(g=>g.parts),[[10],[11,12,13]])
for(const [r,n] of [[first,1],[both,2]]){
 assert.equal(r.damage.hits,n)
 assert.equal(r.diagnostics.impacts,n)
 assert.deepEqual(r.damage.bonds.distribution,
   {hits:n,points:4*n,multiPointHits:n,maxPoints:4,fallbackHits:0})
 near(r.damage.absorbed,left+(n-1)*top)
 near(r.groupInfo.opened.absorbed,.2)
 near(r.damage.bonds.faces[0].absorbed,.2)
}

// Both remaining faces are mirror images about the new mass centre.
// An equal normal impulse on either side of that centre adds the same
// work to each face, even though their accumulated damage was unequal.
const before=first.damage.bonds.faces,after=both.damage.bonds.faces
assert(before[1].absorbed>before[2].absorbed)
for(const i of [1,2])near(after[i].absorbed-before[i].absorbed,top/2)
near(both.groupInfo.groups[1].absorbed,left+top-.2)
near(legacy.damage.absorbed,both.damage.absorbed)

// A lower capacity really does open the next cut on that same second
// contact. A four-point contact remains one blow on one surviving group.
const lower=await run(true,6/64,.26)
assert.deepEqual(lower.breaks.map(b=>b.tick),[2,6])
assert.deepEqual(lower.breaks[1].sourceParts,[11,12,13])
assert.deepEqual(lower.breaks[1].groups,[[10],[11],[12,13]])
assert.deepEqual(lower.damage.bonds.distribution,both.damage.bonds.distribution)
near(lower.breaks[1].absorbed,top)
near(lower.groupInfo.opened.absorbed,.2+.26)
near(lower.groupInfo.groups[2].absorbed,left+top-.2-.26)
console.log('Distributed progressive damage OK · two patches, eight points, surviving groups and work balance')
