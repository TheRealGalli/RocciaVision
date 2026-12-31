// The axial strike leaves the cube's Z spin intact. Before the cut the
// centres follow arcs. Afterwards they travel on independent straight lines.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidMotion,createRigidPlayer} from '../../engine/core/rigid-player.js'

const tol=5e-7
async function check(fraction,vx,vy){
 const recipe={hz:100,gravity:[0,0,0],floor:null,bodies:[
  {id:'cube',position:[0,0,0],size:[1,1,1],mass:4,velocity:[vx,vy,0],angularVelocity:[0,0,6],friction:0},
  {id:'ball',position:[0,0,.7],radius:.1,velocity:[vx,vy,-2],friction:0}]}
 const fracture={body:'cube',mode:'all',...(fraction===.5?{grid:[2,1,1]}:{cuts:[[fraction],[],[]]}),energy:.2,firstPart:10,separation:.8}
 const w=createBreakWorld(recipe,fracture)
 const scene=await rigidScene({...recipe,fracture,fps:25,seconds:.12})
 const players=[false,true].map(compact=>{
  const doc=JSON.parse(JSON.stringify(rigidMotion(scene,{compact})))
  assert.equal(doc.format,compact?'vision-rigid-motion-2':'vision-rigid-motion-1')
  return createRigidPlayer(doc)
 })
 const parts=[10,11],point=[fraction-.5,.2,-.12]
 const cells=()=>parts.map(id=>w.bodies.find(b=>b.id==='fragment-'+id))
 const rest=cells().map(b=>b.position.slice())
 const distance=(p,q)=>Math.hypot(...p.map((x,k)=>x-q[k]))
 const cut=scene.report.breaks[0]
 assert.equal(scene.report.breaks.length,1)
 assert.deepEqual([cut.body,cut.on,cut.tick],['cube','ball',5])
 assert(cut.separationEnergy>0)
 const times=parts.map(id=>{
  const track=scene.tracks[scene.motion.find(m=>m.firstPart===id).rigid]
  return track.times??track.poses.map((_,i)=>i/track.fps)
 })
 for(const t of times){
  for(const knot of [0,.04,.05,.08,.12])assert(t.includes(knot))
  assert(!t.includes(.10))
 }

 // Independently reconstruct the two physical copies from the solver axes.
 const arms=rest.map(p=>point.map((v,k)=>v-p[k]))
 const physical=(b,i)=>b.position.map((v,k)=>v+arms[i].reduce((s,x,j)=>s+x*b.axes[j][k],0))
 const massCentre=([a,b])=>a.map((v,k)=>fraction*v+(1-fraction)*b[k])
 assert.deepEqual(cells().map(b=>b.mass),[4*fraction,4*(1-fraction)])
 // The axial impulse is -2 on a mass of 4. Separation adds no net momentum.
 assert(Math.abs(cut.impulse-2)<1e-12)
 let before=0,preCentre=0,atKnots=0,between=0,postCentre=0,comError=0
 for(let tick=0;tick<=12;tick++){
   if(tick)w.step()
   const time=tick/recipe.hz,bodies=cells()
   const expected=[vx*time,vy*time,-.5*Math.max(0,time-cut.detachedAt)]
   const physicalGap=distance(...bodies.map(physical))
   assert(distance(massCentre(bodies.map(b=>b.position)),expected)<1e-12)
   if(tick<=cut.tick)assert(physicalGap<1e-12)
   if(tick===10)assert(physicalGap>.05)
   for(const player of players){
     player.sample(time)
     const gap=distance(...parts.map(id=>player.transform(id,point)))
     const centres=parts.map((id,i)=>player.transform(id,rest[i]))
     const error=Math.max(...centres.map((p,i)=>distance(p,bodies[i].position)))
     comError=Math.max(comError,distance(massCentre(centres),expected))
     if(tick<=cut.tick){
       before=Math.max(before,gap)
       preCentre=Math.max(preCentre,error)
     }
     if(times.every(t=>t.includes(time)))atKnots=Math.max(atKnots,error)
     else if(tick>cut.tick)between=Math.max(between,error)
     if(tick===10){
       postCentre=Math.max(postCentre,error)
       assert(Math.abs(gap-physicalGap)<tol)
     }
   }
 }
 assert.equal(w.breaks.length,1)
 assert.equal(w.breaks[0].detachedAt,cut.detachedAt)
 // Seek backwards into the shorter interval leading into the off-grid impact.
 for(const player of players){
   player.sample(.045)
   before=Math.max(before,distance(...parts.map(id=>player.transform(id,point))))
 }
 assert(before<tol,'the two copies of the interface diverge before detachment')
 assert(preCentre<tol,'cell centre misses the intact rotation arc')
 assert(atKnots<tol,'cell centre differs at a stored pose')
 assert(between<tol,'cell centre differs between poses after detachment')
 assert(comError<tol,'mass centre departs from the free-flight trajectory')
 console.log('✓ Rotating cut, both JSON formats',{fraction,before,preCentre,atKnots,between,postCentre,comError})
}

await check(.5,0,0)
await check(.25,.4,-.2)
