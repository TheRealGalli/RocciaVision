import test from 'node:test'
import assert from 'node:assert/strict'
import {createBrain} from '../../engine/game/brain.js'

const actor=(id,x=0,z=0)=>({id,center:[x,.9,z],velocity:[0,0,0],height:1.8,radius:.32,health:10})
const wall={id:100,min:[-1,0,-5],max:[1,3,-4]}
const floor={id:101,min:[-50,-1,-50],max:[50,0,50]}
const tick=1/120
const instant={reaction:0,telegraph:0}

test('sight uses exact 3D slabs, range, full horizontal FOV and mortality',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 const see=b=>createBrain({fov:Math.PI/2,sight:10}).step(tick,me,foe,b).visible
 assert.equal(see([floor]),true)
 assert.equal(see([wall]),false)
 assert.equal(see([{min:[0,0,-5],max:[1,3,-5]}]),false)
 assert.equal(see([{min:[-3,1,-5],max:[3,3,-4]}]),true)
 foe.center[2]=1
 assert.equal(see([]),false)
 foe.center[2]=-10.001
 assert.equal(see([]),false)
 foe.center[2]=-2
 foe.health=0
 assert.equal(see([]),false)
 me.health=0
 assert.equal(createBrain().step(tick,me,foe).state,'dead')
})

test('fixed-tick reaction and interruptible telegraph precede every burst',()=>{
 const a=createBrain({reaction:.1,telegraph:.2,burst:.1,recovery:.2})
 const me=actor(1),foe=actor(2,0,-10)
 const frame=(wall=[])=>a.step(tick,me,foe,wall)
 for(let i=0;i<84;i++){
  const out=frame()
  assert.equal(out.state,i<12?'react':i<36?'windup':i<48?'burst':i<72?'recover':'windup')
  assert.equal(out.fire,i>=36&&i<48)
  assert.ok(out.telegraph>=0&&out.telegraph<=1)
 }
 assert.equal(frame([wall]).state,'search')
 assert.equal(frame().state,'react')
 for(let i=1;i<36;i++)assert.equal(frame().fire,false)
 assert.equal(frame().fire,true)
 assert.equal(frame([wall]).fire,false)
})

test('hidden targets cannot steer, aim or refresh memory by moving or changing velocity',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 const a=createBrain({memory:.25}),b=createBrain({memory:.25})
 for(const bot of [a,b])bot.step(tick,me,foe)
 for(let i=0;i<60;i++){
  foe.center[0]=Math.sin(i)
  foe.velocity[0]=i
  const x=a.step(tick,me,foe,[wall]),y=b.step(tick,me,null,[wall])
  assert.deepEqual(x,y)
  assert.equal(x.fire,false)
  assert.equal(x.state,i<30?'search':'idle')
  if(i>=30)assert.equal(Math.hypot(x.x,x.z),0)
 }
 assert.equal(createBrain().step(tick,me,foe,[wall]).state,'idle')
})

test('aim respects maximum angular velocity and tracks a moving intercept',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 const a=createBrain({...instant,turnRate:1,yaw:Math.PI/2})
 const out=a.step(.01,me,foe)
 assert.ok(Math.abs(out.yaw-(Math.PI/2-.01))<1e-10)
 assert.equal(out.fire,false)
 foe.velocity[0]=4
 const b=createBrain({...instant,turnRate:100,projectileSpeed:20})
 const lead=b.step(.01,me,foe)
 assert.ok(Math.abs(Math.sin(lead.yaw)-.2)<1e-9)
 assert.equal(lead.fire,true)
 const block={id:55,min:[.7,.3,-5],max:[1.2,2,-3]}
 const cover=b.step(.01,me,foe,[block])
 assert.equal(cover.visible,true)
 assert.equal(cover.fire,false)
})

test('friends in the shot prevent fire, with no mutation of input',()=>{
 const me=actor(1),foe=actor(2,0,-10),ally=actor(3,0,-6)
 const a=createBrain(instant)
 const copy=structuredClone([me,foe,ally])
 assert.equal(a.step(tick,me,foe,[],[ally]).fire,false)
 assert.deepEqual([me,foe,ally],copy)
 ally.center[2]=-11
 assert.equal(a.step(tick,me,foe,[],[ally]).fire,true)
 ally.center[2]=0
 const o=a.step(tick,me,foe,[],[me,ally])
 assert.ok(Math.hypot(o.x,o.z)<=1+1e-12)
})

