import assert from 'node:assert/strict'
import {createGranular} from '../../engine/core/granular.js'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {momentum} from '../../engine/core/rigid-box.js'

const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<=tol,x+' != '+y)
const add=(a,b)=>a.map((v,k)=>v+b[k])
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
function totals(bodies){
 let mass=0,p=[0,0,0],L=[0,0,0],energy=0
 for(const b of bodies){
   const impulse=b.velocity.map(v=>v*b.mass)
   const angular=b.box?momentum(b):b.angularVelocity.map(v=>v*b.inertia)
   mass+=b.mass;p=add(p,impulse)
   L=add(L,add(angular,cross(b.position,impulse)))
   energy+=.5*(dot(impulse,b.velocity)+dot(angular,b.angularVelocity))
 }
 return {moment:[mass,...p,...L],energy}
}
const recipe={hz:480,iterations:12,gravity:[0,0,0],floor:null,bodies:[
 {radius:.24,mass:1.9,position:[-2,.35,.2],velocity:[8,0,0],restitution:.15},
 {id:'rock',size:[1.2,1.3,1.4],rotation:[.1,.2,.3,.85],mass:2,position:[0,0,0],angularVelocity:[.3,-.6,.2],restitution:.1}]}
const fracture={body:'rock',grid:[3,2,2],energy:.3,firstPart:7}
const input=structuredClone({recipe,fracture})
// Off-centre hit between two moving shapes, with simultaneous spin.
function run(){
 const w=createBreakWorld(recipe,fracture).prime(),full=createGranular(recipe).prime()
 const start=structuredClone(w.fragments)
 assert.deepEqual(start.map(p=>p.firstPart),Array.from({length:12},(_,i)=>7+i))
 assert.equal(new Set(w.bodies.map(b=>b.id)).size,13)
 assert.deepEqual(w.bodies.slice(1).map(b=>b.position),start.map(b=>b.position))
 let detached=false,collisions=0
 for(let k=1;k<=140;k++){
   w.step()
   near(w.time,k/480)
   if(!detached){
     full.step()
     const actual=totals(w.bodies),expected=totals(full.bodies)
     expected.moment.forEach((v,i)=>near(v,actual.moment[i]))
     near(expected.energy+(w.breaks[0]?.separationEnergy??0),actual.energy)
     if(!w.breaks.length)continue
     const [event]=w.breaks
     assert.equal(event.on,0)
     assert.equal(event.time,w.events[0].time)
     assert.equal(event.detachedAt,w.time)
     assert.equal(event.tick,w.tick)
     assert.deepEqual(event.normal,w.events[0].normal.map(x=>-x))
     near(event.remainingBefore,event.threshold)
     near(event.separationEnergy,.25*(event.energy-event.threshold))
     assert(event.energy>event.threshold&&event.separationEnergy>0)
     assert(actual.energy<totals(createGranular(recipe).prime().bodies).energy)
     detached=true
   }else collisions+=w.events.filter(e=>e.a!==0&&e.b!==0).length
 }
 assert(collisions>0,'independent cells must collide with each other')
 assert.equal(w.breaks.length,1)
 assert.deepEqual(w.fragments,start)
 return {events:w.breaks,positions:w.bodies.map(b=>b.position)}
}
assert.deepEqual(run(),run())
assert.deepEqual({recipe,fracture},input)

// No destruction by elapsed time, low-energy or disabled contacts.
for(const [r,f] of [[recipe,{...fracture,energy:1000}],[{...recipe,contacts:false},fracture],
 [{...recipe,minImpactSpeed:1000},fracture]]){
 const w=createBreakWorld(r,f)
 for(let i=0;i<110;i++)w.step()
 assert.equal(w.breaks.length,0)
 const [a,b]=w.bodies.slice(1)
 near(Math.hypot(...a.position.map((v,i)=>v-b.position[i])),.4)
}

// Floor work approximately follows mgh(1-e²). Future impulses on the
// intact box are cancelled. Other actors keep their clock and kicks.
const drop={hz:240,iterations:12,bodies:[
 {size:[1,1,1],position:[0,1,0],kicks:[{time:.45,velocity:[50,0,0]}],planar:true},
 {size:[1,1,1],position:[8,4,0],kicks:[{time:.2,velocity:[1,0,0]},{time:.4,velocity:[2,0,0]}]},
 {size:[1,1,1],position:[10,4,0],fixed:true,track:[[0,10,4,0],[1,11,4,0]]}]}
