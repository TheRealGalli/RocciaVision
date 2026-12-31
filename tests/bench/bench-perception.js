// Fixed 120 Hz, two ticks per sample. No drawing or input. Only the
// native probe's fitted hit regions are reused. The extra solids are
// outside every route. Adding them must not change any perception result.
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {loadProbe} from '../../engine/game/probe.js'
import {distribution} from '../../engine/game/clock.js'

const {config}=await loadProbe()
const player={...config.actors[0],position:[0,0,0],health:1e6}
const spheres=player.parts.reduce((n,p)=>n+(p.spheres?.length??1),0)
const floor={id:'floor',center:[0,-.1,-7],dimensions:[100,.2,100]}
const extra=Array.from({length:960},(_,i)=>({id:'s'+i,center:[36+i%32,1,-1-(i>>5)],dimensions:[.75,2,.75]}))
const screen={id:'wall',center:[0,2.5,-3],dimensions:[40,5,.2]}
const count=process.argv.includes('--crowd')?32:8
for(const mode of ['idle','body','parts','hidden','slit','fire','detour']){
  const fire=mode==='fire',slit=mode==='slit',detour=mode==='detour'
  const actors=Array.from({length:count},(_,i)=>({position:[(i%8-3.5)*2,0,-9-Math.floor(i/8)*2],
    ...(slit||detour?{motor:{maxSpeed:0}}:{}),
    ...(fire?{yaw:Math.PI,weapon:{interval:.1},shot:{speed:30,damage:1}}:{}),
    ai:mode==='idle'?undefined:{style:['pressure','kite','orbit'][i%3],reaction:fire?0:10,
      ...(slit?{spacing:24}:{}),...(fire?{turnRate:24,telegraph:0,burst:5}:{}),
      ...(detour?{style:'pressure'}:{}),aimParts:mode!=='body'&&!detour}}))
  const hidden=mode==='hidden',n=hidden?20:60
  const samples=[]
  let previous
  for(const dense of [false,true]){
    const elements=[floor,...(dense?extra:[]),...(hidden?[screen]:[])]
    if(detour)elements.push({id:'low',center:[0,.3,-3],dimensions:[12,.6,.2]})
    const cover={min:[-20,-1,-3.1],max:[20,.9,-2.9]}
    const boxes=slit?[cover]:[]
    const w=createWorld({actors,elements,boxes,player},{deferRigs:true})
    const measured=[],trace=[]
    let shots=0,hits=0
    for(let i=0;i<n;i++){
      // Worst case, every pursuer must replan on the same tick.
      if(detour)for(const a of w.actors.slice(1))a.brain=a.resetBrain()
      if(slit){
        cover.min[1]=i%2?.9:-1
        cover.max[1]=i%2?5:.9
      }
      const start=performance.now()
      w.advance(1/60).frame()
      if(i>=n/3)measured.push(performance.now()-start)
      for(const e of w.events){
        if(e.type==='fire')shots++
        if(e.type==='hit')hits++
      }
      trace.push(w.events.slice(),w.actors.slice(1).map(a=>{
        const {visible,fire,aimPart,aimSphere,state}=a.input
        if(hidden){
          assert.equal(visible,false)
          assert.equal(fire,false)
        }else if(mode==='parts'&&i===0)assert.ok(visible&&Number.isInteger(aimPart))
        return [visible,fire,aimPart,aimSphere,state,...a.motor.position]
      }))
    }
    assert.equal(w.clock.dropped,0)
    if(previous)assert.deepEqual(trace,previous)
    previous=trace
    if(fire)assert.ok(shots&&hits)
    samples.push({solids:w.boxes.length,shots,hits,ms:distribution(measured)})
  }
  console.log(JSON.stringify({mode,count,spheres,samples}))
}

// Optional upper-bound case. One 120 Hz tick per sample, a shared target
// at three densities and a moving screen that invalidates all locks.
if(process.argv.includes('--limit')){
  const fire=process.argv.includes('--fire')
  for(const n of [16,64,256]){
   const parts=Array.from({length:n},(_,id)=>({id,spheres:Array.from({length:64},(_,i)=>({
     anchor:[(i%8-3.5)*.24,((i>>3)-3.5)*.21,(id/n-.5)*.4],radius:.05}))}))
   const cover={min:[-10,-3,-4.01],max:[10,4,-3.99]}
   const actors=Array.from({length:32},(_,i)=>({
     position:fire?[(i-15.5)*.72,0,-12]:[(i%8-3.5)*.52,0,-9-Math.floor(i/8)*2],
     motor:{maxSpeed:0},ai:{aimParts:true,spacing:22,reaction:10},
     ...(fire?{yaw:Math.PI,ai:{aimParts:true,spacing:22,reaction:0,turnRate:180,telegraph:0,burst:10},
       weapon:{interval:.1},shot:{speed:30,damage:1}}:{})}))
   const w=createWorld({elements:[{id:'floor',center:[0,-.1,-4],dimensions:[200,.2,200]},...extra],
     boxes:[cover],player:{parts,scale:1,health:1e6},actors},{deferRigs:true})
   for(const mode of fire?['partial','open']:['hidden','partial','open']){
     const samples=[]
     let shots=0,hits=0,blocks=0
     const active=w.combat.count
     for(let t=0;t<(fire?120:14);t++){
      cover.min[1]=mode==='open'?3:mode==='partial'&&t%2?.9:-3
      cover.max[1]=mode==='partial'&&!(t%2)?.9:4
      const a=performance.now()
      w.advance(1/120)
      samples.push(performance.now()-a)
      for(const a of w.actors.slice(1))assert.equal(a.input.visible,mode!=='hidden')
      for(const e of w.events){
        if(e.type==='fire')shots++
        if(e.type==='hit')hits++
        if(e.type==='block')blocks++
      }
     }
     if(fire){
       assert.equal(shots,320)
       assert.equal(active+shots,hits+blocks+w.combat.count)
       assert.ok(hits>0&&(mode==='partial'?blocks>0:blocks===0))
     }
     console.log(JSON.stringify({spheres:n*64,mode,cold:samples[0],tickMs:distribution(samples.slice(fire?40:4)),
       ...(fire?{shots,hits,blocks,active:w.combat.count}:{})}))
   }
  }
}
