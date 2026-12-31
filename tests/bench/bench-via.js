// Memory only. Compare a fresh motor traversal with previews and guarded
// edits. --dense adds a corridor with 960 tiles and two long itineraries.
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'
import {loadProbe} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {createRequire} from 'node:module'
import {withHeavyJob} from '../../engine/heavy.js'

async function browserTest(scene){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const host=await serveGame('.',{...scene,elementPoints:96,timings:true},{live:true})
  const errors=[]
  const routes=Array.from({length:6},(_,i)=>({...scene.requiredRoutes[i%2],id:'r'+i}))
  const expected=createWorld(scene,{deferRigs:true}).checkRoutes(routes)
  let browser,page
  const state=()=>host.command({op:'state',timings:true})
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
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:640,height:360}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const first=await until(s=>s.gpu.completedVersion===0)
    const walk=()=>host.command({op:'walk',expectedVersion:0,routes})
    const warm=await walk()
    assert.deepEqual(warm.routes,expected)
    assert.equal(warm.tick,0)
    await page.mouse.click(320,180)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    await page.keyboard.down('w')
    const start=await until(s=>s.tick>=48)
    const samples=[]
    for(let i=0;i<5;i++){
      const t=performance.now()
      const result=await walk()
      samples.push({ms:+(performance.now()-t).toFixed(2),slices:result.walkSlices,pauses:result.walkPauses,
        frames:result.gpu.frames,tick:result.tick,z:result.position[2]})
      assert.deepEqual(result.routes,expected)
      assert.ok(result.walkPauses>0)
      assert.equal(result.gpu.modelBytes,first.gpu.modelBytes)
    }
    const guard={expectedVersion:0,changes:[{id:'divider',add:{center:[0,1,-89],dimensions:[2,2,.1]}}]}
    const begin=performance.now()
    const dry=await host.command({op:'preview',...guard})
    const previewMs=+(performance.now()-begin).toFixed(2)
    assert.ok(dry.before.every(r=>r.pass))
    assert.ok(dry.routes.every(r=>!r.pass&&r.elementId==='divider'))
    assert.ok(dry.walkPauses>0)
    await page.keyboard.up('w')
    const end=await state()
    assert.ok(end.tick>start.tick&&end.gpu.frames>start.gpu.frames)
    assert.ok(end.position[2]<start.position[2])
    await page.keyboard.press('Escape')
    const paused=await until(s=>!s.gpu.active)
    await assert.rejects(host.command({op:'edit',...guard}),/out.*blocked.*divider.*via\[14\].*via\[15\]/)
    const same=await state()
    assert.equal(same.version,0)
    assert.deepEqual(same.position,paused.position)
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({samples,simulatedPerRequest:expected.reduce((n,r)=>n+r.ticks,0),
      frames:end.gpu.frames-start.gpu.frames,advanced:end.tick-start.tick,intervalMs:end.gpu.timings.intervalMs,
      queueMs:end.gpu.timings.queueMs,skipped:end.gpu.skipped,dropped:end.dropped,
      modelBytes:end.gpu.modelBytes,markers:dry.routes.map(r=>[r.viaFrom,r.viaTo]),
      previewMs,previewSlices:dry.walkSlices,previewPauses:dry.walkPauses}))
  }finally{await browser?.close();await host.close()}
}

function memory(){
  // Give V8 a second collection to finish reclaiming the previous
  // motor windows before reading the backing-store counter.
  global.gc?.()
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}

