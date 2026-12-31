// Browser verification of a session that opens with no geometry. Only
// ephemeral commands, synthetic dimensions and the shared native RVP cube.
// No screenshots or project files. All edits happen while the clock is paused.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'
const {chromium}=createRequire(import.meta.url)('playwright')
const routes=[{id:'gate',through:'gate'},{id:'line',points:[[0,0,0],[0,0,-6]]}]
const changes=[
  {id:'floor',add:{center:[0,-.1,-3],dimensions:[5,.2,9],coverage:1}},
  {id:'gate',add:{center:[0,1.5,-4],dimensions:[5,3,.2],coverage:1,opening:{width:1,height:2}}},
  {id:'light',add:{center:[.5,1,-3.85],dimensions:[.05,2,.05],emission:1,solid:false,
    lamp:{offset:[0,.25,.3],shadow:1},attach:{to:'gate',anchor:'openingMax'}}}
]
const clear=changes.map(({id})=>({id,remove:true}))
const ray={from:[1,1,0],to:[1,1,-6],solidsOnly:true}
await withHeavyJob('game composition',async()=>{
  const host=await serveGame('.',{elements:[],elementPoints:6144,
    lighting:{directional:{direction:[1,2,-1]}},shadows:{span:16}},{live:true})
  const errors=[]
  let browser,page
  const settle=async(version)=>{
    const limit=Date.now()+10000
    while(Date.now()<limit){
      if(host.connected){
        const s=await host.command({op:'state'})
        if(s.gpu.completedVersion===version)return s
      }
      await page.waitForTimeout(20)
    }
    throw Error('GPU not ready: '+await page.locator('#status').textContent()+errors.join(','))
  }
  const check=async version=>(await host.command({op:'trace',rays:[ray],expectedVersion:version})).rays[0]
  const insert=(op,expectedVersion)=>host.command({op,expectedVersion,changes,routes})
  const remove=expectedVersion=>host.command({op:'edit',expectedVersion,changes:clear})
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:640,height:360}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const start=await settle(0)
    assert.equal(start.gpu.modelBytes,0)
    assert.equal(start.gpu.points,0)
    const planned=await insert('preview',0)
    assert.equal(planned.pass,true)
    assert.equal(planned.before[0].reason,'missing')
    assert.equal(planned.gpu.modelBytes,0)
    assert.equal(planned.gpu.lampBytes,0)
    assert.equal(planned.proposedLamps[0].elementId,'light')
    assert.deepEqual(planned.lamps,[])
    assert.equal((await check(0)).type,'clear')
    const result=await insert('edit',0)
    assert.deepEqual(result.routes,planned.routes)
    const added=await settle(1)
    assert.equal(added.gpu.modelBytes,6144*48)
    assert.ok(added.gpu.points>0)
    assert.equal(added.grounded,true)
    assert.equal(added.gpu.lampBytes,6*96*96*4)
    assert.equal(added.gpu.lampMaps,1)
    assert.deepEqual(added.lamps,planned.proposedLamps)
    await assert.rejects(host.command({op:'edit',expectedVersion:1,changes:[
      {id:'light',set:{lamp:{radius:-1}}}]}),/lamp.radius/)
    assert.deepEqual((await settle(1)).lamps,added.lamps)
    assert.equal((await check(1)).elementId,'gate')
    await assert.rejects(host.command({op:'edit',expectedVersion:1,routes,changes:[
      {id:'gate',set:{opening:{width:.5}}}]}),/gate.*blocked/)
    const cleared=await remove(1)
    assert.equal(cleared.removedCount,3)
    const empty=await settle(2)
    assert.equal(empty.gpu.points,0)
    assert.equal(empty.grounded,false)
    assert.equal(empty.gpu.lampMaps,0)
    assert.equal(empty.gpu.lampBytes,added.gpu.lampBytes)
    assert.equal((await check(2)).type,'clear')
    const n=process.argv.includes('--memory')?250:10
    let session
    const samples=[]
    if(n===250)session=await page.context().newCDPSession(page)
    async function sample(){
      if(!session)return
      await session.send('HeapProfiler.collectGarbage')
      const {usedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
      samples.push({usedSize,backingStorageSize})
    }
    await sample()
    for(let i=0;i<n;i++){
      await insert('edit',2+i*2)
      await remove(3+i*2)
      if((i+1)%50===0){await settle(4+i*2);await sample()}
    }
    await insert('edit',2+n*2)
    const last=await settle(3+n*2)
    assert.equal(last.tick,0)
    assert.equal(last.gpu.modelBytes,added.gpu.modelBytes)
    assert.equal(last.gpu.points,added.gpu.points)
    assert.equal(last.boxes,4)
    assert.equal(last.count,3)
    assert.equal(last.history,'undo')
    await assert.rejects(host.command({op:'undo',expectedVersion:last.version,routes}),/missing/)
    await host.command({op:'undo',expectedVersion:last.version})
    const undone=await settle(last.version+1)
    assert.equal(undone.gpu.points,0)
    assert.equal(undone.history,'redo')
    await host.command({op:'redo',expectedVersion:undone.version,routes})
    const restored=await settle(last.version+2)
    assert.equal(restored.gpu.points,added.gpu.points)
    assert.equal(restored.gpu.modelBytes,added.gpu.modelBytes)
    assert.equal(restored.tick,0)
    assert.equal(restored.grounded,true)
    assert.deepEqual(restored.lamps,added.lamps)
    assert.equal(restored.gpu.lampBytes,added.gpu.lampBytes)
    assert.equal(restored.gpu.lampMaps,1)
    assert.deepEqual(errors,[])
    if(session){
      await session.detach()
      assert.ok(samples.at(-1).usedSize-samples[0].usedSize<4*1024*1024)
      assert.ok(samples.at(-1).backingStorageSize-samples[0].backingStorageSize<1024*1024)
    }
    console.log(JSON.stringify({version:restored.version,tick:restored.tick,modelBytes:last.gpu.modelBytes,
      lampBytes:restored.gpu.lampBytes,points:[start,added,empty,last,undone,restored].map(s=>s.gpu.points),samples}))
  }finally{await browser?.close();await host.close()}
})
