// Fixed 120 Hz physics under different presentation rates. Optional browser
// test uses the local host, its real controls and a single native RVP cloud.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'

const elements=[
  {id:'flight',center:[1.92,1.2,0],dimensions:[3.84,2.4,3],stairs:{count:12},coverage:1.1,tint:[.35,.52,.7]},
  {id:'floor',center:[-3,-.1,0],dimensions:[6,.2,3],attach:{to:'flight',anchor:'stairsStart'},coverage:1.1},
  {id:'top',center:[6.84,2.3,0],dimensions:[6,.2,3],attach:{to:'flight',anchor:'stairsEnd'},coverage:1.1}
]
const requiredRoutes=[{id:'up',stairs:'flight'},{id:'down',stairs:'flight',reverse:true}]
const player={position:[-1,0,0]}
const comfort={intensity:0,stepSmooth:.09}
const config={elements,player,comfort,requiredRoutes}

function measure(hz,direction,stepSmooth){
  const position=direction>0?player.position:[4.84,2.4,0]
  const w=createWorld({elements,comfort:{...comfort,stepSmooth},player:{position}})
  const control=()=>({x:direction})
  const m=w.player.motor
  let last=w.frame().camera.position[1],peak=0,total=0
  for(let i=0;i<hz*2;i++){
    const run=direction>0?m.position[0]<4.64:m.position[0]>-.8
    w.advance(1/hz,run?control:undefined).frame()
    assert.ok(!w.clock.tick||m.grounded&&!m.stuck)
    const y=w.camera.position[1]
    peak=Math.max(peak,Math.abs(y-last))
    total+=Math.abs(y-last)
    last=y
  }
  assert.ok(Math.abs(total-2.4)<1e-6&&Math.abs(m.position[1]-(direction>0?2.4:0))<1e-8)
  assert.equal(w.clock.dropped,0)
  return +(100*peak).toFixed(3)
}

function memory(){
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
function repeat(){
  const w=createWorld(config),times=[]
  const update=i=>{
    const count=i%2?12:16
    const map=w.editElements([{id:'flight',set:{stairs:{count}}}])
    assert.equal(map.instances.length,count+2)
    assert.equal(map.boxes.length,count+2)
  }
  for(let i=0;i<100;i++)update(i)
  const before=memory()
  for(let i=0;i<2000;i++){
    const t=performance.now()
    update(i)
    times.push(performance.now()-t)
  }
  const after=memory()
  if(global.gc)assert.ok(after.heapUsed-before.heapUsed<4*1024*1024&&after.arrayBuffers-before.arrayBuffers<1024*1024)
  console.log(JSON.stringify({version:w.map.version,ms:distribution(times),forcedGC:!!global.gc,before,after}))
}

// Include two simulation ticks and pose interpolation. Compare identical
// solid coordinates with and without the immutable metric suffix. This
// isolates motion on a large map, with no brains, weapons or rendering.
function dense(){
  const elements=[{id:'floor',center:[0,-.1,0],dimensions:[100,.2,100]},
    ...Array.from({length:15},(_,i)=>({id:'s'+i,center:[0,6.4,6+2.5*i],
      dimensions:[32,12.8,2],stairs:{count:64}}))]
  for(const count of [1,16,32]){
    const actors=Array.from({length:count-1},(_,i)=>({position:[i-16,0,-1]}))
    const metric=createWorld({elements,actors}),legacy=createWorld({boxes:metric.boxes,actors})
    const control=()=>({x:-1})
    function measure(w){
      const samples=[]
      for(let i=0;i<80;i++){
        const start=performance.now()
        w.advance(1/60,control).frame()
        if(i>=20)samples.push(performance.now()-start)
      }
      return distribution(samples)
    }
    const metricMs=measure(metric),legacyMs=measure(legacy)
    for(const a of metric.actors){
      assert.ok(a.motor.grounded)
      assert.deepEqual(a.center,legacy.actors[a.id].center)
    }
    console.log(JSON.stringify({count,solids:metric.boxes.length,metricMs,legacyMs}))
  }
}

async function browserTest(){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const host=await serveGame('.',{...config,player:{...player,yaw:Math.PI/2},
    elementPoints:3456,lighting:{directional:{direction:[-1,2,-1]}},shadows:{span:20}},{live:true})
  const errors=[]
  let page,browser
  async function until(fn){
    const limit=Date.now()+8000
    while(Date.now()<limit){
      if(host.connected){
        const s=await host.command({op:'state'})
        if(fn(s))return s
      }
      await page.waitForTimeout(15)
    }
    throw Error('timeout '+await page.locator('#status').textContent()+' '+errors.join(' '))
  }
  const change=(op,count)=>host.command({op,expectedVersion:0,changes:[{id:'flight',set:{stairs:{count}}}]})
  async function capture(version){
    await until(s=>s.gpu.completedVersion===version)
    await page.waitForTimeout(50)
    return page.screenshot()
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:640,height:360}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    const original=await capture(0)
    const risk=await change('preview',6)
    assert.equal(risk.pass,false)
    await assert.rejects(change('edit',6),/up.*blocked/)
    assert.ok(original.equals(await capture(0)))
    const edit=await change('edit',16)
    assert.equal(edit.boxes,18)
    assert.ok(!original.equals(await capture(1)))
    await host.command({op:'undo',expectedVersion:1})
    assert.ok(original.equals(await capture(2)))
    const start=await until(s=>s.gpu.completedVersion===2)
    assert.equal(start.tick,0)
    await page.mouse.click(320,180)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    await page.keyboard.down('w')
    const up=await until(s=>s.position[0]>4.7)
    await page.keyboard.up('w')
    assert.ok(Math.abs(up.position[1]-2.4)<1e-7)
    await page.keyboard.down('s')
    const down=await until(s=>s.position[0]<-.8)
    await page.keyboard.up('s')
    assert.ok(Math.abs(down.position[1])<1e-7)
    for(const s of [up,down]){
      assert.ok(s.grounded&&!s.jammed&&s.gpu.active)
      assert.equal(s.gpu.modelBytes,start.gpu.modelBytes)
      assert.equal(s.gpu.droppedInstances,0)
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({up:up.position,down:down.position,modelBytes:start.gpu.modelBytes,
      revision:down.version,tick:down.tick,dropped:down.dropped,preview:risk.routes.map(r=>r.reason)}))
  }finally{await browser?.close();await host.close()}
}

for(const hz of [30,60,120,144]){
  for(const direction of [1,-1]){
    const raw=measure(hz,direction,0),smoothed=measure(hz,direction,comfort.stepSmooth)
    console.log(JSON.stringify({hz,direction,peakCm:{raw,smoothed}}))
    assert.ok(smoothed<raw)
  }
}
repeat()
if(process.argv.includes('--dense'))dense()
if(process.argv.includes('--browser'))await withHeavyJob('game stairs browser',browserTest)
