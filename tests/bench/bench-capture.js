// Memory-only. No project, image, config or model is written.
// --browser runs a short local Chrome round trip under Vision's shared lock.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {capturePages} from '../../engine/game/capture.js'
import {restoreScene} from '../../engine/game/map-check.js'
import {distribution} from '../../engine/game/clock.js'
import {probeConfig} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const memory=()=>{
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
const bytes=p=>Buffer.byteLength(JSON.stringify(p))
async function repeated(count,samples){
  const scene={elements:Array.from({length:count},(_,i)=>({id:'s'+i,
    center:[i%32,1,-1-(i>>5)],dimensions:[.75,2,.75]}))}
  const w=createWorld(scene),initial=w.map
  const send=async req=>JSON.parse(JSON.stringify(dispatch(w,req)))
  const read=[],restore=[]
  let before,total,max
  for(let i=0;i<samples+24;i++){
    const version=w.map.version+1
    w.editElements([{id:'s0',set:{size:2+(i%3)}}])
    if(i===24)before=memory()
    const t=performance.now()
    const pages=await capturePages(send,version)
    const mid=performance.now()
    const boot=restoreScene(scene,pages,version)
    const end=performance.now()
    if(i>=24){read.push(mid-t);restore.push(end-mid)}
    assert.equal(boot.scene.elements[0].size,2+(i%3))
    assert.equal(boot.scene.elements.length,count)
    assert.equal(w.map.version,version)
    assert.equal(w.clock.tick,0)
    if(i===0){
      total=bytes(pages)
      max=Math.max(...pages.map(bytes))
      assert.ok(max<128*1024)
    }
  }
  assert.equal(w.map.elements[1],initial.elements[1])
  const after=memory()
  if(global.gc){
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
  }
  console.log(JSON.stringify({count,total,max,readMs:distribution(read),restoreMs:distribution(restore),
    forcedGC:!!global.gc,before,after}))
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const config=probeConfig(),host=await serveGame('.',config,{live:true}),errors=[]
  const state=()=>host.command({op:'state'})
  const edit=(expectedVersion,changes)=>host.command({op:'edit',expectedVersion,changes})
  const width=(v,d)=>edit(v,[{id:'threshold',set:{opening:{width:d}}}])
  const turn=(expectedVersion,quarterTurns)=>host.command({op:'edit',expectedVersion,
    transform:{ids:['floor'],quarterTurns,pivot:[0,0,-5]}})
  const retain=expectedVersion=>host.command({op:'checkpoint',expectedVersion})
  const access=expectedVersion=>host.command({op:'walk',expectedVersion,routes:[{id:'way',through:'threshold'}]})
  let browser,page
  async function until(fn){
    const limit=Date.now()+10000
    let s
    while(Date.now()<limit){
      if(host.connected){
        s=await state()
        if(fn(s))return s
      }
      await page.waitForTimeout(20)
    }
    throw Error('timeout '+JSON.stringify([s,errors,await page.locator('#status').textContent()]))
  }
  const ready=v=>until(s=>s.version===v&&s.gpu.completedVersion===v)
  async function pixels(){
    await page.waitForTimeout(65)
    return page.screenshot()
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:800,height:450}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const original=await ready(0)
    await width(0,.5)
    assert.equal((await access(1)).pass,false)
    await turn(1,1)
    await width(2,2.4)
    const before=await ready(3),image=await pixels()
    assert.equal((await access(3)).pass,true)
    const pages=await host.capture(3)
    assert.ok(pages.length>1)
    const restored=restoreScene(config,pages,3)
    assert.deepEqual(restored.scene.player.recovery.points[0].offset,[-5,0])
    assert.equal(restored.scene.models,config.models)
    assert.equal(restored.scene.actors,config.actors)
    assert.ok(restored.scene.actors[0].fitParts)
    assert.equal(restored.scene.actors[0].parts,undefined)
    assert.doesNotMatch(JSON.stringify(pages),/"(?:models|actors|player|gpu|path|file|music|timings|tick|parts|fitParts)":/)
    const time=performance.now()
    assert.deepEqual(await retain(3),{version:3,checkpoint:true,count:config.elements.length})
    const retainMs=performance.now()-time
    assert.equal((await state()).history,'undo')
    await assert.rejects(retain(2),/stale/)
    await page.mouse.click(400,225)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    await page.keyboard.down('w')
    const active=[]
    for(let i=0;i<24;i++){
      const start=performance.now()
      await retain(3)
      active.push(performance.now()-start)
    }
    const crossed=await until(s=>s.position[2]<-5.3)
    await page.keyboard.up('w')
    await until(s=>s.tick>=crossed.tick+35)
    await page.mouse.down()
    await page.mouse.up()
    const hit=await until(s=>s.actors[0].health<100&&s.gpu.partImpacts===1)
    assert.equal(hit.actors[0].health,75)
    assert.equal(hit.ammo,7)
    await retain(3)
    const running=await host.command({op:'state',timings:true})
    assert.equal(running.actors[0].health,75)
    assert.equal(running.ammo,7)
    assert.ok(running.tick>=hit.tick)
    console.log(JSON.stringify({retainedDuringWalk:distribution(active),impactSavedAt:hit.tick,
      intervals:running.gpu.timings.intervalMs,samples:running.gpu.timings.samples,
      simulation:running.gpu.timings.simulationMs,skipped:running.gpu.skipped,dropped:running.dropped}))
    await page.keyboard.press('Escape')
    await until(s=>!s.gpu.active)
    // This is clear at the player's current feet, but would obstruct a
    // fresh start. The earlier, validated boot must remain available.
    await edit(3,[{id:'block-start',add:{center:[0,1,0],dimensions:[1,2,1]}}])
    await assert.rejects(retain(4),/intersects actor/)
    assert.equal((await state()).version,4)
    await page.reload()
    const after=await ready(3)
    assert.equal(after.history,null)
    assert.equal(after.tick,0)
    assert.deepEqual(after.position,original.position)
    assert.deepEqual(after.actors,original.actors)
    assert.equal(after.ammo,8)
    assert.equal(after.gpu.partImpacts,0)
    assert.deepEqual(after.lamps,before.lamps)
    assert.equal(after.gpu.modelBytes,before.gpu.modelBytes)
    assert.equal(after.gpu.droppedInstances,0)
    assert.equal((await access(3)).pass,true)
    assert.ok(image.equals(await pixels()),'resumed frame is different')
    const next=await host.capture(3)
    assert.notEqual(pages[0].revision,next[0].revision)
    assert.deepEqual(restoreScene(config,next,3),restored)
    await turn(3,-1)
    await retain(4)
    await page.reload()
    const last=await ready(4)
    assert.deepEqual(restoreScene(config,await host.capture(4),4).scene.player,config.player)
    assert.equal(last.gpu.modelBytes,before.gpu.modelBytes)
    assert.equal(last.tick,0)
    if(long){
      const session=await page.context().newCDPSession(page)
      const sample=async()=>{
        await session.send('HeapProfiler.collectGarbage')
        const {usedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
        return {usedSize,backingStorageSize,node:memory()}
      }
      const elapsed=[],samples=[await sample()]
      for(let i=0;i<100;i++){
        await width(i+4,i%2?2.4:2.2)
        const t=performance.now()
        await retain(i+5)
        elapsed.push(performance.now()-t)
        if(i%25===24){
          const current=await ready(i+5)
          assert.equal(current.gpu.modelBytes,last.gpu.modelBytes)
          assert.equal(current.tick,0)
          samples.push(await sample())
        }
      }
      await session.detach()
      assert.ok(samples.at(-1).usedSize-samples[0].usedSize<4*1024*1024)
      assert.ok(samples.at(-1).backingStorageSize-samples[0].backingStorageSize<1024*1024)
      if(global.gc)assert.ok(samples.at(-1).node.heapUsed-samples[0].node.heapUsed<4*1024*1024)
      const finalFrame=await pixels()
      await page.reload()
      const end=await ready(104)
      assert.equal(end.tick,0)
      assert.equal(end.gpu.modelBytes,last.gpu.modelBytes)
      assert.ok(finalFrame.equals(await pixels()))
      console.log(JSON.stringify({retained:elapsed.length,retentionMs:distribution(elapsed),samples}))
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({pages:pages.length,bytes:bytes(pages),maxPage:Math.max(...pages.map(bytes)),
      retainMs,crossed:crossed.position,version:after.version,finalVersion:long?104:last.version,
      matchingFrame:true,modelBytes:last.gpu.modelBytes,lamps:last.gpu.lampMaps}))
  }finally{await browser?.close();await host.close()}
}
const long=process.argv.includes('--memory')
await repeated(128,long?1000:64)
await repeated(1024,long?200:24)
if(process.argv.includes('--browser'))await withHeavyJob('game capture and restart',browserTest)
