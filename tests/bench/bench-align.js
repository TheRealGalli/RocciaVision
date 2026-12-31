// Memory only. The optional Chrome check reuses the native articulated
// instrument from the technical probe, with a temporary stair and landing.
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {withHeavyJob} from '../../engine/heavy.js'
import {createWorld} from '../../engine/game/world.js'
import {createMap} from '../../engine/game/map.js'
import {dispatch} from '../../engine/game/commands.js'
import {probeConfig} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {distribution} from '../../engine/game/clock.js'

const elements=[
  {id:'flight',center:[0,.9,-2],dimensions:[3,1.8,4],stairs:{axis:'z',count:9,reverse:true},
    coverage:1.16,tint:[.23,.54,.79]},
  {id:'base',center:[0,-.1,2.5],dimensions:[4,.2,5],coverage:1.1,tint:[.2,.23,.27],
    attach:{to:'flight',anchor:'stairsStart',from:'topMinZ'}},
  {id:'deck',center:[6,-.1,-3],dimensions:[7,.2,4],coverage:1.1,tint:[.57,.57,.45]},
  {id:'strip',center:[2.5,.04,-3],dimensions:[.08,.08,4],emission:1.2,solid:false,coverage:1.15,
    tint:[.22,.78,1],attach:{to:'deck',anchor:'topMinX',from:'bottom'},
    lamp:{offset:[1.5,2.5,0],color:[.27,.64,1],radius:7,intensity:2,shadow:1}}
]
const player={position:[0,0,1]}
const via=[[0,0,1],{stairs:'flight'},[0,1.8,-8]]
const routes=[{id:'climb',via},{id:'descend',via,reverse:true}]
const transform={ids:['deck'],quarterTurns:1,requireClear:true,
  align:{from:{id:'deck',anchor:'topMaxX'},to:{id:'flight',anchor:'stairsEnd'},bind:true}}