test('A* steers around a newly closed obstacle toward the remembered spot',()=>{
 const me=actor(1),foe=actor(2,0,-9)
 const a=createBrain({memory:6})
 a.step(tick,me,foe)
 let widest=0
 for(let i=0;i<480;i++){
  const o=a.step(tick,me,null,[wall,floor])
  const s=Math.sin(o.yaw),c=Math.cos(o.yaw)
  me.center[0]+=(o.x*c+o.z*s)*tick*4
  me.center[2]+=(o.x*s-o.z*c)*tick*4
  const [x,,z]=me.center
  widest=Math.max(widest,Math.abs(x))
  assert.ok(Math.abs(x)>=1.32||z>=-3.68||z<=-5.32)
 }
 assert.ok(widest>1.3)
 assert.ok(Math.hypot(me.center[0],me.center[2]+9)<.02)
})

test('seeded tactics repeat, differ by role and stay normalized',()=>{
 function run(seed,style){
  const a=createBrain({seed,style}),me=actor(1),foe=actor(2,0,-8)
  return Array.from({length:300},()=>{
   const o=a.step(tick,me,foe)
   assert.ok(Math.hypot(o.x,o.z)<=1+1e-12)
   return [o.x,o.z]
  })
 }
 assert.deepEqual(run(1,'orbit'),run(1,'orbit'))
 assert.notDeepEqual(run(1,'orbit'),run(99,'orbit'))
 assert.ok(run(2,'pressure')[0][1]>0)
 assert.ok(run(2,'kite')[0][1]<0)
})

test('XY movement uses world X and jump requests are pulses',()=>{
 const me=actor(1),foe=actor(2,10,0)
 const a=createBrain({dimension:2,style:'pressure'})
 const step={min:[.6,0,-1],max:[.8,.6,1]}
 const first=a.step(tick,me,foe,[step,floor])
 assert.equal(first.z,0)
 assert.equal(first.x,1)
 assert.equal(first.jump,true)
 assert.equal(a.step(tick,me,foe,[step,floor]).jump,false)
})

test('invalid input and absent targets',()=>{
 for(const bad of [{reaction:-1},{seed:1.5},{style:'missing'},{turnRate:Infinity},{dimension:4},{fov:7}])
  assert.throws(()=>createBrain(bad),/brain/)
 const a=createBrain()
 assert.throws(()=>a.step(NaN,actor(1),null),/dt/)
 assert.equal(a.step(tick,actor(1),null).state,'idle')
})

test('motor follows alternate paths at walking and sprint speeds',async()=>{
 const {createMotor}=await import('../../engine/game/movement.js')
 for(const speed of [3,8,16]){
  const m=createMotor({maxSpeed:speed})
  const me=actor(1),foe=actor(2,0,-10),ai=createBrain({memory:8})
  const boxes=[floor,wall]
  ai.step(tick,me,foe)
  for(let i=0;i<800;i++){
   const input=ai.step(tick,me,null,boxes)
   m.step(tick,input,boxes)
   me.center[0]=m.position[0]
   me.center[2]=m.position[2]
   assert.equal(m.stuck,false)
   assert.equal(m.grounded,true)
  }
  assert.ok(Math.hypot(me.center[0],me.center[2]+10)<.02)
 }
})

test('short-range weapons close the distance and a cornered agent sidesteps',()=>{
 const me=actor(1),foe=actor(2,0,-8)
 const ai=createBrain({style:'kite',range:4})
 assert.ok(ai.step(tick,me,foe).z>0)
 foe.center[2]=-1
 const o=ai.step(tick,me,foe,[{min:[-10,0,.4],max:[10,4,1]}])
 assert.ok(Math.abs(o.x)>.8)
 assert.equal(Math.abs(o.z),0)
})

test('predicted 3D aim intercepts a moving sphere in the combat simulation',async()=>{
 const {createCombat}=await import('../../engine/game/combat.js')
 const me=actor(1),foe=actor(2,0,-10)
 foe.velocity=[5,2,-1]
 const ai=createBrain({...instant,turnRate:100,projectileSpeed:20})
 const shot=ai.step(tick,me,foe)
 assert.equal(shot.fire,true)
 const {yaw,pitch}=shot,c=Math.cos(pitch),fire=createCombat()
 fire.fire({owner:1,origin:me.center,speed:20,damage:1,
  direction:[Math.sin(yaw)*c,Math.sin(pitch),-Math.cos(yaw)*c]})
 for(let i=0;i<100;i++){
  foe.previousCenter=foe.center
  foe.center=foe.center.map((x,j)=>x+tick*foe.velocity[j])
  fire.step(tick,[me,foe],[])
 }
 assert.equal(foe.health,9)
})

