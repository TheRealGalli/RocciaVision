// CPU navigation, then optional Chrome inspection of one live, articulated
// RVP actor. No project, image files, audio device or persistent browser.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'
import {probeConfig} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const dt=1/120
const ai={style:'pressure',spacing:.7,sight:180}
function config(length=3.84,count=12,rise=2.4){
  const elements=[
    {id:'flight',center:[length/2,rise/2,0],dimensions:[length,rise,3],stairs:{count},coverage:1.1,tint:[.35,.52,.7]},
    {id:'floor',center:[-3,-.1,0],dimensions:[6,.2,3],coverage:1.1},
    {id:'top',center:[length+3,rise-.1,0],dimensions:[6,.2,3],coverage:1.1}
  ]
  return {elements,player:{position:[length+1,rise,0],health:1e6},actors:[{position:[-1,0,0],ai}]}
}

function dense(length){
  const c=config(length,64,12.8)
  for(let i=0;i<900;i++)c.elements.push({id:'slab'+i,center:[length/2,18.8+i,0],dimensions:[length,.1,3]})
  const w=createWorld(c),first=[],parts=[],ticks=[]
  const a=w.actors[1]
  for(let i=0;i<25;i++){
    a.motor.reset([-1,0,0])
    a.center[0]=-1
    w.editElements([{id:'floor',set:{size:2+i}}],i)
    let n=0
    do{
      const before=w.navigation.slices
      const t=performance.now()
      w.advance(dt)
      const elapsed=performance.now()-t
      if(i>=5)(n?parts:first).push(elapsed)
      assert.equal(w.navigation.slices,before+1)
      assert.ok(++n<120)
    }while(w.navigation.pending)
    assert.equal(a.input.stairs,'flight')
    assert.equal(w.navigation.checks,i+1)
    ticks.push(n)
  }
  console.log(JSON.stringify({length,solids:w.boxes.length,firstMs:distribution(first),
    laterMs:distribution(parts),ticks:[Math.min(...ticks),Math.max(...ticks)]}))
}
function group(count){
  const c=config()
  // Overlap intentionally. Isolate shared planning and observation from the
  // cost of solving contacts. Identical motor profiles must share one result.
  c.actors=Array.from({length:count},()=>({position:[-1,0,0],motor:{maxSpeed:2},ai}))
  const w=createWorld(c),ms=[]
  for(let i=0;i<240;i++){
    const t=performance.now()
    w.advance(dt)
    if(i>=24)ms.push(performance.now()-t)
    assert.equal(w.navigation.following+w.navigation.pending,count)
  }
  assert.equal(w.navigation.checks,1)
  assert.ok(w.actors.every(a=>a.motor.grounded))
  console.log(JSON.stringify({count,tickMs:distribution(ms),navigation:w.navigation}))
}

