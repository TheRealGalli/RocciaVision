import assert from 'node:assert/strict'
import {createBreakWorld} from '../../engine/core/rigid-break.js'
import {rigidScene} from '../../engine/rigid-scene.js'
import {rigidExchange} from '../../engine/rigid-exchange.js'
import {createRigidPlayer,rigidMotion} from '../../engine/core/rigid-player.js'

const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<tol,x+' != '+y)
const recipe={hz:100,gravity:[0,0,0],floor:null,bodies:[
 {id:'pad',mass:4,size:[1,1,1],position:[0,0,0],rotation:[0,1,0,1]},
 {position:[0,.64,.25],radius:.1,velocity:[0,-1,0]},
 {id:'side',position:[0,.8,-.4],velocity:[0,-1,0],radius:.1}]}
const fracture={body:'pad',mode:'groups',firstPart:10,cuts:[[.2,.8],[],[]],energyPerArea:.29,
 bonds:{radius:.1,detail:true},progressive:true,accumulate:true}
const exchange={metresPerUnit:1,kilogramsPerUnit:1}
const spec={...recipe,seconds:.32,units:100,fracture,exchange}
for(const patch of [{accumulate:false},{mode:'all'},{progressive:'true'}])
 assert.throws(()=>createBreakWorld(recipe,{...fracture,...patch}),/progressive/)
const scene=await rigidScene(spec)
const {report}=scene
const [first,last]=report.breaks
assert.deepEqual(report.breaks.map(b=>b.tick),[4,22])
assert.deepEqual(first.groups,[[10],[11,12]])
assert.deepEqual(last.groups,[[10],[11],[12]])
assert.equal(last.body,'fragment-12')
assert.equal(last.on,'side')
assert.equal(first.sourceParts,undefined)
assert.deepEqual(last.sourceParts,[11,12])
assert.deepEqual(report.exchange.breaks[1].sourceParts,[11,12])
assert.notEqual(report.exchange.breaks[1].sourceParts,last.sourceParts)
const legacy=structuredClone(report)
delete legacy.breaks[1].sourceParts
assert.deepEqual(rigidExchange(legacy,exchange),report.exchange)
assert.equal(last.separationEnergy,0)
assert.ok(last.energy>last.absorbed)
near(first.energy+last.absorbed,.58)
assert.equal(report.damage.hits,2)
assert.equal(report.damage.remaining,0)
assert.equal(report.damage.bonds.exhausted,2)
assert.deepEqual(report.damage.bonds.groups,last.groups)
assert.equal(scene.tracks.length,5)
assert.deepEqual(report.exchange.breaks[1].parts,[12])
near(report.exchange.breaks[1].absorbedJ,last.absorbed)
const reduced=await rigidScene({...spec,reduce:{angleTolerance:1,positionTolerance:100},eventLimit:0})
assert.deepEqual(reduced.report.exchange.breaks,report.exchange.breaks)
const stamped=await rigidScene({...spec,contactWet:{body:'fragment-12',event:1,radius:.1,depth:.03}})
assert.equal(stamped.report.contact.contactWet.part,12)
const control=createBreakWorld(recipe,{...fracture,progressive:false})
const world=createBreakWorld(recipe,fracture)
const players=[scene,reduced].map(s=>createRigidPlayer(JSON.parse(JSON.stringify(rigidMotion(s)))))
const atRest=new Map(world.bodies.map(b=>[b.id,b.position.map(x=>100*x)]))
for(let tick=1;tick<=32;tick++){
 world.step()
 control.step()
 for(const b of world.bodies){
   const ref=control.bodies.find(q=>q.id===b.id)
   if(tick<=22){
     // No excess work recycled at the second split. Every material cell
     // (including the unaffected island) must keep its state at the switch.
     for(const k of ['position','rotation','velocity','angularVelocity'])
       b[k].forEach((v,i)=>near(v,ref[k][i]))
   }
   if(tick%2===0&&b.id.toString().startsWith('fragment-')){
     const part=report.parts.find(p=>p.id===b.id).part
     players[0].sample(tick/100)
     players[0].transform(part,atRest.get(b.id)).forEach((x,i)=>near(x,b.position[i]*100,1e-5))
   }
 }
}
assert.equal(control.breaks.length,1)
for(const player of players){
 for(const t of [.22,.135,.21,.03,.04,.067,.201,.216]){
   player.sample(t)
   const p=player.transform(11,[0,0,-30]),q=player.transform(12,[0,0,-30])
   p.forEach((v,i)=>near(v,q[i]))
 }
}
const weak=await rigidScene({...spec,fracture:{...fracture,energyPerArea:.3}})
assert.equal(weak.report.breaks.length,1)
assert.ok(weak.report.damage.remaining>0)
assert.equal(weak.report.damage.hits,2)
assert.equal(weak.tracks.length,4)
for(const patch of [{sourceParts:[10,11]},{sourceParts:[12,11]},{tick:4},{body:'fragment-10'},{groups:[[10,11],[12]]},{absorbed:.5},{separationEnergy:.1}]){
 const r=structuredClone(reduced.report)
 Object.assign(r.breaks[1],patch)
 assert.throws(()=>rigidExchange(r,exchange),/rigid exchange/)
}

// Two simultaneous impacts on disconnected islands share a solver tick.
// The report follows material order even when the preview ends mid-tick.
const ball=(id,x,y,v)=>({id,radius:.06,position:[x,y,0],velocity:[v,0,0]})
const pair={...spec,seconds:.1,bodies:[ball('north',-.73,.16,2.5),
 {id:'pad',size:[1,1,1],position:[0,0,0],mass:4},ball('south',-.73,-.16,2.5),ball('init',.58,0,-1)],
 fracture:{...fracture,cuts:[[],[.2,.5,.8],[]],bonds:{radius:.025},energyPerArea:.3}}
for(const swap of [false,true]){
 if(swap)[pair.bodies[0],pair.bodies[2]]=[pair.bodies[2],pair.bodies[0]]
 const full=await rigidScene(pair)
 assert.deepEqual(full.report.breaks.map(b=>b.tick),[2,7,7])
 assert.deepEqual(full.report.breaks.map(b=>b.body),['pad','fragment-11','fragment-12'])
 assert.equal(full.report.damage.remaining,0)
 assert.deepEqual(full.report.exchange.breaks.map(b=>b.sourceParts),[undefined,[10,11],[12,13]])
 const short=await rigidScene({...pair,eventLimit:2})
 assert.deepEqual(short.report.exchange.breaks,full.report.exchange.breaks)
 const bad=structuredClone(short.report)
 bad.breaks[1].groups=[[10,11],[12],[13]]
 assert.throws(()=>rigidExchange(bad,exchange),/unrelated group/)
}
console.log('Progressive fracture OK · two splits, subframe seams, independent motion, truncated metric exchange')
