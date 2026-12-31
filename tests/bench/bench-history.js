// Memory only. Keep the engine's working set separate from the timing
// arrays. Browser checks run serially against the unmodified room fixture.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {distribution} from '../../engine/game/clock.js'
import {createMap} from '../../engine/game/map.js'
import {probeConfig} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const extended=process.argv.includes('--memory')
function memory(){
  global.gc?.()
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function repeat(count,all,rounds){
  const n=all?count:1
  const elements=Array.from({length:count},(_,i)=>({
    id:'s'+i,center:[i%32,1,-1-(i>>5)],dimensions:[.75,2,.75]}))
  const m=createMap(elements,{historyDepth:16,deferRigs:true})
  const changes=elements.slice(0,n).map(({id})=>({id,set:{dimensions:[.75,2,.75]}}))
  const edits=new Float64Array(rounds*8),jumps=new Float64Array(rounds*2)
  const initial=memory()
  let before
  for(let i=-6;i<rounds;i++){
    if(i===0)before=memory()
    for(let k=0;k<8;k++){
      const d=.5+(8*(i+6)+k)%129/512
      for(const row of changes)row.set.dimensions[0]=d
      const t=performance.now()
      const current=m.edit(changes)
      if(i>=0)edits[8*i+k]=performance.now()-t
      assert.equal(current.instances[n-1].dimensions[0],d)
      assert.equal(current.boxes[0].max[0],d/2)
    }
    if(i===-6)continue
    const version=m.current.version,latest=m.current.elements[n-1]
    const start=performance.now()
    const prior=m.restore('undo',version,undefined,16)
    const middle=performance.now()
    const back=m.restore('redo',version+1,undefined,16)
    const end=performance.now()
    if(i>=0){jumps[2*i]=middle-start;jumps[2*i+1]=end-middle}
    assert.deepEqual(m.historyCounts,{undo:16,redo:0})
    assert.notEqual(prior.elements[n-1],latest)
    assert.equal(back.elements[n-1],latest)
    assert.equal(back.boxes[0].max[0],latest.dimensions[0]/2)
    if(!all)assert.equal(back.instances.at(-1),prior.instances.at(-1))
  }
  const after=memory()
  // Keep the entire revision chain reachable across the last collection.
  assert.equal(m.restore('undo',m.current.version,undefined,16).instances.length,count)
  if(global.gc){
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
  }
  console.log(JSON.stringify({count,changed:n,depth:16,editMs:distribution(edits),jumpMs:distribution(jumps),
    forcedGC:!!global.gc,initial,before,after}))
}

// XY crosses under a lintel. Its clearance is a height, not a 3D opening.
const xy=process.argv.includes('--xy')
const routes=xy?[{id:'under',points:[[0,0,0],[6,0,0]]}]:[{id:'door',through:'threshold'}]
const clearance=value=>[{id:'threshold',set:xy?{center:[4.4,value+.5,0]}:{opening:{width:value}}}]
function sideView(){
  return {dimension:2,historyDepth:8,timings:true,elementPoints:1728,elements:[
    {id:'floor',center:[4,-.125,0],dimensions:[20,.25,1],coverage:1.04},
    {id:'threshold',center:[4.4,5.1,0],dimensions:[.4,1,1],tint:[.35,.67,1],coverage:1.04},
    {id:'edge',center:[4.4,4.6,.55],dimensions:[.4,.08,.04],attach:{to:'threshold',anchor:'bottom'},
      solid:false,emission:.8,tint:[1,.32,.05],coverage:1.04}
  ]}
}
async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const host=await serveGame('.',xy?sideView():probeConfig(),{live:true}),errors=[]
  let browser,page,v=0
  const send=(op,fields)=>host.command({op,expectedVersion:v,...fields})
  async function apply(op,fields){
    const reply=await send(op,fields)
    assert.equal(reply.version,++v)
    return reply
  }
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
    throw Error('timeout '+JSON.stringify([v,s?.version,s?.position,errors,await page.locator('#status').textContent()]))
  }
  const ready=()=>until(s=>s.version===v&&s.gpu.completedVersion===v)
  async function pixels(){
    await ready()
    await page.waitForTimeout(60)
    return page.screenshot()
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:800,height:450}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const first=await ready(),original=await pixels()
    assert.deepEqual(first.historyCounts,{undo:0,redo:0})
    const values=[4,3.8,3.2,2.4,.4,1.8,1.2,.5]
    let middle
    for(const value of values){
      await apply('edit',{changes:clearance(value)})
      if(v===4)middle=await pixels()
    }
    const closed=await pixels()
    assert.ok(!original.equals(closed)&&!middle.equals(original)&&!closed.equals(middle))
    const preview=await send('preview',{restore:'undo',steps:4,routes})
    assert.equal(preview.pass,true)
    assert.equal(preview.before[0].pass,false)
    assert.deepEqual(preview.historyCounts,{undo:8,redo:0})
    await assert.rejects(send('undo',{steps:3,routes}),/blocked/)
    await assert.rejects(send('undo',{steps:9}),/unavailable/)
    await assert.rejects(send('undo',{steps:1.5}),/steps/)
    await assert.rejects(send('edit',{restore:'undo',changes:clearance(1)}),/preview/)
    assert.ok(closed.equals(await pixels()))
    const back=await apply('undo',{steps:4,routes})
    assert.deepEqual(back.changed,preview.changed)
    assert.deepEqual(back.historyCounts,{undo:4,redo:4})
    assert.ok(middle.equals(await pixels()))
    await apply('undo',{steps:4,routes})
    assert.ok(original.equals(await pixels()))
    assert.equal((await send('preview',{restore:'redo',steps:8,routes})).pass,false)
    await apply('redo',{steps:8})
    assert.ok(closed.equals(await pixels()))
    if(extended){
      const session=await page.context().newCDPSession(page)
      const sample=async()=>{
        await session.send('HeapProfiler.collectGarbage')
        const {usedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
        return {usedSize,backingStorageSize}
      }
      const samples=[],elapsed=[]
      for(let i=0;i<110;i++){
        const start=performance.now()
        if(i%10<8)await apply('edit',{changes:clearance(values[i%10])})
        else await apply(i%10===8?'undo':'redo',{steps:8})
        const s=await ready()
        if(i>=10)elapsed.push(performance.now()-start)
        assert.equal(s.gpu.modelBytes,first.gpu.modelBytes)
        assert.equal(s.gpu.droppedInstances,0)
        assert.equal(s.tick,0)
        if(i===9||i===59||i===109)samples.push(await sample())
      }
      await session.detach()
      assert.ok(samples.at(-1).usedSize-samples[0].usedSize<4*1024*1024)
      assert.ok(samples.at(-1).backingStorageSize-samples[0].backingStorageSize<1024*1024)
      assert.ok(closed.equals(await pixels()))
      console.log(JSON.stringify({revisionAndGpuMs:distribution(elapsed),samples}))
    }
    await send('checkpoint')
    await page.reload()
    assert.deepEqual((await ready()).historyCounts,{undo:0,redo:0})
    assert.ok(closed.equals(await pixels()))
    await assert.rejects(send('undo'),/unavailable/)
    for(const value of [3.2,2,.4])await apply('edit',{changes:clearance(value)})
    await ready()
    await page.mouse.click(400,225)
    if(xy)await until(s=>s.gpu.active)
    else await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    const key=xy?'d':'w',distance=s=>xy?s.position[0]:-s.position[2]
    await page.keyboard.down(key)
    const stop=await until(s=>s.tick>=170)
    assert.ok(Math.abs(distance(stop)-3.88)<1e-8)
    assert.equal((await apply('undo',{steps:2,routes})).pass,true)
    const through=await until(s=>distance(s)>5.3&&s.gpu.completedVersion===v)
    await page.keyboard.up(key)
    const end=await host.command({op:'state',timings:true})
    assert.equal(end.gpu.modelBytes,first.gpu.modelBytes)
    assert.deepEqual(end.historyCounts,{undo:1,redo:2})
    assert.equal(end.gpu.droppedInstances,0)
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({dimension:xy?2:3,version:v,matched:5,modelBytes:end.gpu.modelBytes,
      stop:stop.position,through:through.position,interval:end.gpu.timings.intervalMs,
      simulation:end.gpu.timings.simulationMs,dropped:end.dropped,skipped:end.gpu.skipped}))
  }finally{await browser?.close();await host.close()}
}
repeat(128,false,extended?400:40)
if(process.argv.includes('--dense')){
  repeat(1024,false,extended?200:25)
  repeat(1024,true,extended?50:10)
}
if(process.argv.includes('--browser'))await withHeavyJob('game metric history',browserTest)
