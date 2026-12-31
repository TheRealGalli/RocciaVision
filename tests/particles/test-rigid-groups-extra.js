// CPU only. An implicit body precedes the parent. Two later hits address
// non-leading cells, once on each side of the reported contact.
import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {createRigidPlayer,rigidMotion} from '../../engine/core/rigid-player.js'

const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
const ticks=12,hz=100,units=100,at=.25
for(const axis of [1,2]){
 // Rotate local Z onto world -Y. Exercise both ends of the part ID range.
 const sign=axis===1?1:-1,start=axis===1?0:0xfffffc
 const cuts=[[],[],[]]
 cuts[axis]=axis===1?[.14,.5,.75]:[.21,.56,.82]
 const bounds=[0,...cuts[axis],1]
 const ball=(x,s)=>({radius:.06,position:[x,sign*s,0],velocity:[-Math.sign(x),0,0]})
 const box={mass:4,size:[1,1,1],position:[0,0,0],rotation:axis===1?[0,0,0,1]:[1,0,0,1]}
 const recipe={hz,gravity:[0,0,0],floor:null,bodies:[ball(-.66,.4),box,ball(-.625,-.18),ball(.58,bounds[2]-.5)]}
 const fracture={body:1,mode:'groups',firstPart:start,cuts,energyPerArea:.3,bonds:{radius:.025,detail:true}}
 const parts=[start,start+1,start+2,start+3],groups=[parts.slice(0,2),parts.slice(2)]
 const ids=parts.map(p=>'fragment-'+p)
 const w=createBreakWorld(recipe,fracture),events=[],frames=[]
 const capture=()=>frames.push(new Map(w.bodies.map(b=>[b.id,b.position.map(x=>units*x)])))
 capture()
 for(let tick=1;tick<=ticks;tick++){
   w.step()
   capture()
   assert.deepEqual(w.bodies.map(b=>b.id),[0,ids[0],2,3,ids[1],ids[2],ids[3]])
   const cells=ids.map(id=>w.bodies.find(b=>b.id===id))
   for(const i of [0,2]){
     const a=cells[i],b=cells[i+1]
     assert.deepEqual(a.rotation,b.rotation)
     assert.deepEqual(a.angularVelocity,b.angularVelocity)
     // Relative centres remain fixed along the rotating local axis.
     const span=(bounds[i+2]-bounds[i])/2
     for(let k=0;k<3;k++)near(b.position[k]-a.position[k],a.axes[axis][k]*span)
   }
   for(const e of w.events)events.push({...e,tick,time:at+e.time})
 }
 assert.equal(w.breaks.length,1)
 const split=w.breaks[0]
 assert.equal(split.tick,2)
 assert.equal(split.partial,true)
 assert.equal(split.on,3)
 assert.equal(split.separationEnergy,0)
 assert.deepEqual(split.groups,groups)
 assert.deepEqual(w.damage.bonds.groups,groups)
 assert.equal(w.damage.bonds.exhausted,1)
 assert(w.damage.bonds.faces.every(f=>f.axis==='XYZ'[axis]))
 assert(distance(w.bodies[1].rotation,w.bodies[5].rotation)>1e-5)
 const left=events.findIndex(e=>e.a===ids[1]&&e.b===2)
 const right=events.findIndex(e=>e.a===0&&e.b===ids[3])
 assert(left>0&&right>left)
 assert(events.some(e=>e.tick>split.tick&&e.a===ids[1]&&e.b===ids[2]))
 assert(events.filter(e=>e.tick>split.tick).every(e=>e.a!==1&&e.b!==1))

 const event=axis===1?left:right,cell=axis===1?1:3
 const scene=await rigidScene({...recipe,at,seconds:ticks/hz,fps:hz,units,fracture,eventLimit:32,
   contactWet:{event,body:ids[cell],radius:.05,depth:.03},
   exchange:{metresPerUnit:1,kilogramsPerUnit:1}})
 const {report,motion}=scene
 assert.deepEqual(report.events,events)
 assert.deepEqual(report.breaks[0].groups,groups)
 assert.deepEqual(report.exchange.breaks[0].groups,groups)
 report.fracture.masses.forEach((mass,i)=>near(mass,4*(bounds[i+1]-bounds[i])))
 const byId=new Map(report.parts.map(p=>[p.id,p.part]))
 assert.equal(byId.size,7)
 assert.deepEqual(ids.map(id=>byId.get(id)),parts)
 assert.deepEqual([0,2,3].map(id=>byId.get(id)),start?[0,1,2]:[4,5,6])
 const exchanged=report.exchange.events
 assert.deepEqual(exchanged[0].partsA,parts)
 assert.deepEqual(exchanged[left].partsA,[parts[1]])
 assert.deepEqual(exchanged[left].partsB,[byId.get(2)])
 assert.deepEqual(exchanged[right].partsA,[byId.get(0)])
 assert.deepEqual(exchanged[right].partsB,[parts[3]])
 const mark=report.contact.contactWet
 assert.equal(mark.part,parts[cell])
 near(mark.center[0],-units/2,1e-6)
 near(mark.normal[0],-1,1e-6)
 const u=sign*mark.center[1]/units+.5
 assert(u>bounds[cell]&&u<bounds[cell+1])
 const tracks=parts.map(p=>motion.find(j=>j.firstPart===p).rigid)
 assert.equal(tracks[0],tracks[1]);assert.equal(tracks[2],tracks[3])
 assert.notEqual(tracks[0],tracks[2])
 const player=createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(scene))))
 let maxError=0
 for(let tick=ticks;tick>=0;tick--){
   player.sample(at+tick/hz)
   for(const [id,p] of byId){
     const x=player.transform(p,frames[0].get(id))
     maxError=Math.max(maxError,distance(x,frames[tick].get(id)))
   }
 }
 assert(maxError<2e-5,'playback error '+maxError)
 console.log('✓ Grouped fracture on local '+'XYZ'[axis],{ticks,events:events.length,part:mark.part,maxError})
}