const config={body:0,grid:[2,2,1],energy:1}
{
 const w=createBreakWorld(drop,config),ref=createGranular(drop)
 for(let i=0;i<120;i++){
   w.step();ref.step()
   for(const j of [1,2])w.bodies[j].position.forEach((v,k)=>near(v,ref.bodies[j].position[k]))
 }
 const [event]=w.breaks
 assert.equal(event.on,null)
 assert.equal(event.cancelledKicks,1)
 near(event.energy,9.81*.5*(1-.25**2),.1)
 near(event.time,Math.sqrt(1/9.81),1/240)
 const cells=w.bodies.filter(b=>typeof b.id==='string')
 assert(cells.every(b=>b.position[2]===0&&Math.abs(b.position[0])<1))
 assert(cells[1].position[0]-cells[0].position[0]>.7)
}
// Two sub-threshold impacts on the same support. Only the excess from
// the second impact is available for motion, even at full separation.
const bounce={hz:240,iterations:16,gravity:[0,-10,0],bodies:[
 {size:[1,1,1],position:[0,1.5,0],restitution:.65,planar:true,friction:0}]}
for(const accumulate of [false,true])for(const separation of [0,.5,1]){
 const w=createBreakWorld(bounce,{body:0,grid:[2,1,1],energy:7,accumulate,separation})
 const ref=createGranular(bounce)
 assert.deepEqual(w.damage,{absorbed:0,remaining:7,peak:0,hits:0})
 while(w.tick<120){w.step();ref.step()}
 const first=w.damage
 assert.equal(first.hits,1)
 near(first.peak,5.847,.01)
 near(first.remaining,7-first.peak)
 assert.equal(w.breaks.length,0)
 while(w.tick<260&&w.damage.hits<2){w.step();ref.step()}
 assert.equal(w.damage.hits,2)
 assert.equal(first.hits,1)
 near(w.damage.peak,first.peak)
 if(!accumulate){
   assert.equal(w.breaks.length,0)
   near(w.damage.absorbed,first.peak)
   near(w.damage.remaining,first.remaining)
   continue
 }
 const [hit]=w.breaks
 assert.equal(hit.tick,w.tick)
 assert.deepEqual(hit.normal,[0,1,0])
 near(hit.energy,2.442,.01)
 near(hit.remainingBefore,first.remaining)
 near(hit.separationEnergy,separation*(hit.energy-first.remaining))
 near(totals(w.bodies).energy,totals(ref.bodies).energy+hit.separationEnergy)
 assert.deepEqual(w.damage,{absorbed:7,remaining:0,peak:first.peak,hits:2})
}
// Lowering the event filter to inspect normal contact forces must not
// make resting weight or sustained sliding count as repeated impacts.
for(const speed of [0,5]){
 const w=createBreakWorld({hz:240,iterations:10,minImpactSpeed:0,bodies:[
   {size:[1,1,1],position:[0,.5,0],velocity:[speed,0,0]}]},
   {body:0,grid:[2,1,1],energy:1e-6,accumulate:true})
 let events=0
 for(let i=0;i<120;i++){w.step();events+=w.events.length}
 assert(events>100)
 assert.deepEqual(w.damage,{absorbed:0,remaining:1e-6,peak:0,hits:0})
 assert.equal(w.breaks.length,0)
}
for(const bad of [{accumulate:1},{separation:-.01},{separation:1.1},{separation:NaN},
 {body:2},{firstPart:-1},{firstPart:0xffffff},{grid:[1,1,1]},{grid:[8,8,1]},
 {grid:[1,1,2]},{grid:[1,1.5,1]},{grid:[1,1]},{energy:0},{energy:Infinity},{other:2}]){
 assert.throws(()=>createBreakWorld(drop,{...config,...bad}),/rigid break:/)
}
assert.throws(()=>createBreakWorld(recipe,{...fracture,body:0}),/movable box/)
assert.throws(()=>createBreakWorld({...drop,bodies:[{...drop.bodies[0],inertia:[1,1,1]}]},config),/uniform/)
assert.throws(()=>createBreakWorld({...drop,bodies:[...drop.bodies,{id:'fragment-0',radius:1,position:[0,0,0]}]},config),/reserved/)
console.log('Rigid break OK · impact threshold, rigid motion, conservation at release, cell contacts and repeatability')
