// CPU-side live edits. Include tied components, contacts, sun map and frame
// preparation, but no GPU, browser or network round trips. No asset I/O.
import assert from 'node:assert/strict'
import {loadProbe} from '../../engine/game/probe.js'
import {createWorld} from '../../engine/game/world.js'
import {createLampMaps,LAMP_FLOATS} from '../../engine/game/lamp.js'
import {createContactMap} from '../../engine/game/contact-map.js'
import {createSunMap} from '../../engine/game/sun.js'
import {distribution} from '../../engine/game/clock.js'

const {config}=await loadProbe(),world=createWorld(config)
const sun=createSunMap(config.shadows,config.lighting)
const memory=()=>{
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
const original=world.map,buffer=sun(world.map).data
const light=original.elements.findIndex(o=>o.id==='r-seal')
const floor=original.elements.findIndex(o=>o.id==='floor')
const lamps=createLampMaps(world.lighting)
const storage=lamps(original).map(lamp=>lamp.data)
const cast=createContactMap(config.contactShadows)
const initial=cast(world.frame())
const edits=[],bakes=[],local=[],full=[],contact=[]
function sample(i,measured){
  const width=1+3.6*((i%21)/20)
  const t=performance.now()
  world.editElements([{id:'threshold',set:{opening:{width}}}],world.map.version)
  const edited=performance.now()
  const result=sun(world.map)
  const baked=performance.now()
  const depth=lamps(world.map,world.lighting)
  const lit=performance.now()
  world.frame()
  const ready=performance.now()
  const field=cast(world)
  const done=performance.now()
  assert.equal(field,initial)
  if(measured)contact.push(done-ready)
  if(measured){edits.push(edited-t);bakes.push(baked-edited);local.push(lit-baked);full.push(done-t)}
  assert.equal(result.data,buffer)
  assert.equal(lamps(world.map,world.lighting),depth)
  assert.ok(Math.abs(depth[1].position[0]-width*.5-.3)<1e-8)
  for(let k=0;k<2;k++){
    assert.equal(depth[k].data,storage[k])
    assert.equal(depth[k].data.length,LAMP_FLOATS)
  }
  assert.equal(world.map.elements[floor],original.elements[floor])
  assert.equal(world.boxes.length,original.boxes.length)
  assert.equal(world.map.instances.length,original.instances.length)
  assert.ok(Math.abs(world.map.elements[light].center[0]-width*.5-.26)<1e-8)
}
for(let i=0;i<100;i++)sample(i,false)
const before=memory()
for(let i=0;i<1000;i++)sample(i,true)
const after=memory()
console.log(JSON.stringify({elements:world.map.elements.length,boxes:world.boxes.length,editsMs:distribution(edits),
  sunMs:distribution(bakes),lampMs:distribution(local),contactMs:distribution(contact),totalMs:distribution(full),forcedGC:!!global.gc,before,after}))
if(global.gc)assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
if(process.argv.includes('--trace')){
  const rays=Array.from({length:64},(_,i)=>({from:[0,1.584,0],to:[(i-32)*.12,1.584,-10],
    ignore:0,radius:i%2?.1:0}))
  const version=world.map.version
  const inspect=()=>{
    const result=world.trace(rays,version)
    assert.equal(result[32].target,1)
    assert.equal(result[32].part,0)
    assert.ok(Number.isInteger(result[32].sphere))
  }
  for(let i=0;i<1000;i++)inspect()
  const before=memory(),batches=10000,start=performance.now()
  for(let i=0;i<batches;i++)inspect()
  const meanMs=(performance.now()-start)/batches,after=memory()
  assert.equal(world.clock.tick,0)
  assert.equal(world.combat.count,0)
  assert.equal(world.lastHit,undefined)
  assert.equal(world.map.version,version)
  assert.equal(world.actors[1].health,100)
  if(global.gc)assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
  console.log(JSON.stringify({version,batches,rays:rays.length,meanMs,forcedGC:!!global.gc,before,after}))
}

if(process.argv.includes('--contact')){
  const frames=2400,ms=[],sizes=[]
  const start=memory()
  for(let i=0;i<frames;i++){
    world.advance(1/60).frame()
    const t=performance.now(),current=cast(world)
    ms.push(performance.now()-t)
    assert.equal(current.casters,1)
    assert.equal(current.data,initial.data)
    assert.equal(cast(world),current)
    sizes.push(current.lastRow-current.firstRow+1)
  }
  const end=memory()
  const cached=cast(world),t=performance.now()
  for(let i=0;i<10000;i++)assert.equal(cast(world),cached)
  const us=(performance.now()-t)/10
  assert.equal(world.clock.dropped,0)
  if(global.gc)assert.ok(end.arrayBuffers-start.arrayBuffers<1024*1024&&end.heapUsed-start.heapUsed<4*1024*1024)
  console.log(JSON.stringify({contactMs:distribution(ms),rows:distribution(sizes),cachedUs:us,
    frames,forcedGC:!!global.gc,start,end}))
}
