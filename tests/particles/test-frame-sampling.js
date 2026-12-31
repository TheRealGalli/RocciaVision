// Exercise the actual shutter pair and GPU, not just point samples of the clock.
import assert from 'node:assert/strict'
import {openStage} from '../../engine/core/stage.js'
import {library} from '../../engine/core/worlds/index.js'
import {closeChip,envOf} from '../../engine/video.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' != '+y)
const layer=library.rain
const rows=[]
const snapshots=[]
const f=30,start=.137
// Tick 70 is in [start + 30/30, start + 31/30).
const signals={
  attackFlux:{fps:60,values:Array.from({length:400},(_,i)=>+(i===70))},
  scoreDrive:{fps:60,values:Array.from({length:400},(_,i)=>i/600)}
}
const shot=from=>({from,travel:{seconds:.71,before:.4},
  world:[{name:'rain',set:{intensity:'peak',accent:'scoreDrive',wind:{speed:'1+peak'}}},
    {name:'wind'}]})
const doc={size:[256,320],fps:f,duration:6,hold:0,
  music:{timing:{signals},framePeaks:['attackFlux'],start},
  vars:{peak:'attackFlux',progression:{speed:'1+attackFlux'}},
  acts:[shot(0),shot(3.63)]}
const drifting=library.wind
library.rain={...layer,sheet(p,set,ctx){
  rows.push({time:ctx.T,intensity:set.intensity,accent:set.accent,wind:set.wind})
  return layer.sheet?.(p,set,ctx)
}}
library.wind={...drifting,sheet(p,set,ctx){
  snapshots.push([ctx.T,ctx.A.i,set.driftTime])
  return drifting.sheet?.(p,set,ctx)
}}
try{
  const hashes=new Map()
  for(const order of [[29,30,31,132],[132,31,30,29]]){
    const v=await openStage(doc,envOf('.'))
    try{
      for(const i of order){
        rows.length=snapshots.length=0
        const bytes=Buffer.from(await v.pixels(i/f))
        if(hashes.has(i))assert(bytes.equals(hashes.get(i)),'seek changed frame '+i)
        else hashes.set(i,bytes)
        assert.equal(rows.length,2)
        const t=i/f
        for(const row of rows){
          assert.equal(row.intensity,+(i===30))
          near(row.accent,(row.time+start)/10)
          if(t<2)near(row.wind,row.time+Math.max(0,Math.min(row.time-1,1/f)))
        }
        near(rows[0].time,t)
        near(rows[1].time,t-.6/f)
        for(const [time,index,phase] of snapshots)near(phase,time-doc.acts[index].from)
      }
      snapshots.length=0
      v.sheet(3.63)
      near(snapshots.find(r=>r[1]===1)[2],0)
      near(v.signal('attackFlux',31/f),0)
      near(v.signal('attackFlux',30/f),1)
    }finally{await v.free()}
  }
}finally{
  library.rain=layer
  library.wind=drifting
  closeChip()
}
console.log('Exposure pairs, isolated peak, continuous ramp, speed and reverse GPU reads OK')
