// Memory only. Use the existing articulated probe in perspective and XY.
// --limit also exercises the maximum compound-sphere budget on CPU.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {distribution} from '../../engine/game/clock.js'
import {createWorld} from '../../engine/game/world.js'
import {METRIC_KEY} from '../../engine/game/map.js'
import {createDrawPlan} from '../../engine/game/draw.js'
import {createPickFrames} from '../../engine/game/pick.js'
import {probeConfig,loadProbe} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const xy=process.argv.includes('--xy'),extended=process.argv.includes('--memory')
const width=800,height=450
const points=Array.from({length:16},(_,i)=>[.5+((i%4)-1.5)*.016,.5+((i>>2)-1.5)*.028])
function memory(){
  global.gc?.()
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function dense(scatter){
  // Same cloud and number of groups. Interleaving the points across
  // parts makes their enclosing spheres overlap most of the view.
  const parts=Array.from({length:256},(_,id)=>({id,spheres:Array.from({length:64},(_,i)=>{
    const x=scatter?(id%16)+16*(i%8):(id%16)*8+i%8
    const y=scatter?(id>>4)+16*(i>>3):(id>>4)*8+(i>>3)
    return {anchor:[(x-63.5)*10,(y-63.5)*10,0],radius:7.5}
  })}))
  return {poseInterpolation:true,actors:[{key:'instrument',position:[0,0,-6],scale:.001,parts,
    motion:[{name:'root',firstPart:0,lastPart:255}],
    poses:[{driver:'cycle',period:1.75,pose:{root:{rotate:[7,15,32]}}}]}],
    elements:[{id:'floor',center:[0,-.1,-3],dimensions:[12,.2,12]}]}
}
function replay(config,n,layout){
  const w=createWorld(config,{deferRigs:true}),views=createPickFrames(w.actors)
  const plan=createDrawPlan(),registry=new Map([
    ['instrument',{id:1,count:16384,radius:960}],[METRIC_KEY,{id:2,count:1728,radius:780,pairs:true}]])
  const request={op:'pick',actors:true,expectedVersion:0,layers:8,points}
  const stamps=new Float64Array(n),times=new Float64Array(n),repeat=new Float64Array(n)
  const depths=new Float64Array(n*points.length)
  let before,hits=0
  for(let i=-48;i<n;i++){
    if(i===0)before=memory()
    const alpha=(i+48)%4*.25
    w.advance(1/120).frame(alpha)
    const {frame,items}=plan(registry,width,height,w.camera,w.instances)
    const t=performance.now()
    const view=views.begin(w.map,w.clock.tick,alpha,width,height)
    view.capture(frame,items)
    views.complete(view)
    const t1=performance.now()
    const r=views.read(w.map,request)
    const t2=performance.now()
    const next=views.read(w.map,request)
    const t3=performance.now()
    assert.equal(r.view.actors,1)
    if(i>=0){
      stamps[i]=t1-t;times[i]=t2-t1;repeat[i]=t3-t2
      for(let j=0;j<points.length;j++){
        const first=r.picks[j].hits[0]
        if(first?.type==='actor'){depths[i*points.length+j]=first.depth;hits++}
      }
    }
    if(i%20===0)assert.deepEqual(next,r)
  }
  const after=memory()
  assert.equal(views.read(w.map,request).view.tick,n+48)
  assert.ok(hits>0)
  if(global.gc){
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
  }
  const count=w.actors[1].parts.reduce((sum,p)=>sum+(p.spheres?.length??1),0)
  console.log(JSON.stringify({layout,spheres:count,points:points.length,hits,captureMs:distribution(stamps),
    firstMs:distribution(times),repeatMs:distribution(repeat),forcedGC:!!global.gc,before,after}))
  return depths
}

function scene(){
  const config=probeConfig()
  config.comfort={intensity:0}
  if(!xy){
    config.player.yaw=.096
    config.player.pitch=.0064
    return config
  }
  config.dimension=2
  config.actors[0].position=[3,0,0]
  config.elements=[{id:'floor',center:[0,-.1,0],dimensions:[12,.2,1],coverage:1.04}]
  config.camera={orthoHeight:6}
  delete config.player.recovery
  delete config.shadows
  delete config.contactShadows
  return config
}
async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const host=await serveGame('.',scene(),{live:true}),errors=[]
  let browser,page,v=0
  const send=(op,fields)=>host.command({op,expectedVersion:v,...fields})
  async function until(fn){
    const limit=Date.now()+12000
    let s
    while(Date.now()<limit){
      if(host.connected){
        s=await host.command({op:'state',hits:true})
        if(s.gpu.completedVersion===v&&fn(s))return s
      }
      await page.waitForTimeout(20)
    }
    throw Error('timeout '+JSON.stringify([v,errors,s?.lastHit,s?.tick,s?.actors,await page.locator('#status').textContent()]))
  }
  const target={actor:1,part:xy?4:1,sphere:xy?7:3}
  const locate=async()=> (await send('locate',{actors:true,targets:[target]})).locations[0]
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width,height}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const start=await until(()=>true),selected=await locate()
    assert.equal(selected.status,'clear')
    const uv=xy?selected.uv:[.5,.5]
    const pick=async actors=>(await send('pick',{actors,points:[uv],layers:8})).picks[0].hits
    assert.ok((await pick(false)).every(h=>h.type!=='actor'))
    const hits=await pick(true)
    assert.equal(hits[0].part,target.part)
    assert.equal(hits[0].actor,1)
    const cover={center:xy?[2.25,1.5,.5]:[.4,1.58,-4],dimensions:[.9,1,.1],solid:!xy,coverage:1.12}
    const changes=[{id:'screen',add:cover}]
    await send('preview',{changes})
    assert.deepEqual(await locate(),selected)
    await send('edit',{changes});v++
    await until(()=>true)
    const covered=await locate()
    assert.equal(covered.status,'covered')
    assert.equal(covered.front.elementId,'screen')
    const layers=await pick(true)
    assert.equal(layers[0].elementId,'screen')
    assert.equal(layers[1].part,target.part)
    await send('undo');v++
    await until(()=>true)
    assert.deepEqual(await pick(true),hits)
    if(!xy){
      await page.mouse.click(width/2,height/2)
      await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
      await until(s=>s.tick>=6)
      await page.mouse.down()
      await page.mouse.up()
    }else await page.mouse.click(uv[0]*width,uv[1]*height)
    const hit=await until(s=>s.actors[0].health===75&&s.gpu.partImpacts===1)
    assert.equal(hit.lastHit.part,target.part)
    const times=[],roundTrip=[]
    let last=0
    for(let i=0;i<60;i++){
      const t=performance.now()
      const r=await send('pick',{actors:true,points:[uv,...points.slice(1)],layers:8})
      roundTrip.push(performance.now()-t)
      times.push(r.queryMs)
      assert.equal(r.view.frame,r.gpu.frames)
      assert.ok(r.view.tick>=last)
      if(r.view.tick>=hit.tick)assert.ok(r.picks.every(p=>p.hits.every(h=>h.part!==target.part)))
      last=r.view.tick
      await page.waitForTimeout(14)
    }
    assert.equal((await locate()).status,'inactive')
    const end=await host.command({op:'state',timings:true})
    assert.equal(end.gpu.modelBytes,start.gpu.modelBytes)
    assert.equal(end.gpu.droppedInstances,0)
    assert.equal(end.ammo,7)
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({dimension:xy?2:3,part:target.part,uv,screenSphere:hits[0].sphere,
      shotSphere:hit.lastHit.sphere,health:hit.actors[0].health,modelBytes:end.gpu.modelBytes,
      ticks:last,queryMs:distribution(times),roundTripMs:distribution(roundTrip),
      interval:end.gpu.timings.intervalMs,skipped:end.gpu.skipped,dropped:end.dropped}))
  }finally{await browser?.close();await host.close()}
}
replay((await loadProbe()).config,extended?2000:80,'probe')
if(process.argv.includes('--limit')){
  const n=extended?500:48
  const clustered=replay(dense(false),n,'clustered')
  assert.deepEqual(replay(dense(true),n,'interleaved'),clustered)
}
if(process.argv.includes('--browser'))await withHeavyJob('game articulated screen picking',browserTest)
