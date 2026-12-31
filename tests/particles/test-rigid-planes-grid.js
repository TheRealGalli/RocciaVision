import assert from 'node:assert/strict'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
const sum=(list,f)=>list.reduce((s,t)=>s+f(t),0)
const planeEnergyPerArea=[[.0625,.75],[.5],[.25]]
const fracture={body:'block',firstPart:10,mode:'all',cuts:[[.25,.625],[1/3],[.75]],
 planeEnergyPerArea,bonds:{radius:1,detail:true}}
const common={friction:0,restitution:.5}
const spec={seconds:.1,hz:10,gravity:[0,0,0],floor:null,linearCCD:true,maxSubsteps:1,fracture,bodies:[
 {...common,id:'block',mass:3,size:[4,6,8],position:[0,0,0]},
 {...common,id:'ball',mass:1,radius:.25,position:[0,0,4.75],velocity:[0,0,-8]}
]}

// Local cuts X=-1,+.5, Y=-1, Z=2. Cell widths (1,1.5,1.5), (2,4), (6,2).
// Each patch lists its two part IDs, area and squared distance from (0,0,4).
const planes=[
 ['X',0,48,.0625,[[10,11,12,6],[13,14,24,5],[16,17,4,2],[19,20,8,1]]],
 ['X',1,48,.75,[[11,12,12,5.25],[14,15,24,4.25],[17,18,4,1.25],[20,21,8,.25]]],
 ['Y',0,32,.5,[[10,13,6,6],[11,14,9,5],[12,15,9,5.25],[16,19,2,2],[17,20,3,1],[18,21,3,1.25]]],
 ['Z',0,24,.25,[[10,16,2,6],[11,17,3,5],[12,18,3,5.25],[13,19,4,5],[14,20,6,4],[15,21,6,4.25]]]
]

// Reduced mass .75, approach speed 8 and restitution .5 give impulse 9
// and loss 18. The first X plane saturates completely, without detachment.
// All other patches share the remaining 15 by area / (1 + distance²).
const work=.5*.75*8**2*(1-.5**2)
const weight=([,,area,d2])=>area/(1+d2)
const scale=(work-3)/sum(planes.slice(1),p=>sum(p[4],weight))
const {report}=await rigidScene(spec)
const {damage,events,breaks}=report
const {bonds}=damage
assert.equal(events.length,1)
near(events[0].time,.0625)
near(events[0].impulse,9)
near(damage.peak,work)
near(damage.area,152)
near(damage.threshold,61)
near(damage.absorbed,work)
near(damage.remaining,43)
assert.deepEqual(damage.planeEnergyPerArea,planeEnergyPerArea)
assert.equal(breaks.length,0)
assert.equal(bonds.faces.length,20)
assert.equal(bonds.planes.length,4)
assert.equal(bonds.exhausted,4)
assert.equal(bonds.components,2)

for(const [i,[axis,index,area,rate,patches]] of planes.entries()){
 const row=bonds.planes[i]
 assert.deepEqual([row.axis,row.index],[axis,index])
 assert.equal(row.faces,patches.length)
 assert.equal(row.exhausted,i===0?4:0)
 near(row.area,area)
 near(row.energyPerArea,rate)
 near(row.capacity,area*rate)
 let used=0
 for(const patch of patches){
  const [a,b,size]=patch
  const face=bonds.faces.find(f=>f.a===a&&f.b===b)
  assert.ok(face,'Missing patch '+a+' / '+b)
  assert.deepEqual([face.axis,face.plane],[axis,index])
  near(face.area,size)
  near(face.capacity,size*rate)
  const share=scale*weight(patch)
  assert.equal(share>size*rate,i===0)
  const absorbed=Math.min(share,size*rate)
  near(face.absorbed,absorbed)
  used+=absorbed
 }
 near(row.absorbed,used)
 near(row.remaining,area*rate-used)
}
for(const key of ['area','absorbed','remaining'])
 near(sum(bonds.planes,p=>p[key]),damage[key])
near(sum(bonds.planes,p=>p.capacity),damage.threshold)
near(sum(bonds.faces,f=>f.absorbed),bonds.absorbed)
near(bonds.absorbed,work)