// Use the same metric compilation, motor and optional contact solver as the host.
// The sight ray is intentionally off centre and the hit sphere differs from
// the motor width. An AI searching around the end of the wall fails the test.
async function doorway({axis,sign,speed,width,depth=.2,edit}){
 const {createWorld}=await import('../../engine/game/world.js')
 const k=axis==='x'?0:2,j=2-k
 const xyz=(x,y,z)=>k===0?[x,y,z]:[z,y,x]
 const world=createWorld({
  bodyContacts:true,boxes:[floor],
  elements:[{id:'door',center:[0,1.5,0],dimensions:xyz(40,3,depth),
    opening:{width,height:2.2,axis}}],
  player:{position:xyz(-.25,0,-4*sign),health:1e6},
  actors:[{position:xyz(.25,0,2*sign),motor:{maxSpeed:speed,radius:.32},
    radius:.5,ai:{spacing:1.5,style:'orbit',memory:4}}]
 })
 const bot=world.actors[1]
 let hidden=false,entered=false
 for(let i=0;i<320;i++){
  if(edit&&i===8)world.editElements([{id:'door',set:{opening:edit}}])
  world.advance(tick)
  if(i===0)assert.equal(bot.input.visible,true)
  if(!bot.input.visible){
   hidden=true
   assert.equal(bot.input.fire,false)
  }
  assert.ok(Math.abs(bot.center[k])<2)
  assert.equal(bot.motor.stuck,false)
  assert.equal(bot.motor.grounded,true)
  const {offset,width:span}=world.map.elements[0].opening
  const edge=depth/2+bot.motor.radius
  if(Math.abs(bot.center[j])<edge-1e-8){
   entered=true
   assert.ok(Math.abs(bot.center[k]-offset)+bot.motor.radius<=span/2+1e-8)
  }
  if(bot.center[j]*sign< -edge){
   assert.ok(entered)
   assert.equal(world.map.version,edit?1:0)
   if(edit)assert.ok(hidden)
   return
  }
 }
 assert.fail('agent did not traverse the available opening')
}

test('clear sight near a jamb still requires full motor clearance on both axes',async()=>{
 for(const axis of ['x','z'])for(const sign of [-1,1])for(const width of [.64,.641,.7])
  await doorway({axis,sign,width,speed:8})
})

test('in-flight map edits supersede the old detour without resetting the actor',async()=>{
 for(const axis of ['x','z'])for(const speed of [3,8,16,24]){
  await doorway({axis,sign:1,width:.59,speed,depth:.7,edit:{width:.65,offset:-.75}})
  await doorway({axis,sign:-1,width:.7,speed,edit:{offset:.9}})
 }
})

test('a ray under a low lintel does not send the body through until raised',async()=>{
 const {createMap}=await import('../../engine/game/map.js')
 const {createMotor}=await import('../../engine/game/movement.js')
 const map=createMap([{id:'door',center:[0,1.5,0],dimensions:[6,3,.2],
    opening:{width:.72,height:1.2}}])
 const walls=[floor,{id:5,min:[-4,0,-12],max:[-3,3,12]},
  {id:6,min:[3,0,-12],max:[4,3,12]},
  {id:7,min:[-4,0,11],max:[4,3,12]}]
 const me=actor(1,.15,2),target=actor(2,0,-5),ai=createBrain({spacing:1.5})
 me.motor=createMotor({position:[.15,0,2]})
 me.velocity=me.motor.velocity
 function advance(){
  const boxes=walls.concat(map.current.boxes)
  const input=ai.step(tick,me,target,boxes)
  me.motor.step(tick,input,boxes)
  me.center[0]=me.motor.position[0]
  me.center[2]=me.motor.position[2]
  return input
 }
 for(let i=0;i<80;i++){
  const input=advance()
  assert.equal(input.visible,true)
  assert.equal(input.z,0)
 }
 map.edit([{id:'door',set:{opening:{height:1.8}}}])
 assert.ok(advance().z>0)
 for(let i=0;i<80;i++)advance()
 assert.ok(me.center[2]<-.42)
})

