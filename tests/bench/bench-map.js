// Node --expose-gc is used only in this offline retention check.
import {createWorld} from '../../engine/game/world.js'
import {metricRows} from '../../engine/game/map.js'
import {distribution} from '../../engine/game/clock.js'
import assert from 'node:assert/strict'
const rows=metricRows()
const world=createWorld({elements:[
  {id:'boundary',center:[0,1.5,-3],dimensions:[5,3,.18],opening:{width:1,height:2.1}},
  {id:'floor',center:[0,-.1,0],dimensions:[14,.2,14]}]})
const control=world.map.instances.at(-1)
function batch(n){
  const before=performance.now()
  for(let k=0;k<n;k++){
    world.editElements([{id:'boundary',set:{opening:{width:.5+.01*(k%100),offset:.01*(k%41-20)}}}])
    world.frame()
    assert.equal(world.map.instances.at(-1),control)
    assert.equal(world.instances.length,4)
    assert.equal(world.boxes.length,4)
  }
  return (performance.now()-before)/n
}
function memory(){
  global.gc?.()
  const {heapUsed,arrayBuffers,rss}=process.memoryUsage()
  return {heapUsed,arrayBuffers,rss}
}
batch(2000)
const timings=[],before=memory()
for(let i=0;i<20;i++)timings.push(batch(1000))
const after=memory()
console.log({updates:20000,averageEditMsPerBatch:distribution(timings),forcedGC:!!global.gc,before,after,cloudBytes:rows.byteLength})
if(global.gc)assert.ok(after.arrayBuffers-before.arrayBuffers<1024*1024&&after.heapUsed-before.heapUsed<4*1024*1024)