const inspect={op:'inspect',ids:['deck','flight'],anchors:true}
const resize=large=>[{id:'deck',set:{dimensions:large?[4.5,.4,8]:[4,.2,7]}}]
function memory(){
  global.gc?.()
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function repeated(count){
  const w=createWorld({elements,player},{deferRigs:true})
  const original=w.map
  const p=dispatch(w,{op:'preview',expectedVersion:0,transform,routes})
  assert.equal(p.pass,true)
  assert.ok(p.before.every(r=>!r.pass))
  assert.equal(w.map,original)
  const align=[],change=[],read=[]
  let before
  for(let i=0;i<count+60;i++){
    if(i===60)before=memory()
    const t=performance.now()
    const a=dispatch(w,{op:'edit',expectedVersion:w.map.version,transform,routes})
    const t1=performance.now()
    assert.deepEqual(a.group,p.group)
    const start=performance.now()
    const b=dispatch(w,{op:'edit',expectedVersion:w.map.version,changes:resize(true),routes})
    const mid=performance.now()
    const {group}=dispatch(w,{...inspect,expectedVersion:w.map.version})
    const end=performance.now()
    if(i>=60){align.push(t1-t);change.push(mid-start);read.push(end-mid)}
    assert.deepEqual(group.anchors[0].points.topMaxZ,group.anchors[1].points.stairsEnd)
    assert.equal(b.pass,true)
    assert.equal(w.map.lamps[0].position[2],-10.5)
    assert.equal(w.map.elements[0],original.elements[0])
    // Reconstruct the disconnected state without resetting the world clock.
    w.editElements([{id:'deck',set:{center:elements[2].center,dimensions:elements[2].dimensions,attach:null}},
      {id:'strip',set:{center:elements[3].center,dimensions:elements[3].dimensions,
        attach:elements[3].attach,lamp:elements[3].lamp}}])
  }
  assert.equal(w.clock.tick,0)
  const after=memory()
  if(global.gc){
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
  }
  console.log(JSON.stringify({version:w.map.version,alignMs:distribution(align),resizeMs:distribution(change),
    inspectMs:distribution(read),forcedGC:!!global.gc,before,after}))
}

function dense(){
  // Forward references and long chains stress attachment propagation.
  const list=Array.from({length:1023},(_,i)=>({id:'s'+i,center:[.125+.25*i,1,-1],
    dimensions:[.25,.25,.25],...(i?{attach:{to:'s'+(i-1),anchor:'topMaxX',from:'topMinX'}}:{})}))
  list.reverse()
  list.push({id:'detail',center:[0,2,2],dimensions:[.125,.125,.125]})
  const w=createMap(list,{deferRigs:true})
  for(const kind of ['unrelated','parent','shape']){
    const samples=[]
    for(let i=0;i<130;i++){
      const delta=i%2?0:.125
      const change=kind==='unrelated'?{id:'detail',set:{size:2+delta}}:
        kind==='parent'?{id:'s0',set:{center:[.125+delta,1,-1]}}:
        {id:'s0',set:{dimensions:[.25+delta*2,.25,.25]}}
      const start=performance.now()
      const m=w.edit([change])
      if(i>=30)samples.push(performance.now()-start)
      assert.equal(m.elements[0].center[0],list[0].center[0]+(kind==='unrelated'?0:delta))
      assert.equal(m.instances[0].position[0],m.elements[0].center[0])
      assert.equal(m.boxes[0].max[0],m.elements[0].center[0]+.125)
    }
    console.log(JSON.stringify({kind,count:w.current.elements.length,ms:distribution(samples)}))
  }
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const config=probeConfig()
  config.elements=elements
  config.actors[0].position=[0,1.8,-9]
  delete config.player.recovery
  config.player.position=player.position
  config.comfort.stepSmooth=.09
  const host=await serveGame('.',config,{live:true}),errors=[]
  const send=(op,expectedVersion,fields)=>host.command({op,expectedVersion,...fields})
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
  async function pixels(v){
    await ready(v)
    await page.waitForTimeout(60)
    return page.screenshot()
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:800,height:450}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const initial=await ready(0),start=await pixels(0)
    const before=await host.command({...inspect,expectedVersion:0})
    assert.deepEqual(before.group.anchors[0].points.topMaxX,[9.5,0,-3])
    const p=await send('preview',0,{transform,routes})
    assert.equal(p.pass,true)
    assert.ok(p.before.every(r=>!r.pass))
    assert.ok(p.routes.every(r=>r.pass))
    const result=await send('edit',0,{transform,routes})
    assert.deepEqual(result.group,p.group)
    assert.deepEqual(result.group.align.result,{id:'deck',anchor:'topMaxZ',point:[0,1.8,-4]})
    const placed=await pixels(1)
    assert.ok(!placed.equals(start))
    await assert.rejects(send('undo',1,{routes}),/failed/)
    await send('undo',1)
    assert.ok((await pixels(2)).equals(start))
    await send('redo',2,{routes})
    assert.ok((await pixels(3)).equals(placed))
    const changed=await send('edit',3,{changes:resize(true),routes})
    assert.equal(changed.lamps[0].position[2],-10.5)
    const final=await pixels(4)
    assert.ok(!final.equals(placed))
    await send('checkpoint',4)
    await page.reload()
    assert.ok((await pixels(4)).equals(final))
    const fitted=await host.command({...inspect,expectedVersion:4})
    assert.deepEqual(fitted.group.anchors[0].points.topMaxZ,fitted.group.anchors[1].points.stairsEnd)
    const second=await send('edit',4,{changes:resize(false),routes})
    assert.equal(second.pass,true)
    assert.ok((await pixels(5)).equals(placed))
    await page.mouse.click(400,225)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    await page.keyboard.down('w')
    const up=await until(s=>s.position[2]<-5.3)
    await page.keyboard.up('w')
    assert.ok(up.grounded&&!up.jammed&&Math.abs(up.position[1]-1.8)<1e-8)
    await until(s=>s.tick>=up.tick+40)
    await page.mouse.down()
    await page.mouse.up()
    const hit=await until(s=>s.actors[0].health===75&&s.gpu.partImpacts===1)
    assert.equal(hit.ammo,7)
    assert.equal(hit.gpu.modelBytes,initial.gpu.modelBytes)
    assert.equal(hit.gpu.lampMaps,1)
    assert.equal(hit.gpu.droppedInstances,0)
    const end=await host.command({op:'state',timings:true,hits:true})
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({translate:result.group.align.translate,walking:result.routes.map(r=>r.ticks),
      version:end.version,matched:4,position:up.position,damage:100-hit.actors[0].health,
      sphere:end.lastHit?.sphere,modelBytes:end.gpu.modelBytes,inline:end.gpu.inlineExtents,
      interval:end.gpu.timings.intervalMs,simulation:end.gpu.timings.simulationMs,
      dropped:end.dropped,skipped:end.gpu.skipped}))
  }finally{await browser?.close();await host.close()}
}
repeated(process.argv.includes('--memory')?4000:100)
if(process.argv.includes('--dense'))dense()
if(process.argv.includes('--browser'))await withHeavyJob('game metric anchors',browserTest)