test('pairs yield at a one-body opening and cooperate without firing through walls',async()=>{
 const {createWorld}=await import('../../engine/game/world.js')
 for(const axis of ['x','z'])for(const near of [true,false]){
  const xyz=(x,z)=>axis==='x'?[x,0,z]:[-z,0,x]
  const w=createWorld({bodyContacts:true,boxes:[floor],
   elements:[{id:'door',center:[0,1.5,0],dimensions:axis==='x'?[40,3,.2]:[.2,3,40],
    opening:{width:.64,height:2.2,axis}}],
   player:{position:xyz(0,-6),health:1e6},
   actors:Array.from({length:6},(_,i)=>({position:xyz((i%2-.5)*.8,(near?.45:3)+Math.floor(i/2)*.94),
    ai:{cooperate:near,style:'pressure',spacing:1.6,memory:5}}))})
  const group=w.actors.slice(1)
  let assisted=false,passed=false
  for(let t=0;t<1080&&!passed;t++){
   w.advance(tick)
   for(const a of group){
    assisted||=a.input.state==='assist'
    assert.ok(!a.input.fire||a.input.visible)
   }
   passed=group.every(a=>(axis==='x'?a.center[2]:-a.center[0])<-.42)
  }
  assert.equal(assisted,near)
  assert.ok(passed,axis+' near='+near)
 }
})

test('an accepted map change invalidates last tick’s shared exit',async()=>{
 const {createWorld}=await import('../../engine/game/world.js')
 const w=createWorld({bodyContacts:true,boxes:[floor],elements:[
  {id:'door',center:[0,1.5,0],dimensions:[40,3,.2],opening:{width:.64,height:2.2,axis:'x'}}],
  player:{position:[0,0,-6]},actors:[.45,2.33].map(z=>({position:[.4,0,z],ai:{cooperate:true,style:'pressure'}}))})
 w.advance(tick)
 assert.ok(w.actors[2].input.passage)
 assert.equal(w.actors[1].input.state,'idle')
 w.editElements([{id:'door',set:{opening:{offset:-5}}}],0)
 w.advance(tick)
 assert.equal(w.actors[1].input.state,'idle')
 assert.equal(w.actors[2].passage,null)
})

const precise={...instant,turnRate:100,aimParts:true}
const volume=(x,y=.9,z=-10,radius=.15)=>({center:[x,y,z],radius})

test('part aim hits a moving compound ring, default aim passes through its empty centre',async()=>{
 const {createWorld}=await import('../../engine/game/world.js')
 function simulate(aimParts){
  const anchors=Array.from({length:8},(_,i)=>({anchor:[Math.cos(i*Math.PI/4)*75,Math.sin(i*Math.PI/4)*75,0],radius:11}))
  const w=createWorld({boxes:[floor],music:{timing:{hits:{kick:[tick]}}},
   player:{position:[0,0,-10],scale:.01,motion:[{name:'rim',firstPart:7}],
    parts:[{id:7,spheres:anchors}],poses:[{signal:'kick',pose:{rim:{rotate:[0,0,45]}}}]},
   actors:[{position:[0,0,0],motor:{maxSpeed:0},ai:{...precise,aimParts,reaction:.05},weapon:{interval:.03}}]})
  let hits=0,shots=0
  for(let i=0;i<32;i++){
   w.advance(tick)
   const result=w.actors[1].input
   for(const event of w.events){
    if(event.type==='fire')shots++
    if(event.type==='hit'){
     hits++
     assert.equal(event.part,7)
     assert.equal(event.part,result.aimPart)
     assert.equal(event.sphere,result.aimSphere)
    }
   }
  }
  assert.ok(shots>=4)
  return [shots,hits]
 }
 const [shots,hits]=simulate(true)
 assert.equal(hits,shots)
 assert.equal(simulate(false)[1],0)
 assert.deepEqual(simulate(false),simulate(undefined))
})

test('part centres must pass sight and FOV gates, even when their parent is visible',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 const a=createBrain({...precise,sight:13,fov:Math.PI*.6})
 foe.parts=[{id:9,...volume(0,.9,-10,5),spheres:[
  volume(-2),volume(2),volume(0,.9,1),volume(0,.9,-20)]},
  {id:1,...volume(0),health:0}]
 const left={min:[-2,0,-6],max:[-.6,3,-4]},right={min:[.6,0,-6],max:[2,3,-4]}
 assert.equal(a.step(tick,me,foe,[left,right]).state,'idle')
 const out=a.step(tick,me,foe,[left])
 assert.equal(out.aimPart,9)
 assert.equal(out.aimSphere,1)
 assert.equal(out.fire,true)
 assert.equal(a.step(tick,me,foe).aimSphere,1)
 assert.equal(a.step(tick,me,foe,[right]).aimSphere,0)
 foe.parts[0].health=0
 const lost=a.step(tick,me,foe)
 assert.equal(lost.state,'search')
 assert.equal(lost.aimPart,undefined)
 assert.equal(lost.fire,false)
})