// Evict both short and dense records with continuously varying geometry.
// Compare the memoized guard with a full motor traversal at regular intervals.
function churn(){
  const floor={id:'deck',center:[0,-.1,-3],dimensions:[14,.2,14]}
  const gates=['near','far'].map((id,i)=>({id,center:[0,1.5,-2-i*3],dimensions:[8,3,.2],
    opening:{width:1,height:2.2}}))
  const requiredRoutes=trips(gates.map(g=>({through:g.id})))
  const boxes=Array.from({length:192},(_,i)=>({min:[-.1,5+i,-4],max:[.1,5.1+i,-3]}))
  const w=createWorld({elements:[floor,...gates],requiredRoutes,boxes},{deferRigs:true})
  const samples=[],elapsed=[]
  let failures=0,comparisons=0
  for(let i=0;i<4100;i++){
    const narrow=i%5===0,offset=Math.sin(i*.128)
    if(i===100||i===2100)samples.push(memory())
    const edit=[{id:'far',set:{opening:{offset,width:narrow?.55:1}}}]
    const time=performance.now()
    const p=w.previewElements(edit)
    assert.equal(p.pass,!narrow)
    if(narrow){
      assert.throws(()=>w.editElements(edit),/far/)
      failures++
    }else w.editElements(edit)
    if(i>=100)elapsed.push(performance.now()-time)
    if(i%37===0){
      assert.deepEqual(w.checkRoutes(),narrow?p.before:p.routes)
      comparisons++
    }
  }
  samples.push(memory())
  assert.equal(w.map.version,4100-failures)
  assert.equal(w.clock.tick,0)
  if(global.gc){
    assert.ok(samples.at(-1).arrayBuffers-samples[0].arrayBuffers<1024*1024)
    assert.ok(samples.at(-1).heapUsed-samples[0].heapUsed<4*1024*1024)
  }
  console.log(JSON.stringify({version:w.map.version,failures,comparisons,previewAndEditMs:distribution(elapsed),
    forcedGC:!!global.gc,samples}))
}

function inspect(scene,edits,passes,n){
  const w=createWorld(scene,{deferRigs:true})
  const base=w.map
  const times=[],walk=[],apply=[]
  let before
  for(let i=0;i<n+20;i++){
    if(i===20)before=memory()
    const which=i%edits.length
    const t=performance.now()
    const next=w.previewElements(edits[which],0)
    const end=performance.now()
    if(i>=20)times.push(end-t)
    assert.equal(next.pass,passes[which])
    assert.ok(next.before.every(r=>r.pass))
    if(i<65){
      const start=performance.now()
      const direct=w.checkRoutes()
      const done=performance.now()
      assert.deepEqual(next.before,direct)
      if(i>=20)walk.push(done-start)
    }
    assert.equal(w.map,base)
  }
  for(let i=0;i<n;i++){
    const start=performance.now()
    w.editElements([{id:'detail',set:{size:i%2?1:2}}],i)
    apply.push(performance.now()-start)
  }
  const after=memory()
  if(global.gc){
    assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024)
    assert.ok(after.heapUsed-before.heapUsed<4*1024*1024)
  }
  assert.equal(w.map.version,n)
  assert.equal(w.clock.tick,0)
  console.log(JSON.stringify({boxes:w.map.boxes.length,previewMs:distribution(times),walkMs:distribution(walk),
    guardedEditMs:distribution(apply),ticks:w.checkRoutes().map(r=>r.ticks),forcedGC:!!global.gc,before,after}))
}

const {config}=await loadProbe()
const world=createWorld(config)
world.editElements({transform:{ids:['threshold'],translate:[0,0,-2.4],copy:{prefix:'far-',lamps:false}}})
const via=[{through:'threshold'},{through:'far-threshold'}]
const trips=via=>[{id:'out',via},{id:'back',via,reverse:true}]
const detail={id:'detail',solid:false,dimensions:[.1,.1,.1],center:[1.2,1,-1]}
const between={id:'between',add:{center:[0,1.1,-5.6],dimensions:[5,2.2,.1]}}
const geometry={...config,elements:[...world.map.elements,detail],requiredRoutes:trips(via)}
const width=d=>[{id:'far-threshold',set:{opening:{width:d}}}]
inspect(geometry,[[between],width(.5),width(1.1),[{id:'detail',set:{size:3}}]],[false,false,true,true],400)
if(process.argv.includes('--memory'))churn()

if(process.argv.includes('--dense')||process.argv.includes('--browser')){
  const tiles=Array.from({length:960},(_,i)=>({id:'s'+i,center:[0,-.1,-.1*i],dimensions:[4,.2,.1]}))
  const gates=Array.from({length:16},(_,i)=>({id:'g'+i,center:[0,1.5,-2-6*i],
    dimensions:[4,3,.2],opening:{width:1,height:2.2}}))
  const requiredRoutes=trips(gates.map(o=>({through:o.id})))
  const scene={elements:[...tiles,...gates,detail],requiredRoutes}
  const obstacle=x=>[{id:'wall',add:{center:[x,1,-89],dimensions:[.1,2,.1]}}]
  if(process.argv.includes('--dense'))inspect(scene,[obstacle(0),obstacle(8)],[false,true],40)
  if(process.argv.includes('--browser'))await withHeavyJob('game continuous walk',()=>browserTest(scene))
}
