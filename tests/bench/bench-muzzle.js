// Fixed 120 Hz CPU replay, then optional headless WebGPU under the shared
// lock. Reuse the instrument and room from the technical probe in memory.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {distribution} from '../../engine/game/clock.js'
import {createWorld} from '../../engine/game/world.js'
import {probeConfig,loadProbe} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const dt=1/120
const native=process.argv.includes('--native')?(await loadProbe()).config.actors[0]:null
function scene(mounted){
  const player={position:[0,0,0],health:1e6}
  const actors=Array.from({length:32},(_,i)=>({
    position:[(i-15.5)*.81,0,-12],yaw:Math.PI,scale:.001,motor:{maxSpeed:0},
    ai:{reaction:0,telegraph:0,turnRate:24,burst:1000,spacing:22},
    parts:[{id:2,spheres:[{anchor:[100,0,-90],radius:48},{anchor:[100,0,-135],radius:42}]}],
    motion:[{name:'tip',firstPart:2}],poses:[
      {driver:'cycle',period:1.75,pose:{tip:{rotate:[10,0,18]}}},
      {driver:'shot',duration:.07,additive:true,pose:{tip:{shift:[0,0,55]}}}],
    weapon:{interval:.1},shot:{speed:30,damage:1,...(mounted?{muzzle:{part:2}}:{})}
  }))
  if(native)for(const [i,a] of actors.entries()){
    const x=(i-15.5)*2.8
    a.position=[x,0,-38]
    a.yaw=Math.atan2(-x,-38)
    a.motor={...native.motor,maxSpeed:0}
    a.ai.sight=a.ai.range=64
    a.parts=native.parts
    a.scale=native.scale
    a.motion=native.motion
    a.poses=[...native.poses,{driver:'shot',duration:.07,additive:true,pose:{rib2:{shift:[0,0,55]}}}]
  }
  const elements=Array.from({length:960},(_,i)=>({id:'s'+i,center:[55+i%32,1,-1-(i>>5)],dimensions:[.75,2,.75]}))
  elements.push({id:'floor',center:[0,-.1,-4],dimensions:[200,.2,200]})
  return createWorld({elements,actors,player,poseInterpolation:true},{deferRigs:true})
}
function replay(mounted,n){
  const w=scene(mounted),times=[],firing=[]
  let shots=0,hits=0
  for(let i=0;i<n+120;i++){
    const t=performance.now()
    w.advance(dt)
    const elapsed=performance.now()-t
    let emitted=0
    for(const e of w.events){
      if(e.type==='fire'){
        emitted++
        assert.equal(e.part,mounted?2:undefined)
        if(mounted)assert.ok(e.origin.every(Number.isFinite)&&Math.abs(Math.hypot(...e.direction)-1)<1e-10)
      }
      if(e.type==='hit'){hits++;assert.equal(e.target,0)}
    }
    if(i>=120){
      shots+=emitted
      times.push(elapsed)
      if(emitted)firing.push(elapsed)
    }
  }
  assert.equal(w.clock.dropped,0)
  assert.equal(shots,n/12*32)
  assert.equal(hits+w.combat.count,shots+320)
  const spheres=w.actors[1].parts.reduce((sum,p)=>sum+(p.spheres?.length??1),0)
  return {mounted,actors:32,spheres,solids:w.boxes.length,shots,allMs:distribution(times),fireMs:distribution(firing)}
}
function stress(){
  assert.ok(global.gc,'run with --expose-gc')
  const w=scene(true)
  function read(){
    global.gc()
    const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
    return {heapUsed,rss,arrayBuffers}
  }
  function sample(i){
    w.advance(dt)
    if(i%2===0)w.frame(.25).frame(.75)
    if(i%6===0){
      for(const a of w.actors.slice(1)){
        const m=a.muzzle.read(a)
        assert.ok(m.active&&m.last.status==='fired')
        assert.equal(m.part,2)
        assert.ok(m.origin.every(Number.isFinite))
      }
    }
  }
  for(let i=1;i<=360;i++)sample(i)
  const before=read()
  let emitted=0
  for(let i=1;i<=3600;i++){
    sample(i)
    for(const e of w.events)if(e.type==='fire')emitted++
  }
  const after=read()
  assert.equal(emitted,9600)
  assert.equal(w.clock.dropped,0)
  assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
  console.log(JSON.stringify({emitted,steps:3600,before,after}))
}
async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const config=probeConfig(),actor=config.actors[0]
  actor.yaw=Math.PI
  actor.motor={...actor.motor,maxSpeed:0,radius:.52}
  actor.ai={reaction:.04,telegraph:.06,burst:20,turnRate:24,sync:{channel:'kick',window:.4}}
  actor.shot={damage:2,muzzle:{part:1,anchor:[395,-20,18]}}
  actor.poses.push({driver:'shot',duration:.095,additive:true,pose:{rib1:{shift:[0,0,50]}}})
  config.music={bpm:120,timing:{hits:{kick:Array.from({length:80},(_,i)=>(i+1)*.25)}}}
  config.player.health=1000
  config.player.parts=[{id:0,anchor:[0,0,0],radius:230}]
  config.player.shot.muzzle={part:0,anchor:[220,105,-120],zero:9}
  const host=await serveGame('.',config,{live:true}),errors=[]
  let browser,page
  const read=()=>host.command({op:'state',muzzles:true,perception:true,hits:true,timings:true})
  async function until(fn){
    const limit=Date.now()+10000
    let s
    while(Date.now()<limit){
      if(host.connected){
        s=await read()
        if(fn(s))return s
      }
      await page.waitForTimeout(20)
    }
    throw Error('timeout '+JSON.stringify([s,errors,await page.locator('#status').textContent()]))
  }
  const state=s=>s.actors[0].muzzle?.last
  const check=async version=>{
    const {rays}=await host.command({op:'trace',expectedVersion:version,
      rays:[{from:[0,1.584,-9],to:[0,.9,0],solidsOnly:true}]})
    assert.equal(rays[0].type,'clear')
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:800,height:450}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const initial=await until(s=>s.gpu.completedVersion===0)
    assert.equal(initial.actors[0].muzzle.part,1)
    assert.equal(state(initial),null)
    await page.mouse.click(400,225)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    const fired=await until(s=>s.health<=994&&state(s)?.status==='fired')
    assert.ok(Math.abs(state(fired).origin[0])>.8)
    assert.ok(Number.isInteger(fired.actors[0].perception.attackAt*4))
    const strip={center:[-.69,1.58,-9],dimensions:[.12,1,.48],coverage:1.04}
    const changes=[{id:'shield',add:strip}]
    await host.command({op:'edit',expectedVersion:0,changes})
    await check(1)
    const link=await until(s=>s.gpu.completedVersion===1&&state(s)?.status==='covered')
    assert.equal(state(link).elementId,'shield')
    const after=await until(s=>s.tick>=link.tick+48)
    assert.equal(after.health,link.health)
    assert.ok(after.actors[0].perception.visible&&after.actors[0].perception.fire)
    await host.command({op:'edit',expectedVersion:1,changes:[
      {id:'shield',set:{center:[-.57,1.35,-6.5],dimensions:[.56,1,.3]}}]})
    await check(2)
    const wall=await until(s=>s.gpu.completedVersion===2&&state(s)?.status==='screened')
    assert.equal(state(wall).elementId,'shield')
    const hold=await until(s=>s.tick>=wall.tick+48)
    assert.equal(hold.health,link.health)
    await host.command({op:'undo',expectedVersion:2})
    await until(s=>s.gpu.completedVersion===3&&state(s)?.version===3&&state(s)?.status==='covered')
    await host.command({op:'edit',expectedVersion:3,changes:[{id:'shield',remove:true}]})
    const open=await until(s=>s.gpu.completedVersion===4&&s.health<=hold.health-4)
    assert.equal(state(open).status,'fired')
    await page.mouse.down()
    await page.mouse.up()
    const hit=await until(s=>s.actors[0].health===75&&s.gpu.partImpacts===1)
    assert.equal(hit.muzzle.last.status,'fired')
    assert.equal(hit.ammo,7)
    for(const s of [fired,after,wall,open,hit]){
      assert.equal(s.gpu.modelBytes,initial.gpu.modelBytes)
      assert.equal(s.gpu.droppedInstances,0)
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({version:hit.version,part:open.actors[0].muzzle.part,
      origin:state(open).origin,tip:open.actors[0].muzzle.origin,
      states:[fired,link,wall,open].map(s=>state(s).status),
      health:[fired,link,wall,open].map(s=>s.health),blockedTicks:hold.tick-link.tick,
      damage:100-hit.actors[0].health,modelBytes:hit.gpu.modelBytes,frames:hit.gpu.timings.intervalMs,
      simMs:hit.gpu.timings.simulationMs,dropped:hit.dropped,skipped:hit.gpu.skipped}))
  }finally{await browser?.close();await host.close()}
}
for(const mounted of [false,true])console.log(JSON.stringify(replay(mounted,360)))
if(process.argv.includes('--memory'))stress()
if(process.argv.includes('--browser'))await withHeavyJob('game muzzle projection',browserTest)
