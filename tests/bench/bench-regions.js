// CPU only. One native procedural RVP cloud, reused by every animated actor.
// Compare sparse and dense streams crossing the wheel planes. All shot setup
// and hit checks are outside the timed interval. No files or random input.
import assert from 'node:assert/strict'
import {loadClouds} from '../../engine/game/clouds.js'
import {resolveHitRegions} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'
import {distribution} from '../../engine/game/clock.js'

const models={ring:{source:{strokes:[{part:7,ellipse:{center:[0,0,0],radii:[100,100]},width:0}]},count:65536}}
const clouds=await loadClouds('.',models)
const count=128,dt=1/120
function memory(){
  global.gc?.()
  const {heapUsed,rss,arrayBuffers}=process.memoryUsage()
  return {heapUsed,rss,arrayBuffers}
}
for(const sphereCount of [1,16,64]){
  const spec={boxes:[{min:[-100,-1,-120],max:[100,0,100]}],actors:Array.from({length:count},(_,i)=>({
    key:'ring',position:[(i%16-7.5)*3,0,-6-4*Math.floor(i/16)],scale:.008,
    motion:[{name:'wheel',firstPart:7}],fitParts:[{id:7,sphereCount}],partFractures:true,
    poses:[{driver:'cycle',period:2.5,phase:i/count,pose:{wheel:{rotate:[0,0,130]}}}]
  }))}
  const start=performance.now(),config=resolveHitRegions(spec,clouds)
  const fitMs=+(performance.now()-start).toFixed(3)
  const w=createWorld(config)
  const parts=config.actors[0].parts
  for(const a of config.actors)assert.equal(a.parts,parts)
  const samples=[]
  for(const bullets of [1,1024]){
    let hits=0
    const times=[]
    let before
    for(let i=0;i<240;i++){
      if(i===60)before=memory()
      if(i%12===0){
        assert.equal(w.combat.count,0)
        for(let j=0;j<bullets;j++){
          const a=w.actors[(j+i)%count+1]
          const x=a.center[0]+(j%2?.8:0),z=a.center[2]+1.8
          assert.ok(w.combat.fire({owner:0,origin:[x,.9,z],direction:[0,0,-1],speed:36,range:3.6,radius:.001,damage:0}))
        }
      }
      const t=performance.now()
      w.advance(dt)
      const elapsed=performance.now()-t
      if(i>=60)times.push(elapsed)
      for(const e of w.events)if(e.type==='hit'){
        hits++
        assert.equal(e.part,7)
        if(sphereCount>1)assert.ok(Number.isInteger(e.sphere)&&e.sphere>=0&&e.sphere<sphereCount)
      }
    }
    const after=memory()
    // Centre always misses the compound rim. A 1 mm radius bridges the
    // sub-millimetre gaps between discrete samples on the mathematical arc.
    assert.equal(hits,20*(sphereCount===1?bullets:Math.floor(bullets/2)))
    samples.push({bullets,hits,tickMs:distribution(times),heapDelta:after.heapUsed-before.heapUsed,
      buffersDelta:after.arrayBuffers-before.arrayBuffers,rss:after.rss})
  }
  console.log(JSON.stringify({actors:count,sphereCount,fitMs,gc:!!global.gc,samples}))
}
