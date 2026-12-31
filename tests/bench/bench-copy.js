// Memory-only. --dense adds a full 1,024 component map. --browser checks
// native particles, memory checkpoints, collision and real keyboard input.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {distribution} from '../../engine/game/clock.js'
import {createDrawPlan,packDrawInstances} from '../../engine/game/draw.js'
import {METRIC_KEY} from '../../engine/game/map.js'
import {probeConfig,loadProbe} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const transform={ids:['threshold'],translate:[0,0,-2.4],copy:{prefix:'far-',lamps:false},requireClear:true}
const routes=['threshold','far-threshold'].map(through=>({id:through,through}))
function memory(){
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function repeated(scene,spec,count,samples){
  const w=createWorld(scene,{deferRigs:true}),base=w.map,copyMs=[],undoMs=[]
  const lookup=new Map(base.instances.map(o=>[o.elementId+':'+o.component,o]))
  let before,shared
  for(let i=0;i<samples+64;i++){
    if(i===64)before=memory()
    const t=performance.now()
    const copy=dispatch(w,{op:'edit',expectedVersion:2*i,transform:spec})
    const after=performance.now()
    assert.equal(copy.count,base.elements.length+count)
    if(i===0||i===samples+63){
      const twins=w.map.instances.slice(base.instances.length)
      shared=twins.length
      assert.ok(shared>=count)
      for(const o of twins){
        const source=lookup.get(o.elementId.slice(spec.copy.prefix.length)+':'+o.component)
        assert.ok(source)
        assert.equal(o.dimensions,source.dimensions)
        assert.notEqual(o.position,source.position)
      }
    }
    const start=performance.now()
    const undo=dispatch(w,{op:'undo',expectedVersion:2*i+1})
    const end=performance.now()
    if(i>=64){copyMs.push(after-t);undoMs.push(end-start)}
    assert.equal(undo.count,base.elements.length)
    assert.equal(w.map.elements[0],base.elements[0])
    assert.equal(w.clock.tick,0)
  }
  const after=memory()
  if(global.gc){
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
  }
  console.log(JSON.stringify({count,shared,copyMs:distribution(copyMs),undoMs:distribution(undoMs),
    forcedGC:!!global.gc,before,after}))
}

// Isolate the per-frame CPU packing cost from culling, drawing and the
// one-time allocation of joint rows in the reference implementation.
function upload(scene,spec){
  const w=createWorld(scene,{deferRigs:true})
  w.editElements({transform:spec})
  const registry=new Map([[METRIC_KEY,{id:1,count:512,radius:780,pairs:true}]])
  const items=w.map.instances,n=items.length
  const data=new Float32Array(32*n),bones=new Float32Array(16*n)
  const plans=[true,false].map(metricExtent=>{
    const plan=createDrawPlan()(registry,1280,720,{orthoHeight:36,position:[16,1,1]},items,{metricExtent})
    assert.equal(plan.items.length,n)
    return {...plan,metricExtent,times:[]}
  })
  for(let step=0;step<330;step++){
    for(let k=0;k<2;k++){
      const {items,stats,metricExtent,times}=plans[(step+k)%2]
      const start=performance.now()
      const used=packDrawInstances(items,data,bones,stats)
      const elapsed=performance.now()-start
      if(step>=30)times.push(elapsed)
      assert.equal(used,metricExtent?0:n)
      assert.equal(stats.inlineExtents,metricExtent?n:0)
    }
  }
  console.log(JSON.stringify({visible:n,packing:plans.map(({metricExtent,stats,times})=>({
    metricExtent,bytes:data.byteLength+stats.joints*64,ms:distribution(times)}))}))
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const host=await serveGame('.',probeConfig(),{live:true}),errors=[]
  const send=(op,expectedVersion,fields)=>host.command({op,expectedVersion,...fields})
  const width=(v,d,guard)=>send('edit',v,{changes:[{id:'far-threshold',set:{opening:{width:d}}}],
    routes:guard?routes:undefined})
  let browser,page
  async function until(fn){
    const limit=Date.now()+10000
    let s
    while(Date.now()<limit){
      if(host.connected){
        s=await host.command({op:'state'})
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
    const original=await ready(0),frame=await pixels()
    if(process.argv.includes('--memory')){
      // Await each GPU revision. Back-to-back host requests could skip
      // an intermediate frame and undercount allocations in the renderer.
      const session=await page.context().newCDPSession(page)
      const sample=async()=>{
        await session.send('HeapProfiler.collectGarbage')
        const {usedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
        return {usedSize,backingStorageSize,node:memory()}
      }
      const samples=[],elapsed=[]
      for(let i=0;i<110;i++){
        const start=performance.now()
        if(i%2)await send('undo',i)
        else await send('edit',i,{transform,routes})
        const current=await ready(i+1)
        if(i>=10)elapsed.push(performance.now()-start)
        assert.equal(current.gpu.modelBytes,original.gpu.modelBytes)
        assert.equal(current.gpu.joints,original.gpu.joints)
        assert.equal(current.count,original.count+(i%2?0:31))
        assert.equal(current.tick,0)
        if(i===9||i===59||i===109)samples.push(await sample())
      }
      await session.detach()
      assert.ok(samples.at(-1).usedSize-samples[0].usedSize<4*1024*1024)
      assert.ok(samples.at(-1).backingStorageSize-samples[0].backingStorageSize<1024*1024)
      assert.ok(frame.equals(await pixels()))
      console.log(JSON.stringify({revisionAndGpuMs:distribution(elapsed),samples}))
      await page.reload()
      await ready(0)
    }
    await assert.rejects(send('edit',0,{transform:{...transform,copy:{prefix:'far-'}}}),/too many lamps/)
    const preview=await send('preview',0,{transform,routes})
    assert.equal(preview.pass,true)
    assert.deepEqual(preview.before.map(r=>r.pass),[true,false])
    assert.equal(preview.group.copy.omittedLamps,2)
    assert.deepEqual(preview.group.previousBounds,(await send('inspect',0,{ids:transform.ids})).group.bounds)
    const copied=await send('edit',0,{transform,routes})
    assert.deepEqual(copied.group,preview.group)
    const second=await ready(1),pair=await pixels()
    assert.equal(second.count,original.count+31)
    assert.deepEqual(second.lamps,original.lamps)
    assert.equal(second.gpu.modelBytes,original.gpu.modelBytes)
    assert.ok(second.gpu.inlineExtents>original.gpu.inlineExtents)
    assert.equal(second.gpu.joints,original.gpu.joints)
    assert.ok(!pair.equals(frame))
    await send('undo',1)
    await ready(2)
    assert.ok(frame.equals(await pixels()))
    await send('redo',2)
    await ready(3)
    assert.ok(pair.equals(await pixels()))
    await assert.rejects(width(3,.5,true),/blocked/)
    await width(3,.5,false)
    const closed=await ready(4),narrow=await pixels()
    assert.ok(!pair.equals(narrow))
    assert.deepEqual((await send('walk',4,{routes})).routes.map(r=>r.pass),[true,false])
    await send('checkpoint',4)
    await page.reload()
    const restored=await ready(4)
    assert.equal(restored.count,closed.count)
    assert.equal(restored.history,null)
    assert.ok(narrow.equals(await pixels()))
    const published=await host.command({op:'state',ids:['threshold','far-threshold']})
    assert.deepEqual(published.elements.map(e=>e.opening.width),[4.6,.5])
    await page.mouse.click(400,225)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    await page.keyboard.down('w')
    const near=await until(s=>s.position[2]<-6.1)
    const stop=await until(s=>s.tick>=near.tick+48)
    assert.ok(stop.position[2]<-6.1&&stop.position[2]>-6.6)
    assert.equal((await width(4,1.1,true)).pass,true)
    const crossed=await until(s=>s.position[2]<-7.35&&s.gpu.completedVersion===5)
    await page.keyboard.up('w')
    const end=await host.command({op:'state',timings:true})
    assert.equal(end.gpu.modelBytes,original.gpu.modelBytes)
    assert.equal(end.gpu.droppedInstances,0)
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({count:end.count,modelBytes:end.gpu.modelBytes,lamps:end.lamps.length,
      inline:[original.gpu.inlineExtents,second.gpu.inlineExtents],joints:second.gpu.joints,
      framesMatched:3,stop:stop.position,crossed:crossed.position,intervals:end.gpu.timings.intervalMs,
      simulation:end.gpu.timings.simulationMs,skipped:end.gpu.skipped,dropped:end.dropped}))
  }finally{await browser?.close();await host.close()}
}
repeated((await loadProbe()).config,transform,31,2000)
if(process.argv.includes('--dense')){
  const elements=Array.from({length:512},(_,i)=>({id:'s'+i,center:[i%32,1,-1-(i>>5)],dimensions:[.75,2,.75]}))
  const spec={ids:elements.map(e=>e.id),translate:[0,0,-16],copy:{prefix:'far-'},requireClear:true}
  repeated({elements},spec,512,300)
  upload({elements},spec)
}
if(process.argv.includes('--browser'))await withHeavyJob('game metric group copy',browserTest)
