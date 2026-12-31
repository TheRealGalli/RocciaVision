// Fixed probe, no scene or browser artifacts written out. Compare the exact
// same ray batches with and without the world's published metric tree.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'
import {probeConfig} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

function dense(count){
  return Array.from({length:count},(_,i)=>({
    id:'wall'+i,center:[2*(i%32)-31,1.5+(i%7===1?4:0),25+2*Math.floor(i/32)],dimensions:[1,3,1]}))
}
const rays=Array.from({length:64},(_,i)=>({
  from:[i%3-1,1.5,i%2?7:-1],to:[i-32,i%7,[-9,70,50,100][i%4]],
  radius:i%3===0?.14:0,ignore:0,solidsOnly:i%5===0}))
function benchmark(){
  const elements=dense(1020)
  elements.push({id:'gate',center:[0,1.5,-4],dimensions:[40,3,.2],opening:{width:2,height:2}})
  const w=createWorld({elements,actors:[{position:[0,0,-8]}]},{deferRigs:true})
  const base=[],indexed=[]
  for(let i=0;i<320;i++){
    const t=performance.now()
    const direct=w.combat.trace(rays,w.actors,w.boxes)
    const middle=performance.now()
    const hit=w.trace(rays)
    const end=performance.now()
    if(i>=80){base.push(middle-t);indexed.push(end-middle)}
    assert.deepEqual(hit,direct)
    assert.ok(hit.some(h=>h.type==='solid')&&hit.some(h=>h.type==='clear'))
  }
  console.log(JSON.stringify({solids:w.boxes.length,rays:rays.length,batches:base.length,
    directMs:distribution(base),indexedMs:distribution(indexed)}))
}
function memory(){
  assert.ok(global.gc,'run node --expose-gc')
  const elements=dense(960)
  const gate={id:'gate',center:[0,1.5,-4],dimensions:[40,3,.2],opening:{width:2,height:2}}
  elements.push({id:'floor',center:[0,-.1,-4],dimensions:[40,.2,16]},gate)
  const w=createWorld({elements,actors:[{position:[0,0,-8],motor:{maxSpeed:0},ai:{reaction:1000}}]},
    {deferRigs:true})
  const batch=[{from:[0,.9,0],to:[0,.9,-8],solidsOnly:true}]
  const read=()=>{
    global.gc()
    const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
    return {heapUsed,rss,arrayBuffers}
  }
  const elapsed=[]
  function run(i){
    const open=!(i%2)
    const offset=open?0:3
    const t=performance.now()
    w.editElements([{id:'gate',set:{opening:{offset}}}],w.map.version)
    const result=w.trace(batch)[0]
    w.advance(1/120)
    if(i>=0)elapsed.push(performance.now()-t)
    assert.equal(result.type,open?'clear':'solid')
    assert.equal(w.actors[1].input.visible,open)
  }
  for(let i=-100;i<0;i++)run(i)
  const before=read()
  for(let i=0;i<1000;i++)run(i)
  const after=read()
  assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
  console.log(JSON.stringify({revisions:w.map.version,solids:w.boxes.length,before,after,editTraceTickMs:distribution(elapsed)}))
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const config=probeConfig()
  const actor=config.actors[0]
  actor.yaw=Math.PI
  actor.ai={reaction:.04,telegraph:.06,burst:5,turnRate:24}
  actor.motor.maxSpeed=0
  actor.shot={damage:2}
  config.player.health=1000
  const detailed=process.argv.includes('--aim')
  if(detailed){
    // Fit a second physical rig to the same native rows. The first-person
    // actor stays invisible to its own camera. Each joint has 64 centres.
    config.player={...actor,...config.player,position:[0,0,0],yaw:0,
      fitParts:actor.fitParts.map(p=>({id:p.id,sphereCount:64})),ai:undefined}
    actor.ai.aimParts=true
    actor.ai.sync={channel:'kick',window:.4}
    actor.poses=[...actor.poses,{driver:'shot',duration:.18,additive:true,pose:{hub:{shift:[0,0,-80]}}}]
    config.music={bpm:120,timing:{hits:{kick:Array.from({length:80},(_,i)=>(i+1)*.25)}}}
  }
  config.elements.push(...dense(800))
  const host=await serveGame('.',config,{live:true}),errors=[]
  const trace=async version=>(await host.command({op:'trace',expectedVersion:version,
    rays:[{from:[0,1,0],to:[0,1,-7],solidsOnly:true}]})).rays[0]
  let browser,page
  async function until(fn){
    const limit=Date.now()+10000
    let s
    while(Date.now()<limit){
      if(host.connected){
        s=await host.command({op:'state',perception:true,hits:detailed})
        if(fn(s))return s
      }
      await page.waitForTimeout(20)
    }
    throw Error('timeout '+JSON.stringify([s,errors,await page.locator('#status').textContent()]))
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:800,height:450}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const start=await until(s=>s.gpu.completedVersion===0)
    assert.equal(start.actors[0].perception,null)
    assert.equal((await trace(0)).type,'clear')
    await page.mouse.click(400,225)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    const fired=await until(s=>s.health<=994)
    assert.equal(fired.actors[0].perception.visible,true)
    const changes=[{id:'gate',add:{center:[0,1.75,-4.4],dimensions:[4.6,3.5,.28],coverage:1.04}}]
    await host.command({op:'preview',expectedVersion:0,changes})
    assert.equal((await trace(0)).type,'clear')
    await host.command({op:'edit',expectedVersion:0,changes})
    assert.equal((await trace(1)).elementId,'gate')
    const covered=await until(s=>s.gpu.completedVersion===1)
    const hold=await until(s=>s.tick>=covered.tick+90)
    assert.equal(hold.health,covered.health)
    assert.equal(hold.actors[0].perception.visible,false)
    assert.equal(hold.actors[0].perception.fire,false)
    await host.command({op:'undo',expectedVersion:1})
    assert.equal((await trace(2)).type,'clear')
    const resumed=await until(s=>s.gpu.completedVersion===2&&s.health<=hold.health-6)
    assert.equal(resumed.actors[0].perception.visible,true)
    const observed=[]
    if(detailed){
      assert.equal(resumed.actors[0].perception.aimPart,0)
      const attack=resumed.actors[0].perception.attackAt
      assert.ok(Number.isFinite(attack)&&Number.isInteger(attack*4))
      for(const [x,part] of [[1,4],[-1,1]]){
        const expectedVersion=2+observed.length
        const panel={center:[x,1.75,-4.4],dimensions:[2.8,3.5,.28],coverage:1.04}
        await host.command({op:'edit',expectedVersion,
          changes:[{id:'gate',[observed.length?'set':'add']:panel}]})
        assert.equal((await trace(expectedVersion+1)).elementId,'gate')
        const s=await until(s=>s.gpu.completedVersion===expectedVersion+1&&
          s.actors[0].perception?.aimPart===part&&s.lastHit?.target===0&&s.lastHit.part===part)
        const {aimPart,aimSphere}=s.actors[0].perception
        assert.ok(Number.isInteger(aimSphere))
        observed.push({aimPart,aimSphere,impact:s.lastHit.sphere,health:s.health})
      }
      await host.command({op:'edit',expectedVersion:4,changes:[{id:'gate',remove:true}]})
      await until(s=>s.gpu.completedVersion===5)
    }
    await page.mouse.down()
    await page.mouse.up()
    const hit=await until(s=>s.actors[0].health===75&&s.gpu.partImpacts===1)
    const end=await host.command({op:'state',timings:true,hits:true})
    for(const s of [fired,covered,hold,resumed,hit]){
      assert.equal(s.gpu.modelBytes,start.gpu.modelBytes)
      assert.ok(s.gpu.culled>=800)
      assert.equal(s.gpu.droppedInstances,0)
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({solids:end.boxes,culled:end.gpu.culled,modelBytes:end.gpu.modelBytes,
      health:[fired,covered,hold,resumed].map(s=>s.health),coveredTicks:hold.tick-covered.tick,
      damage:100-hit.actors[0].health,impacts:hit.gpu.partImpacts,observed,
      frameMs:end.gpu.timings.intervalMs,simMs:end.gpu.timings.simulationMs,
      dropped:end.dropped,skipped:end.gpu.skipped}))
  }finally{await browser?.close();await host.close()}
}
benchmark()
if(process.argv.includes('--memory'))memory()
if(process.argv.includes('--browser'))await withHeavyJob('game indexed perception',browserTest)
