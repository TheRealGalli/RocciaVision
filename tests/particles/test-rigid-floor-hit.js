// A falling cube reaches the floor just as a sphere hits its side at the
// centre of mass. With zero friction the two impulses act independently.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-9,x+' != '+y)
const norm2=v=>v.reduce((sum,c)=>sum+c*c,0)
function kinetic(b){
 // No rotation before contact, so cell axes still match the lab axes.
 const spin=b.box?b.moments.reduce((s,m,k)=>s+m*b.angularVelocity[k]**2,0):b.inertia*norm2(b.angularVelocity)
 return .5*(b.mass*norm2(b.velocity)+spin)
}
const exchange={metresPerUnit:2,kilogramsPerUnit:3}
const scale=exchange.kilogramsPerUnit*exchange.metresPerUnit**2

async function check(speed,capacity,reverse){
 const cube={id:'cube',position:[0,.51,0],size:[1,1,1],velocity:[0,-1,0],mass:4,restitution:0,friction:0}
 const ball={id:'ball',position:[-.6-speed/100,.5,0],radius:.1,velocity:[speed,0,0],mass:1,restitution:0,friction:0}
 const recipe={hz:100,iterations:16,gravity:[0,0,0],floor:0,bodies:reverse?[ball,cube]:[cube,ball]}
 const fracture={body:'cube',mode:'groups',accumulate:true,progressive:true,grid:[1,4,1],firstPart:10,
   energyPerArea:capacity,bonds:{radius:.01,detail:true}}
 const w=createBreakWorld(recipe,fracture)
 w.step()
 assert.equal(w.stats.substeps,1)
 assert.equal(w.events.length,2)
 assert.equal(w.damage.hits,2)
 assert.equal(w.breaks.length,1)
 const [cut]=w.breaks
 const floorWork=.5*cube.mass,ballWork=.5*(4/5)*speed**2
 const primary=floorWork>ballWork?null:'ball'
 assert.equal(cut.on,primary)
 assert.equal(cut.contributors.length,2)
 for(const [on,expected] of [[null,floorWork],['ball',ballWork]]){
   const hit=w.events.find(e=>e.a==='cube'&&e.b===on||e.b==='cube'&&e.a===on)
   assert(hit)
   near(hit.time,.01)
   near(.5*hit.speed*hit.impulse,expected)
   const c=cut.contributors.find(c=>c.on===on)
   assert.equal(c?.body,'cube')
   near(c.energy,expected)
 }
 const initial=.5*(cube.mass+ball.mass*speed**2)
 const final=w.bodies.reduce((sum,b)=>sum+kinetic(b),0)
 near(final,.5*5*(speed/5)**2)
 const loss=initial-final
 near(cut.contributors.reduce((sum,c)=>sum+c.energy,0),loss)
 near(cut.energy,loss)
 near(cut.separationEnergy,0)
 near(w.damage.absorbed,loss)
 const {faces,exhausted,groups}=w.damage.bonds
 assert.equal(exhausted,2)
 assert.deepEqual(groups,[[10],[11],[12,13]])
 near(faces.reduce((sum,f)=>sum+f.absorbed,0),loss)

 const spec={...recipe,fracture,seconds:.01,exchange}
 const {report}=await rigidScene(spec)
 const metric=report.exchange
 const floor=metric.events.find(e=>e.b===null)
 assert.equal(floor?.a,'cube')
 assert.deepEqual(floor.partsB,[])
 assert.equal(metric.breaks.length,1)
 const [split]=metric.breaks
 assert.equal(split.on,primary)
 if(primary===null)assert.deepEqual(split.supportParts,[])
 assert.equal(split.contributors.length,2)
 for(const c of cut.contributors){
   const entry=split.contributors.find(e=>e.on===c.on)
   assert.equal(entry?.body,'cube')
   near(entry.energyJ,c.energy*scale)
 }
 near(split.energyJ,loss*scale)
 const quiet=await rigidScene({...spec,eventLimit:0})
 assert.deepEqual(quiet.report.exchange.events,[])
 assert.deepEqual(quiet.report.exchange.breaks,metric.breaks)
 console.log('✓ Floor and ball', {primary,initial,final,loss,energyJ:split.energyJ})
}

// Keep two faces exhausted in both cases, changing the dominant contact.
await check(1,1,false)
await check(3,2.4,true)
