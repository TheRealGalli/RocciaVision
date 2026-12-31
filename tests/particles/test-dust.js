import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {effectIdeas} from '../../engine/effect-ideas.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import dust from '../../engine/core/worlds/dust.js'
import {library,layerDefaults} from '../../engine/core/worlds/index.js'
import {openStage} from '../../engine/core/stage.js'

// Exercise the production planner and both music clocks without a device.
assert.equal(library.dustBed,dust)
const controls=Object.keys(dust.set)
assert.ok(controls.every(k=>!Object.hasOwn(layerDefaults,k)))
assert.deepEqual(new Set(dust.wgsl.match(/\$\w+/g).map(s=>s.slice(1))),new Set(controls))
assert.equal(dust.set.clock[0],'T')
const plan=acts=>openStage({acts,size:[320,400],duration:11,fps:30,hold:0,
  music:{timing:{hits:{kick:[1,3.2,4.4,6]}}}},{},{plan:true})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} vs ${b}`)

// Look back as far as the longest possible flight. The ramp ends at 3.7.
// A change of deposit or a transition must break the old score history.
const cuts=(flight,extra={})=>[0,4,4.5,6,9.96].map((from,i)=>({
  from,world:'dustBed',travel:{cut:true},set:{flight,...(i?extra:{})},
  ...(i?{}:{slowMotion:{at:.8,after:.5}})
}))
for(const [flight,expected] of [[.05,1],[1.7,2],[2.7,3],[8,3]]){
  const {worlds,acts}=await plan(cuts(flight))
  assert.deepEqual(worlds,['dustBed'])
  assert.equal(acts.filter(a=>a.scoreHistory).length,expected)
  const c=acts[0].slowMotion
  for(const a of acts.slice(1,expected+1)){
    const [[center,L,R,alpha]]=a.scoreHistory.rows
    near(a.from+center,c.snap)
    assert.deepEqual([L,R,alpha],[c.L,c.R,c.alpha])
  }
  // A grain samples the kick at takeoff for its entire trajectory.
  for(const t of [2.4,2.95,3.2,3.5]){
    const launch=c.absolute(t)
    for(let i=0;i<30;i++){
      const age=Math.min(4-launch,flight)*i/30
      near(c.songTime(c.inverse(launch+age),age),t)
    }
  }
}
for(const extra of [{wind:70},{passes:2},{gustAt:4},{seed:65},{clock:'t'}]){
  const {acts}=await plan(cuts(6,extra))
  assert.ok(acts.every(a=>!a.scoreHistory))
}
const transition=cuts(6)
transition[1].travel={seconds:.25}
assert.ok((await plan(transition)).acts.every(a=>!a.scoreHistory))
const continued=cuts(6)
for(const act of continued)Object.assign(act.set,{passes:2,gustAt:2.4})
assert((await plan(continued)).acts[1].scoreHistory)

// Follow the same ambient layer, a rewound one and a frozen one together.
// The custom clocks cannot share the inverse used by the native clock.
const observed=new Set()
try{
  library.dustBed={...dust,sheet(rows,set,{A,T,P}){
    const slot=(P-34)/10
    observed.add(slot)
    const c=A.slowMotion
    near(set.clock,[c.absolute(T),11-c.absolute(T),.25][slot])
    assert.equal(set.wind,[165,-165,0][slot])
    assert.deepEqual(rows[P+91],slot===0?c.uniform:[0,0,0,0])
    for(const [j,key] of controls.entries()){
      const row=j<24?4+(j>>2):82+((j-24)>>2)
      assert.equal(rows[P+row][j&3],set[key])
    }
  }}
  const world=[{wind:165},{wind:-165,clock:'11-T',pulse:0},{wind:0,clock:.25,pulse:0}]
    .map(set=>({name:'dustBed',set}))
  const {acts}=await plan([{world,slowMotion:{at:.48}}])
  assert.deepEqual(observed,new Set([0,1,2]))
  assert.equal(acts[0].slowMotion.notes.filter(s=>s.includes('dustBed.clock')).length,2)
}finally{library.dustBed=dust}

// Mount the generated recipe after a separate shot. The shot origin is
// resolved after the score crop. Only the simulation clock is warped.
const home=fileURLToPath(new URL('../../',import.meta.url))
const idea=brief=>effectIdeas({brief,count:1,seed:0,seconds:4}).ideas[0].shot
const start=13.25,from=6.125
const hits=[from+.4,from+2.35].map(t=>start+t)
const video={size:[256,256],fps:30,hold:0,duration:from+4,music:{start,timing:{
  hits:{kick:hits},sections:[{name:'gust',from:start+from,to:start+from+4}]
}}}
async function mounted(shot,slowMotion){
  const shots=[idea('Arpa'),{...shot,from:{section:'gust'},travel:{cut:true},slowMotion}]
  const {data}=await compileParticleVideo(home,home,{video,shots})
  const seen=[]
  try{
    library.dustBed={...dust,sheet(rows,set,{T,A}){
      near(set.clock,A.slowMotion?A.slowMotion.absolute(T):T)
      seen.push(set)
    }}
    const {acts:[,act]}=await openStage(data,{},{plan:true})
    near(act.from,from)
    assert.equal(act.layers[0].set.clock,'T')
    assert(!act.layers[0].rawScoreTime)
    assert(seen.length>=3)
    return {seen,clock:act.slowMotion}
  }finally{library.dustBed=dust}
}
for(const [brief,expected] of [['Polvere di gesso che si deposita',1],['Due raffiche di polvere',2]]){
  for(const ramp of [undefined,{at:.13,rate:.32}]){
    const {seen,clock}=await mounted(idea(brief),ramp)
    for(const sample of seen)near(sample.gustAt,from)
    const {gustAt,sweep,flight,rest,passes}=seen[0],period=sweep+flight+rest
    assert.equal(passes,expected)
    const end=gustAt+period*passes-rest
    assert(end>from+3&&end<from+4)
    // Choose a point on each advancing front that departs on a kick.
    // At every later age of that grain the same absolute score tick must
    // still be selected, including an emission inside a slow passage.
    for(let i=0;i<passes;i++){
      const kick=hits[i]-start,emission=clock?clock.absolute(kick):kick
      const progress=(emission-gustAt-i*period)/sweep
      assert(progress>0&&progress<1)
      if(clock&&i===0)assert(Math.abs(emission-kick)>.01)
      const localLaunch=i*period+progress*sweep
      for(let j=1;j<=12;j++){
        const time=emission+j*flight/24
        const age=(time-gustAt)-localLaunch
        const score=clock?clock.songTime(clock.inverse(time),age):gustAt+localLaunch
        near(start+score,hits[i])
      }
    }
  }
}
// Saved recipes and unlimited gusts keep the old video-wide origin.
for(const shot of [idea('Raffica di polvere'),{environment:'dustSweep',ambient:{passes:2}}]){
  for(const s of (await mounted(shot)).seen)near(s.gustAt,0)
}
for(const shader of [dust.wgsl,dust.shaderFor([{}])]){
  assert.match(shader,/let elapsed=\$clock-\$gustAt;/)
  assert.match(shader,/let cycle=floor\(max\(0\.,elapsed\)\/period\);/)
  assert.match(shader,/let age=elapsed-localLaunch;/)
  assert.match(shader,/rv_score_time\(P,\$gustAt\+localLaunch,age\)/)
}

console.log('dust: layer controls, reverse and held clocks, takeoff timing and hard cuts OK')
