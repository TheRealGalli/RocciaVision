// CPU default. --browser adds real paused frames with local Playwright and
// Chrome. --memory extends that phase to 400 turns. Nothing is written.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {createMap} from '../../engine/game/map.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {distribution} from '../../engine/game/clock.js'
import {loadProbe} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

function memory(){
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
async function repeated(){
  const {config}=await loadProbe(),w=createWorld(config)
  const initial=w.map,base=initial.elements.findIndex(o=>o.id==='floor')
  const transform={ids:['threshold'],quarterTurns:2,pivot:[0,0,-4.4]}
  const request={op:'edit',expectedVersion:0,transform}
  const run=()=>{
    request.expectedVersion=w.map.version
    const result=dispatch(w,request)
    assert.equal(result.changedCount,31)
    assert.equal(result.group.count,31)
    assert.equal(w.map.elements[base],initial.elements[base])
    assert.equal(w.map.instances.length,initial.instances.length)
    assert.equal(w.map.boxes.length,initial.boxes.length)
    assert.equal(w.lighting.points.length,2)
  }
  for(let i=0;i<100;i++)run()
  const times=[],before=memory()
  for(let i=0;i<4000;i++){
    const t=performance.now()
    run()
    times.push(performance.now()-t)
  }
  const after=memory()
  let maxDrift=0
  for(const [i,item] of w.map.elements.entries()){
    for(let k=0;k<3;k++)maxDrift=Math.max(maxDrift,Math.abs(item.center[k]-initial.elements[i].center[k]))
  }
  assert.ok(maxDrift<1e-8)
  for(const [i,b] of w.map.boxes.entries())assert.equal(b.id,initial.boxes[i].id)
  assert.equal(w.clock.tick,0)
  if(global.gc)assert.ok(after.heapUsed-before.heapUsed<4*1024*1024&&after.arrayBuffers-before.arrayBuffers<1024*1024)
  console.log(JSON.stringify({version:w.map.version,ms:distribution(times),maxDrift,forcedGC:!!global.gc,before,after}))
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const config={elementPoints:1728,lighting:{directional:{direction:[1,2,-1]}},shadows:{span:20},
    elements:[
      {id:'floor',center:[0,-.125,-4],dimensions:[14,.25,14],coverage:1.1,tint:[.16,.22,.33]},
      {id:'gate',center:[0,1.5,-4],dimensions:[6,3,.25],coverage:1.1,
        opening:{width:2,height:2.5,offset:.5}},
      {id:'strip',center:[1.625,1,-3.75],dimensions:[.1,2,.05],coverage:1.1,solid:false,emission:.8,
        lamp:{offset:[0,.25,.5],shadow:1,color:[.2,.7,1]},attach:{to:'gate',anchor:'openingMax'}},
      {id:'stop',center:[4,.5,-4],dimensions:[1,1,1],coverage:1.1}
    ]}
  const host=await serveGame('.',config,{live:true}),errors=[]
  const ids=['gate'],turn={ids,pivot:[0,0,-4],quarterTurns:1,requireClear:true}
  const routes=[{id:'doorway',through:'gate'},{id:'straight',points:[[0,0,0],[0,0,-6]]}]
  const move=(op,expectedVersion,transform)=>host.command({op,expectedVersion,transform,routes})
  const history=(op,expectedVersion)=>host.command({op,expectedVersion,routes})
  const survey=async(expectedVersion,query)=>(await host.command({op:'survey',expectedVersion,query})).survey
  let browser,page
  async function ready(version){
    const limit=Date.now()+10000
    while(Date.now()<limit){
      if(host.connected){
        const s=await host.command({op:'state'})
        if(s.gpu.completedVersion===version)return s
      }
      await page.waitForTimeout(20)
    }
    throw Error('GPU timeout '+await page.locator('#status').textContent()+' '+errors.join(' '))
  }
  async function capture(version){
    const state=await ready(version)
    assert.equal(state.tick,0)
    await page.waitForTimeout(50)
    return page.screenshot()
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:640,height:360}})
    page.on('pageerror',e=>errors.push(e.message))
    await page.goto(host.url)
    const start=await ready(0),image=await capture(0)
    const bounds={min:[0,.1,-4.05],max:[1,2,-3.95]}
    const opening=await survey(0,{kind:'opening',bounds})
    assert.deepEqual(opening.elements.map(o=>o.id),ids)
    assert.equal((await survey(0,{geometry:'solid',bounds})).total,0)
    const first=await survey(0,{limit:2})
    assert.equal(first.next,2)
    const second=await survey(0,{limit:2,offset:first.next})
    assert.equal(second.next,null)
    assert.deepEqual(first.elements.concat(second.elements).map(o=>o.id),config.elements.map(o=>o.id))
    const group=(await host.command({op:'inspect',ids,expectedVersion:0})).group
    assert.deepEqual(group.ids,['gate','strip'])
    assert.equal(group.clear,true)
    const intoBlock={ids,translate:[1,0,0],requireClear:true}
    const conflict=await move('preview',0,intoBlock)
    assert.equal(conflict.group.overlaps[0].otherElementId,'stop')
    assert.equal(conflict.pass,false)
    await assert.rejects(move('edit',0,intoBlock),/overlaps stop/)
    const obstruct={ids,translate:[.4,0,0],requireClear:true}
    const risk=await move('preview',0,obstruct)
    assert.equal(risk.group.clear,true)
    assert.equal(risk.pass,false)
    await assert.rejects(move('edit',0,obstruct),/straight.*blocked/)
    const transform={...turn,translate:[2,0,0]}
    const proposal=await move('preview',0,transform)
    assert.equal(proposal.pass,true)
    assert.equal(proposal.group.clear,true)
    assert.deepEqual(proposal.proposedLamps[0].position,[1.25,1.25,-2.375])
    assert.ok(image.equals(await capture(0)))
    const applied=await move('edit',0,transform)
    assert.deepEqual(applied.group,proposal.group)
    assert.deepEqual(applied.lamps,proposal.proposedLamps)
    await assert.rejects(move('edit',0,transform),/stale/)
    await assert.rejects(survey(0,{offset:first.next}),/stale/)
    assert.equal((await survey(1,{kind:'opening',bounds})).total,0)
    assert.equal((await survey(1,{kind:'lamp'})).elements[0].id,'strip')
    const next=await capture(1)
    assert.ok(!image.equals(next))
    const {rays}=await host.command({op:'trace',expectedVersion:1,rays:[-3.5,-5].map(z=>
      ({from:[0,1,z],to:[3,1,z],solidsOnly:true,radius:.32}))})
    assert.equal(rays[0].type,'clear')
    assert.equal(rays[1].elementId,'gate')
    await history('undo',1)
    assert.deepEqual(await survey(2,{kind:'opening',bounds}),opening)
    assert.ok(image.equals(await capture(2)))
    await history('redo',2)
    assert.ok(next.equals(await capture(3)))
    await history('undo',3)
    await ready(4)
    const long=process.argv.includes('--memory'),turns=long?400:4,samples=[]
    const session=long?await page.context().newCDPSession(page):null
    async function sample(){
      if(!session)return
      await session.send('HeapProfiler.collectGarbage')
      const {usedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
      samples.push({usedSize,backingStorageSize})
    }
    await sample()
    for(let i=0;i<turns;i++){
      await host.command({op:'edit',expectedVersion:4+i,transform:turn})
      if((i+1)%100===0){await ready(i+5);await sample()}
    }
    const last=await ready(4+turns)
    assert.equal(last.tick,0)
    assert.equal(last.gpu.modelBytes,start.gpu.modelBytes)
    assert.equal(last.gpu.lampBytes,start.gpu.lampBytes)
    assert.deepEqual(last.lamps,start.lamps)
    assert.ok(image.equals(await capture(last.version)))
    assert.deepEqual(errors,[])
    if(session){
      await session.detach()
      assert.ok(samples.at(-1).usedSize-samples[0].usedSize<4*1024*1024)
      assert.ok(samples.at(-1).backingStorageSize-samples[0].backingStorageSize<1024*1024)
    }
    console.log(JSON.stringify({turns,version:last.version,tick:last.tick,
      before:group.bounds,after:applied.group.bounds,light:applied.lamps[0].position,
      passage:rays[0].type,side:rays[1].elementId,equalFrames:true,
      modelBytes:last.gpu.modelBytes,lampBytes:last.gpu.lampBytes,samples}))
  }finally{await browser?.close();await host.close()}
}
// Worst-case comparison count is 512 x 512. The report retains eight
// examples, never a list of all overlapping pairs.
function dense(){
  for(const mode of ['grid','overlap','rows']){
    const elements=Array.from({length:1024},(_,i)=>({id:'m'+i,
      center:mode==='grid'?[i%32,1,i>>5]:mode==='rows'?[0,1,i]:[0,1,0],
      dimensions:[.9,2,.9]}))
    const map=createMap(elements),ids=elements.filter((_,i)=>i%2===0).map(e=>e.id)
    const ms=[]
    let result
    for(let i=0;i<32;i++){
      const start=performance.now()
      result=map.inspect(ids)
      if(i>=8)ms.push(performance.now()-start)
    }
    assert.equal(result.overlapCount,mode==='overlap'?512*512:0)
    assert.equal(result.overlaps.length,mode==='overlap'?8:0)
    assert.equal(map.current.version,0)
    console.log(JSON.stringify({mode,count:result.overlapCount,ms:distribution(ms)}))
  }
}

await repeated()
if(process.argv.includes('--dense'))dense()
if(process.argv.includes('--browser')||process.argv.includes('--memory'))
  await withHeavyJob('game group transforms',browserTest)
