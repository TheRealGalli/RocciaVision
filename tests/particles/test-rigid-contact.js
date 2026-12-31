import assert from 'node:assert/strict'
import {rigidScene,rigidShots} from '../../engine/rigid-scene.js'
import {createRigidPlayer,rigidMotion} from '../../engine/core/rigid-player.js'
import {contactWetAmount} from '../../engine/core/contact-wet.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-5,x+' != '+y)
const xyz=(a,b)=>a.forEach((v,k)=>near(v,b[k]))
const ball={position:[0,.2,0],velocity:[0,-1,0],radius:.1,angularVelocity:[0,0,5],friction:0}
const spec={seconds:.24,hz:100,fps:25,at:1,units:100,origin:[3,2,1],gravity:[0,0,0],bodies:[ball]}
const contactWet={body:0,radius:.02,depth:.01}
const plain=await rigidScene(spec)
const scene=await rigidScene({...spec,contactWet})
const {contactWet:mark,sampleTime}=scene.report.contact
assert.equal(mark.part,0)
assert.equal(mark.radius,2)
assert.equal(mark.depth,1)
near(mark.from,1.1)
xyz(mark.normal,[-Math.sin(.5),-Math.cos(.5),0])
xyz(mark.center,[3-10*Math.sin(.5),22-10*Math.cos(.5),1])
near(contactWetAmount(mark,mark.center,mark.normal,0,mark.from),0)
near(contactWetAmount(mark,mark.center,mark.normal,0,mark.from+mark.attack),1)
near(contactWetAmount(mark,mark.center,mark.normal,1,mark.from+mark.attack),0)
const player=createRigidPlayer(rigidMotion(scene))
player.sample(sampleTime)
xyz(player.transform(0,mark.center),[3,2,1])
player.sample(1.23)
assert.ok(player.transform(0,mark.center)[0]>3)
assert.deepEqual(scene.tracks,plain.tracks)
mark.center[0]=999
assert.deepEqual(await rigidScene(spec),plain)
assert.notEqual((await rigidScene({...spec,contactWet})).report.contact.contactWet.center[0],999)
const adjusted=await rigidScene({...spec,contactWet:{...contactWet,radius:.05,strength:.3}})
assert.equal(adjusted.report.contact.contactWet.radius,5)
assert.equal(adjusted.report.contact.contactWet.strength,.3)
for(const patch of [{extra:1},{radius:'0.01'},{event:null},{event:2},{body:null},{body:'0'},{depth:0},{radius:'0.01'},{extra:1}]){
 await assert.rejects(rigidScene({...spec,contactWet:{...contactWet,...patch}}),/contactWet/)
}
await assert.rejects(rigidScene({...spec,eventLimit:0,contactWet}),/eventLimit/)
for(const set of [{wetSource:{}},{contactWet:{}}])
 assert.throws(()=>rigidShots([{set}],scene),/wet source slot/)

// Impact inside a tick, well before the final pose. Spinning and rebound
// would move the marker if sampled after the remaining substeps.
const fast=await rigidScene({...spec,hz:20,fps:10,seconds:.1,bodies:[{...ball,
 position:[0,.16,0],angularVelocity:[0,0,20],velocity:[0,-4,0]}],contactWet})
const angle=20*(fast.report.events[0].time-spec.at)
assert.ok(angle>0&&angle<1)
xyz(fast.report.contact.contactWet.normal,[-Math.sin(angle),-Math.cos(angle),0])
xyz(fast.report.contact.contactWet.center,[3-10*Math.sin(angle),18-10*Math.cos(angle),1])

// Swap target at the same impact, then make the support invisible.
const pad={id:'pad',position:[0,-.1,0],size:[1,.2,1],fixed:true,part:7}
const both={...spec,floor:null,bodies:[pad,{...ball,id:'ball'}]}
for(const body of ['pad','ball']){
 const {report}=await rigidScene({...both,contactWet:{...contactWet,body}})
 const c=report.contact.contactWet
 if(body==='pad'){assert.equal(c.part,7);xyz(c.normal,[0,1,0]);xyz(c.center,[3,2,1])}
 else assert.ok(c.normal[1]<-.8)
}
await assert.rejects(rigidScene({...both,bodies:[{...pad,part:null},both.bodies[1]],
 contactWet:{...contactWet,body:'pad'}}),/hidden body/)

// The contact belongs to the nearest pre-cut cell. It must survive camera cuts.
const broken={seconds:.3,units:100,bodies:[{position:[0,.6,0],size:[1,1,1]}],
 fracture:{body:0,energy:.1,grid:[2,2,1],firstPart:12},contactWet}
const split=await rigidScene(broken)
const c=split.report.contact.contactWet
assert.equal(split.report.breaks.length,1)
assert.ok(c.part===12||c.part===13)
assert.equal(c.part,c.center[0]<=0?12:13)
const recipe={video:{duration:1,size:[256,256],fps:30},shots:[{count:100},{from:.2,count:100,set:{wet:.5}}],rigid:broken}
const {data}=await compileParticleVideo('.','.',recipe)
assert.deepEqual(data.acts.map(a=>a.set.contactWet),[c,c])
assert.deepEqual(data.acts.map(a=>a.set.wet),[1,.5])
console.log('Rigid surface contact OK · inverse spin, scales, sides, cache, fractured cells, two camera plans')
