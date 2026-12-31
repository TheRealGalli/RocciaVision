import assert from 'node:assert/strict'
import {motionClock,planSlowMotion,slowShader} from '../../engine/core/world-time.js'
import {openStage} from '../../engine/core/stage.js'
import {library} from '../../engine/core/worlds/index.js'
import {atmospherePresets,effectIdeas} from '../../engine/effect-ideas.js'

const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`)
const clock=motionClock({from:6,seconds:6,cue:9,before:1.25,after:.75})
for(const t of [6,7.75,9,9.75,12]){
  close(clock.absolute(t),t)
  close(clock.accel(t-6),0)
  close(clock.speed(t-6),t===9?.32:1)
}
for(const t of [7.6,8.5,9,9.1,10]){
  close(clock.inverse(clock.absolute(t)),t)
  close(clock.absolute(clock.songTime(t,.6)),clock.absolute(t)-.6)
}

// Observe the CPU planner's layer values without requesting a graphics device.
async function sample(travel,slowMotion,speed){
  const rows=[]
  const saved={flame:library.flame,arc:library.arc}
  try{
    for(const [name,world] of Object.entries(saved)){
      library[name]={...world,sheet(p,set,ctx){
        const {A,T,P}=ctx
        rows.push({i:A.i,T,slot:((P-34)%30)/10,phase:set.phase,uniform:p[P+91],rate:p[P+90][0]})
        return world.sheet?.(p,set,ctx)
      }}
    }
    const acts=[0,6].map(from=>({
      from,travel,slowMotion,cue:{at:.5},
      world:[
        {name:'flame',set:{phase:{speed:1.57,from:3}}},
        {name:'flame',set:{phase:{speed,from:3}}},
        // The default phase formula is the same object in both acts.
        {name:'arc'}
      ]
    }))
    const music={timing:{hits:{kick:[3,9]}}}
    await openStage({acts,music,size:[320,400],duration:12,fps:30,hold:0},{},{plan:true})
    return rows
  }finally{Object.assign(library,saved)}
}

for(const travel of [{cut:true},{seconds:1.17,before:.36}]){
  const plain=await sample(travel,undefined,'1.57')
  assert.deepEqual(await sample(travel,{rate:1},'1.57'),plain)
  for(const speed of ['1.57','1.57+0*t','1.57+.14*t']){
    const rows=await sample(travel,{},speed)
    const clocks=[0,6].map(from=>motionClock({from,seconds:6,cue:from+3}))
    assert.ok(rows.some(r=>r.i===1&&r.T===9&&r.slot===2))
    for(const {i,T,slot,phase,uniform,rate} of rows){
      const c=clocks[i],t=c.local(T-c.from)
      assert.deepEqual(uniform,c.uniform)
      close(rate,slot===0||slot===1&&speed==='1.57'?1.57:0)
      const variable=slot===1&&speed==='1.57+.14*t'
      const expected=slot===2 ? 1.22*t : 3+1.57*t+(variable ? .07*t*t : 0)
      close(phase,expected,variable?3e-6:1e-10)
    }
  }
}
// A flame parcel moves at phase speed v after a delayed ignition.
// Dividing its age by v must recover a single birth in score time.
for(const speed of [.25,.5,1,1.57,2,4]){
  const layer={B:library.flame,set:{phase:{speed}}}
  const ramp=planSlowMotion({at:.5},{from:6,to:12,layers:[layer]},30)
  close(layer.phaseRate,speed)
  for(const birth of [6.8,7.44,8.83,9,10.25]){
    const b=ramp.absolute(birth)
    for(let i=0;i<80;i++){
      const T=birth+i/120,age=(ramp.absolute(T)-b)*speed
      close(ramp.songTime(T,age/layer.phaseRate)-.115,birth-.115)
    }
  }
}

// Keep geometry on its authored clock. Only clocks with a known unit rate
// and origin can use the inverse for musical travel times.
for(const name of ['rain','ripples','bubbles','plume','fabric','wind','crystal','dustBed','orbital','vortexRing','jet','nodalPlate','strings','caustics','pendulums']){
  const key=name==='wind'?'driftTime':'clock'
  const B=library[name],base=B.set[key][0]
  const from=base==='T'?6:0
  for(const value of [base,{speed:'1.0',from},.75,{speed:0,from:.75},'T+1','T*.5']){
    const layer={B,set:{[key]:value}}
    const c=planSlowMotion({},{from:6,to:12,layers:[layer]},30)
    const custom=value!==base&&value.speed!=='1.0'
    assert.equal(layer.timeKey,key)
    assert.equal(!!layer.rawScoreTime,custom)
    assert.equal(c.notes.some(s=>s.includes(name+'.'+key)),custom)
  }
}
const plume=library.plume
try{
  const rows=[]
  library.plume={...plume,sheet(p,set,ctx){
    const {A,T,P}=ctx
    rows.push({c:A.slowMotion,T,slot:(P-34)/10,value:set.clock,uniform:p[P+91]})
    return plume.sheet?.(p,set,ctx)
  }}
  const world=[{name:'plume'},{name:'plume',set:{clock:'t'}},{name:'plume',set:{clock:.75}}]
  const acts=[{world:'rain'},{from:6,travel:{cut:true},slowMotion:{at:.4},world}]
  await openStage({acts,size:[320,400],duration:12,fps:30,hold:0},{},{plan:true})
  assert.ok(rows.some(({T,c,slot})=>slot===1&&Math.abs(c.absolute(T)-T)>.01))
  for(const {T,c,slot,uniform,value} of rows){
    assert.deepEqual(uniform,slot===0?c.uniform:[0,0,0,0])
    close(value,[c.absolute(T),c.local(T-6),.75][slot])
  }
}finally{library.plume=plume}

// Only identical physical controls at hard cuts retain earlier emission times.
const panel=(from,at,extra={})=>({world:'fabric',from,travel:{cut:true},
  ...(at?{slowMotion:{at}}:{}),...extra})
const start=panel(0,5.5/6)
async function panels(...tail){
  const rows=[],fabric=library.fabric
  try{
    library.fabric={...fabric,sheet(p,set,ctx){
      const {A,P}=ctx
      rows[A.i]=p.slice(P+87,P+92)
      return fabric.sheet?.(p,set,ctx)
    }}
    const plan=await openStage({acts:[start,...tail],size:[320,400],duration:9.27,fps:30,hold:0},{},{plan:true})
    return {acts:plan.acts,rows}
  }finally{library.fabric=fabric}
}
const middle=panel(6,.5)
for(const tail of [[panel(6)],[middle,panel(6.12)],[middle,panel(6.12,.5),panel(6.27,.1)]]){
  const {acts,rows}=await panels(...tail)
  const last=acts.at(-1),r=rows.at(-1)
  assert.equal(last.scoreHistory.rows.length,tail.length)
  assert.deepEqual(r[3],[0,0,0,0]) // P+90 belongs to flame
  assert.ok(r[4][0]<0)
  if(last.slowMotion)close(-r[4][0],last.slowMotion.center)
  else assert.equal(r[4][3],0)
  for(let j=0;j<tail.length;j++){
    const old=acts.at(-2-j).slowMotion
    const [center,L,R,alpha]=r[2-j]
    close(center+last.from,old.snap)
    assert.deepEqual([L,R,alpha],[old.L,old.R,old.alpha])
    // The trigger lies inside this older ramp, after any intermediate cuts.
    const emission=old.snap-.25*L
    const delay=last.from-old.absolute(emission)
    const delta=-delay-center
    assert.ok(delta>-L&&delta<R)
    close(old.inverse(last.from+center+delta),emission)
  }
}
for(const extra of [{set:{seed:43}},{set:{clock:'t'}},{set:{wind:567}},
                    {travel:{seconds:.4,before:.5}},{set:{x:1}}]){
  const {acts}=await panels(panel(6,null,extra))
  assert.equal(acts[1].scoreHistory,undefined)
}

// The light formula generated by effectIdeas follows the same score on
// both sides of a cut. A different camera must not restart a travelling wave.
const music={timing:{signals:{scoreMusic:{fps:60,values:Array.from({length:600},(_,i)=>i===337?1:0)}}}}
for(const [brief,name] of [['arpa','strings'],['caustics','caustics'],['onda di pendoli','pendulums']]){
  const {ideas:[{shot}]}=effectIdeas({brief,count:1,seed:0,signals:['scoreMusic']})
  const preset=atmospherePresets[shot.environment]
  assert.equal(preset.name,name)
  assert.match(shot.ambient.intensity,/scoreMusic/)
  const set={...preset.set,...shot.ambient}
  async function history(left,right=left,travel={cut:true},world=name){
    const acts=[{world,set:left,slowMotion:{at:5.5/6}},
      {world,set:right,from:6,travel,camera:{turn:15}}]
    return (await openStage({acts,music,size:[320,400],duration:10,fps:30,hold:0},{},{plan:true})).acts[1].scoreHistory
  }
  const fixed=await history({...set,intensity:1})
  assert.equal(fixed.rows.length,1)
  assert.deepEqual(await history(set),fixed)
  assert.deepEqual(await history(set,set,{seconds:0}),fixed)
  assert.equal(await history(set,{...set,intensity:'scoreMusic'}),undefined)
  assert.equal(await history(set,set,{seconds:.4,before:.5}),undefined)
  for(const intensity of ['.5+.1*t','smooth(0,1,p)'])
    assert.equal(await history({...set,intensity}),undefined)
  const physical=name==='pendulums'?{sweep:'.5+scoreMusic'}:name==='strings'?{speed:'1900+scoreMusic'}:{echo:'.46+.1*scoreMusic'}
  assert.equal(await history({...set,...physical}),undefined)
  const rain={intensity:set.intensity}
  assert.equal(await history(rain,rain,{cut:true},'rain'),undefined)
}

const overflow=await panels(middle,panel(6.12,.5),panel(6.27,.5),panel(6.39))
assert.ok(overflow.acts.every(a=>!a.scoreHistory))
const notes=overflow.acts[3].slowMotion.notes
assert.ok(notes.some(s=>s.includes('Depth reduced')))
assert.ok(notes.some(s=>s.includes('Musical delays stay local')))
assert.ok(!slowShader().includes('P+89u'))
assert.ok(slowShader(3).includes('marker.x<0.'))
console.log('World time: cue, delayed events, custom clocks, hard-cut history, transitions and per-act speed integration OK')
