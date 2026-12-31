// CPU only. Compare current and hypothetical routes without publishing,
// then stress retesting a permanent access guard in a tiled scene.
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {loadProbe} from '../../engine/game/probe.js'
import {distribution} from '../../engine/game/clock.js'

function memory(){
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
const {config}=await loadProbe()
const world=createWorld(config)
const routes=[{id:'door',through:'threshold'},{id:'low',through:'threshold',crouch:true},
  {id:'line',points:[[0,0,0],[0,0,-7]]}]
const times=[],original=world.map
function preview(i,measure){
  const n=i%4
  const opening=[{width:.5},{width:.64},{height:1.2},{width:1,offset:.7}][n]
  const start=performance.now()
  const out=world.previewElements([{id:'threshold',set:{opening}}],0,routes)
  if(measure)times.push(performance.now()-start)
  assert.ok(out.before.every(r=>r.pass))
  assert.deepEqual(out.routes.map(r=>r.pass),[[false,false,false],[true,true,true],[false,true,false],[true,true,false]][n])
  assert.equal(world.map,original)
}
for(let i=0;i<80;i++)preview(i,false)
const before=memory()
for(let i=0;i<1000;i++)preview(i,true)
const after=memory()
assert.equal(world.clock.tick,0)
assert.equal(world.map.version,0)
if(global.gc)assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
console.log(JSON.stringify({version:world.map.version,previewMs:distribution(times),forcedGC:!!global.gc,before,after}))

for(const tiles of [false,true]){
  const boxes=tiles?[]:[{min:[-10,-1,-120],max:[10,0,10]}]
  for(let i=0;i<1000;i++){
    const x=i%2?.6:-.9,z=.5-.1*i
    boxes.push(tiles?{min:[-3,-.25,z],max:[3,0,z+.1]}:{min:[x,0,z],max:[x+.3,3,z+.1]})
  }
  const route={id:'full',points:[[0,0,0],[0,0,-98]]}
  const wall={id:'block',center:[3,1,-96],dimensions:[2,2,.1]}
  const w=createWorld({boxes,elements:[wall],requiredRoutes:[route]})
  const measure=[],previewTimes=[]
  for(let i=0;i<40;i++){
    const t=performance.now(),[result]=w.checkRoutes()
    const mid=performance.now(),out=w.previewElements([{id:'block',set:{center:[0,1,-96]}}],0)
    const end=performance.now()
    assert.equal(result.pass,true)
    assert.equal(out.pass,false)
    assert.equal(out.routes[0].elementId,'block')
    assert.ok(out.routes[0].position[2]<-95)
    if(i>9){measure.push(mid-t);previewTimes.push(end-mid)}
  }
  console.log(JSON.stringify({tiles,boxes:w.boxes.length,metres:98,walkMs:distribution(measure),
    compareMs:distribution(previewTimes)}))
}
