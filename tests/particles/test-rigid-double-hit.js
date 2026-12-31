// Two simultaneous contacts on one intact four-cell block.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const sphere=(id,x)=>({id,position:[x,.61,0],velocity:[0,-1,0],radius:.1,mass:1,restitution:0,friction:0})
const norm2=v=>v.reduce((sum,c)=>sum+c*c,0)
function kinetic(b,drift){
 // At this first contact all cell axes still coincide with the lab axes.
 const spin=b.box?b.moments.reduce((s,m,k)=>s+m*b.angularVelocity[k]**2,0):b.inertia*norm2(b.angularVelocity)
 return .5*(b.mass*norm2(b.velocity.map((v,k)=>v-drift[k]))+spin)
}

function run(reverse,drift=[0,0,0],leftMass=1){
 const left=sphere('left',-.25),right=sphere('right',.25)
 left.mass=leftMass
 const block={id:'block',position:[0,0,0],size:[1,1,1],mass:4,restitution:0,friction:0}
 // Equal Y bounds on the longest sweep axis. Swap only array order.
 const bodies=reverse?[right,block,left]:[left,block,right]
 for(const b of bodies)b.velocity=drift.map((v,k)=>v+(b.velocity?.[k]??0))
 const substepFrame=norm2(drift)?'relative':'world'
 const w=createBreakWorld({hz:100,iterations:12,gravity:[0,0,0],floor:null,bodies,substepFrame},
   {body:'block',mode:'groups',accumulate:true,progressive:true,grid:[4,1,1],firstPart:10,
    energyPerArea:.3,bonds:{radius:.01,detail:true}})
 w.step()
 assert.equal(w.stats.substeps,1)
 assert.equal(w.events.length,2)
 const work=[left,right].map(s=>{
   const hit=w.events.find(e=>e.a===s.id||e.b===s.id)
   assert(hit&&(hit.a==='block'||hit.b==='block'))
   near(hit.time,.01)
   const point=[s.position[0],.5,0]
   point.forEach((v,k)=>near(hit.point[k],v+drift[k]*hit.time))
   near(hit.speed,1)
   if(leftMass===1)near(hit.impulse,2/3)
   return .5*hit.speed*hit.impulse
 })
 // Measure the loss in the initial block frame, including cell spin.
 assert.equal(w.bodies.length,6)
 const available=.5*(leftMass+1)-w.bodies.reduce((sum,b)=>sum+kinetic(b,drift),0)
 if(leftMass===1){
   for(const b of w.bodies)near(b.velocity[1],drift[1]-1/3)
   near(available,2/3)
 }else assert(work[0]>work[1])
 near(work[0]+work[1],available)
 const {hits,absorbed,remaining,bonds}=w.damage
 const faces=bonds.faces.map((f,i)=>{
   assert.deepEqual([f.a,f.b,f.axis],[10+i,11+i,'X'])
   near(f.capacity,.3)
   assert(f.absorbed>=0&&f.absorbed<=f.capacity)
   return f.absorbed
 })
 assert.equal(faces.length,3)
 near(faces.reduce((a,b)=>a+b,0),absorbed)
 near(absorbed+remaining,.9)
 assert.equal(hits,2,'both simultaneous strikes must contribute')
 near(absorbed,available)
 assert.equal(bonds.exhausted,2)
 assert.deepEqual(bonds.groups,[[10],[11,12],[13]])
 near(faces[0],.3)
 near(faces[1],available-.6)
 near(faces[2],.3)
 assert.equal(w.breaks.length,1)
 const [cut]=w.breaks
 near(cut.separationEnergy,0)
 near(cut.energy,available)
 assert.deepEqual(cut.groups,bonds.groups)
 assert.equal(cut.contributors.length,2)
 for(const [i,s] of [left,right].entries()){
   const c=cut.contributors.find(c=>c.on===s.id)
   assert.equal(c?.body,'block')
   near(c.energy,work[i])
 }
 near(cut.contributors.reduce((sum,c)=>sum+c.energy,0),cut.energy)
 return {work,available,faces}
}

function compare(a,b){
 near(a.available,b.available)
 a.work.forEach((v,i)=>near(v,b.work[i]))
 a.faces.forEach((v,i)=>near(v,b.faces[i]))
}
const ref=run(false),drift=[12,25,-7]
compare(ref,run(true))
compare(ref,run(false,drift))
compare(ref,run(true,drift))
// Unequal impulses reveal swapped contributor IDs even with identical cuts.
const stronger=run(false,drift,1.1)
compare(stronger,run(true,drift,1.1))
console.log('✓ Double hit, both orders and common drift',ref.faces,stronger.work)
