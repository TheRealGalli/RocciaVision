// Memory only. Normalized positions stay independent of CSS and device
// pixels. Only the optional browser test reads a paused screenshot.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createMap,METRIC_KEY} from '../../engine/game/map.js'
import {createPickFrames} from '../../engine/game/pick.js'
import {distribution} from '../../engine/game/clock.js'
import {serveGame} from '../../engine/game/host.js'
import {probeConfig} from '../../engine/game/probe.js'
import {withHeavyJob} from '../../engine/heavy.js'

const extended=process.argv.includes('--memory')
const xy=process.argv.includes('--xy')
const points=Array.from({length:16},(_,i)=>[.5+((i%4)-1.5)/8,.5+((i>>2)-1.5)/8])
function memory(){
  global.gc?.()
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function repeated(rounds){
  const count=1024
  const elements=Array.from({length:count},(_,i)=>({id:'s'+i,center:[i%8-3.5,((i>>3)%8)-3.5,-18+(i>>6)],
    dimensions:[.875,.875,.125],solid:i%3!==0}))
  const map=createMap(elements,{historyDepth:8,deferRigs:true})
  const assets=new Map([[METRIC_KEY,{id:1,count:384,radius:780,pairs:true}]])
  const plan=createDrawPlan(),camera={orthoHeight:8},views=createPickFrames()
  const timings=new Float64Array(rounds),captures=new Float64Array(rounds)
  const request={op:'pick',points,layers:8}
  let before
  for(let i=-40;i<rounds;i++){
    if(i===0)before=memory()
    const id='s'+((i+40)%64)
    const snapshot=map.edit([{id,set:{emission:(i+40)%4}}])
    const {frame,items}=plan(assets,640,640,camera,snapshot.instances)
    const t=performance.now()
    const view=views.begin(snapshot,i+40,0,640,640)
    view.capture(frame,items)
    views.complete(view)
    request.expectedVersion=snapshot.version
    const a=performance.now()
    const r=views.read(snapshot,request)
    const b=performance.now()
    if(i>=0){timings[i]=b-a;captures[i]=a-t}
    assert.equal(r.view.components,count)
    for(const result of r.picks){
      assert.equal(result.hits.length,8)
      for(let j=0;j<8;j++)assert.equal(result.hits[j].depth,3+j-.0625)
    }
  }
  const after=memory()
  assert.equal(views.read(map.current,request).view.components,count)
  if(global.gc){
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
  }
  console.log(JSON.stringify({components:count,points:points.length,layers:8,projectionCopyMs:distribution(captures),
    pickMs:distribution(timings),forcedGC:!!global.gc,before,after}))
}

function sideView(){
  return {dimension:2,historyDepth:4,timings:true,elementPoints:1728,elements:[
    {id:'floor',center:[4,-.125,0],dimensions:[20,.25,1],coverage:1.04},
    {id:'threshold',center:[3,1.5,0],dimensions:[.8,3,1],tint:[.35,.67,1],coverage:1.04},
    {id:'r-seal',center:[3,1.5,.55],dimensions:[.25,2,.04],attach:{to:'threshold'},
      solid:false,emission:.8,tint:[1,.32,.05],coverage:1.04}
  ]}
}
async function browserTest(){
  const require=createRequire(import.meta.url),{chromium}=require('playwright')
  const config=xy?sideView():probeConfig()
  const host=await serveGame('.',config,{live:true}),errors=[]
  let browser,page,v=0,width=800,height=450
  const send=(op,fields)=>host.command({op,expectedVersion:v,...fields})
  async function ready(){
    const limit=Date.now()+15000
    while(Date.now()<limit){
      if(host.connected){
        const s=await host.command({op:'state'})
        if(s.gpu.completedVersion===v&&s.gpu.width===width&&s.gpu.height===height)return s
      }
      await page.waitForTimeout(24)
    }
    throw Error('timeout '+JSON.stringify([v,errors,await page.locator('#status').textContent()]))
  }
  const uv=moved=>[.5+height/width*(xy?(moved?5:3)/12:
    (moved?1.46:2.56)/(2*4.18*Math.tan(config.camera.fov/2))),.5]
  async function examine(moved){
    const points=[uv(moved),[.5,.5],uv(!moved)]
    const {view,picks,gpu}=await send('pick',{points,layers:8})
    assert.equal(view.frame,gpu.frames)
    assert.equal(view.projection,xy?'orthographic':'perspective')
    assert.deepEqual([view.width,view.height],[gpu.width,gpu.height])
    assert.equal(view.tick,0)
    const [stripe,wall]=picks[0].hits
    assert.deepEqual([stripe.elementId,stripe.parent,stripe.solid],['r-seal','threshold',false])
    assert.equal(wall.elementId,stripe.parent)
    assert.equal(wall.solid,true)
    assert.ok(wall.depth>stripe.depth)
    assert.equal(picks[1].hits.length,0)
    assert.ok(!picks[2].hits.some(hit=>hit.elementId===stripe.elementId))
    const solid=await send('pick',{points,solidsOnly:true})
    assert.deepEqual(solid.picks[0].hits,[wall])
    const targets=[{id:stripe.elementId,face:'maxZ'},{id:stripe.elementId,face:'minZ'},
      xy?{id:wall.elementId}:{id:wall.elementId,component:2},{id:'missing'}]
    const {locations}=await send('locate',{targets})
    assert.deepEqual(locations.map(q=>q.status),['clear','covered','covered','missing'])
    assert.equal(locations[2].front.elementId,xy?'r-seal':'crown')
    const inverse=await send('pick',{points:locations.slice(0,3).map(q=>q.uv)})
    assert.deepEqual(inverse.picks.map(p=>p.hits[0]),locations.slice(0,3).map(q=>q.front))
    await assert.rejects(send('pick',{points,expectedFrame:view.frame+100000}),/stale frame/)
    return stripe
  }
  async function pixels(){
    await ready()
    await page.waitForTimeout(60)
    return page.screenshot()
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width,height}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const start=await ready(),original=await pixels()
    const marker=await examine(false)
    await assert.rejects(send('pick',{points:[[1,2]]}),/normalized/)
    await assert.rejects(send('pick',{points:[[0,0]],changes:[]}),/unexpected/)
    const changes=[{id:marker.parent,set:xy?{center:[5,1.5,0]}:{opening:{width:2.4}}}]
    await send('preview',{changes})
    assert.deepEqual(await examine(false),marker)
    await send('edit',{changes});v++
    await assert.rejects(send('pick',{points,expectedVersion:0}),/stale revision/)
    const moved=await pixels()
    assert.ok(!moved.equals(original))
    const shifted=await examine(true)
    assert.ok(Math.abs(shifted.point[0]-marker.point[0])>1)
    // The marker picked by ID should change the actual pixel at that UV.
    // PNG decoding is a test-only facility, never part of live picking.
    const {PNG}=require('pngjs')
    function pixel(image,moved){
      const p=PNG.sync.read(image)
      const off=4*(Math.floor(p.height*.5)*p.width+Math.floor(p.width*uv(moved)[0]))
      return [...p.data.subarray(off,off+3)]
    }
    const before=pixel(moved,true)
    await send('edit',{changes:[{id:shifted.elementId,set:{tint:[0,.12,1],emission:2}}]});v++
    const after=pixel(await pixels(),true)
    assert.ok(before[0]>before[2]&&after[0]<after[2],JSON.stringify({before,after}))
    await send('undo',{steps:2});v++
    assert.ok((await pixels()).equals(original))
    assert.deepEqual(await examine(false),marker)
    width=720;height=540
    await page.setViewportSize({width,height})
    await ready()
    const resized=await examine(false)
    assert.ok(Math.abs(resized.point[0]-marker.point[0])<1e-5)
    await page.mouse.click(width/2,height/2)
    if(!xy)await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    const key=xy?'d':'w',samples=[],query=[]
    await page.keyboard.down(key)
    let last=0
    for(let i=0;i<60;i++){
      const t=performance.now()
      const r=await send('pick',{points,layers:8})
      samples.push(performance.now()-t)
      query.push(r.queryMs)
      assert.equal(r.view.frame,r.gpu.frames)
      assert.ok(r.view.tick>=last)
      last=r.view.tick
      assert.equal(r.view.width,r.gpu.width)
      assert.equal(r.gpu.modelBytes,start.gpu.modelBytes)
      assert.equal(r.gpu.droppedInstances,0)
      await page.waitForTimeout(14)
    }
    await page.keyboard.up(key)
    assert.ok(last>0)
    const end=await host.command({op:'state',timings:true})
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({dimension:xy?2:3,before,after,oldX:marker.point[0],newX:shifted.point[0],
      resizedX:resized.point[0],ticks:last,position:end.position,modelBytes:end.gpu.modelBytes,
      queryMs:distribution(query),pickRoundTripMs:distribution(samples),interval:end.gpu.timings.intervalMs,
      peaks:end.gpu.timings.peaks,
      dropped:end.dropped,skipped:end.gpu.skipped}))
  }finally{await browser?.close();await host.close()}
}
repeated(extended?2000:100)
if(process.argv.includes('--browser'))await withHeavyJob('game metric screen picking',browserTest)