test('navigation follows an exposed actor, never a hidden centre or hidden velocity',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 const aim=createBrain(precise),regular=createBrain(instant)
 const world=o=>[o.x*Math.cos(o.yaw)+o.z*Math.sin(o.yaw),o.x*Math.sin(o.yaw)-o.z*Math.cos(o.yaw)]
 foe.parts=[{id:0,...volume(3)}]
 const q=aim.step(tick,me,foe),v=regular.step(tick,me,foe)
 assert.ok(q.yaw>.2)
 assert.equal(q.aimPart,0)
 assert.equal(q.aimSphere,undefined)
 assert.ok(world(q).every((x,k)=>Math.abs(x-world(v)[k])<1e-10))
 const a=createBrain({...precise,projectileSpeed:25}),b=createBrain({...precise,projectileSpeed:25})
 for(let i=0;i<50;i++){
  const output=a.step(tick,me,foe,[wall])
  assert.equal(output.visible,true)
  const copy=structuredClone(foe)
  copy.center[0]=Math.sin(i)
  copy.velocity[0]=Math.cos(i)*8
  copy.parts[0].previousCenter=[-i,12,30]
  assert.deepEqual(output,b.step(tick,me,copy,[wall]))
 }
})

test('moving aim starts from observed samples, drops lead on a break or interruption',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 foe.parts=[{id:1,...volume(-.04)},{id:2,...volume(1,.9,-10,.1)}]
 const ai=createBrain({...precise,projectileSpeed:24})
 ai.step(tick,me,foe)
 foe.parts[0].center[0]=0
 const lead=ai.step(tick,me,foe)
 assert.ok(Math.abs(Math.sin(lead.yaw)-.2)<1e-9)
 foe.parts[0].health=0
 const switched=ai.step(tick,me,foe)
 assert.equal(switched.aimPart,2)
 assert.ok(Math.abs(switched.yaw-Math.atan(.1))<1e-9)
 assert.equal(ai.step(tick,me,foe,[wall]).fire,false)
 foe.parts[1].center[0]=-1
 assert.ok(Math.abs(ai.step(tick,me,foe).yaw+Math.atan(.1))<1e-9)
})

test('aim respects sphere size, reach and stable part IDs',()=>{
 const me=actor(1),foe=actor(2,0,-10)
 foe.radius=5
 foe.parts=[{id:8,...volume(1)},{id:2,...volume(-1)},{id:1,...volume(0,.9,-12,2)}]
 for(const parts of [foe.parts,foe.parts.slice().reverse()]){
  const a=createBrain({...precise,range:11,turnRate:1})
  const result=a.step(tick,me,{...foe,parts})
  assert.equal(result.aimPart,2)
  assert.equal(result.fire,false)
 }
 const fallback=createBrain(precise).step(tick,me,{...foe,parts:[]})
 assert.deepEqual(fallback,createBrain({...precise,aimParts:false}).step(tick,me,foe))
 assert.throws(()=>createBrain({aimParts:'yes'}),/aimParts/)
})

test('compound sight tests the last cover slot first but rechecks reordered, removed and moving boxes',()=>{
 const me=actor(1),foe=actor(2,0,-10),brain=createBrain(precise)
 foe.parts=[{id:7,...volume(0),spheres:Array.from({length:32},(_,i)=>volume((i-16)*.02))}]
 let reads=0
 const far={get min(){reads++;return [30,0,-5]},max:[31,3,-4]}
 const block={min:[-2,0,-6],max:[2,3,-4]},boxes=[far,block]
 const see=()=>brain.step(tick,me,foe,boxes).visible
 assert.equal(see(),false)
 assert.equal(reads,1)
 reads=0
 assert.equal(see(),false)
 assert.equal(reads,0)
 boxes.reverse()
 assert.equal(see(),false)
 boxes.shift()
 assert.equal(see(),true)
 boxes.push(block)
 assert.equal(see(),false)
 block.min[0]=1
 assert.equal(see(),true)
})