function revisionStress(){
  assert.ok(global.gc,'use node --expose-gc for the memory run')
  const w=createWorld(config(32,64,12.8))
  function read(){
    global.gc()
    const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
    return {heapUsed,rss,arrayBuffers}
  }
  function cancel(){
    const version=w.map.version
    w.editElements([{id:'flight',set:{size:2+version%2}}],version)
    // Each new revision interrupts a still suspended motor audit.
    w.advance(dt)
    assert.equal(w.navigation.pending,1)
    assert.equal(w.navigation.checks,version+1)
    assert.equal(w.actors[1].center[0],-1)
  }
  for(let i=0;i<100;i++)cancel()
  const before=read(),times=[]
  for(let i=0;i<1000;i++){
    const t=performance.now()
    cancel()
    times.push(performance.now()-t)
  }
  const after=read()
  assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
  w.advance(6*dt)
  assert.equal(w.navigation.following,1)
  console.log(JSON.stringify({version:w.map.version,editAndStepMs:distribution(times),before,after}))
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const base=probeConfig(),c=config()
  const actor={...base.actors[0],scale:.0015,position:[-1.6,0,0],motor:{radius:.4,maxSpeed:4},
    ai:{...ai,spacing:.72,sync:{channel:'kick',window:.4},telegraph:.15}}
  actor.poses.push(
    {driver:'stride',length:2,additive:true,pose:{rib1:{rotate:[25,0,0]},rib4:{rotate:[-25,0,0]}}},
    {driver:'stride',length:2,phase:.5,additive:true,pose:{rib2:{rotate:[25,0,0]},rib5:{rotate:[-25,0,0]}}},
    {driver:'shot',duration:.15,additive:true,pose:{hub:{shift:[0,0,-80]}}})
  const gate={center:[3.24,2.5,0],dimensions:[.16,5,3],coverage:1.1}
  const host=await serveGame('.',{...c,timings:true,poseInterpolation:true,bodyContacts:true,
    lighting:base.lighting,sky:base.sky,shadows:{span:20},contactShadows:base.contactShadows,
    models:base.models,elementPoints:1728,actors:[actor],player:{...c.player,yaw:-Math.PI/2,pitch:-.5},
    music:{bpm:120,timing:{hits:{kick:[.5,1,1.5,2,2.5,3]}}}},{live:true})
  const errors=[]
  let page,browser
  const state=()=>host.command({op:'state',navigation:true,stride:true})
  async function until(fn){
    const limit=Date.now()+8000
    let s
    while(Date.now()<limit){
      if(host.connected){
        s=await state()
        if(fn(s))return s
      }
      await page.waitForTimeout(12)
    }
    throw Error('timeout '+JSON.stringify([s,errors]))
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:800,height:450}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const start=await until(s=>s.gpu.completedVersion===0)
    await page.mouse.click(400,225)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    const ascent=await until(s=>s.actors[0].stairs==='flight'&&s.actors[0].position[1]>.3)
    await host.command({op:'edit',expectedVersion:0,changes:[{id:'gate',add:gate}]})
    const pause=await until(s=>s.gpu.completedVersion===1&&s.navigation?.blocked===1&&s.tick>ascent.tick+30)
    assert.equal(pause.actors[0].stairs,null)
    const stop=await until(s=>s.tick>=pause.tick+32)
    assert.deepEqual(stop.actors[0].position,pause.actors[0].position)
    assert.deepEqual(stop.actors[0].stride,pause.actors[0].stride)
    assert.equal(stop.actors[0].stride.amount,0)
    assert.ok(ascent.actors[0].stride.amount>0)
    assert.equal(stop.health,pause.health)
    await host.command({op:'undo',expectedVersion:1})
    const resumed=await until(s=>s.actors[0].stairs==='flight'&&s.gpu.completedVersion===2)
    const end=await until(s=>s.actors[0].position[0]>3.85&&s.health<stop.health)
    assert.ok(Math.abs(end.actors[0].position[1]-2.4)<1e-8)
    assert.ok(end.actors[0].stride.distance>stop.actors[0].stride.distance)
    assert.ok(Math.abs(end.actors[0].stride.distance-(end.actors[0].position[0]+1.6))<1e-6)
    for(const s of [ascent,pause,resumed,end]){
      assert.equal(s.gpu.modelBytes,start.gpu.modelBytes)
      assert.equal(s.gpu.droppedInstances,0)
      assert.equal(s.gpu.contactCasters,1)
    }
    assert.equal(end.navigation.checks,3)
    assert.deepEqual(errors,[])
    const profile=(await host.command({op:'state',timings:true})).gpu.timings
    console.log(JSON.stringify({ticks:[ascent.tick,pause.tick,resumed.tick,end.tick],
      stride:[ascent,pause,resumed,end].map(s=>s.actors[0].stride),
      heights:[ascent,pause,resumed,end].map(s=>s.actors[0].position[1]),deltaHealth:end.health-stop.health,
      navigation:end.navigation,modelBytes:end.gpu.modelBytes,dropped:end.dropped,
      samples:profile.samples,frameMs:profile.intervalMs,simMs:profile.simulationMs}))
  }finally{await browser?.close();await host.close()}
}
for(const count of [1,8,32])group(count)
for(const length of [32,120])dense(length)
if(process.argv.includes('--memory'))revisionStress()
if(process.argv.includes('--browser'))await withHeavyJob('game navigation browser',browserTest)
