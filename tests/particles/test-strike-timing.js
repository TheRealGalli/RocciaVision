import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {arcAnchors} from '../../engine/arc-anchors.js'
import {openStage} from '../../engine/core/stage.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {effectIdeas} from '../../engine/effect-ideas.js'
import {effectCamera} from '../../engine/effect-camera.js'
import {peakFrameForTick} from '../../engine/core/frame-peaks.js'

// Compile only synthetic data. No input files or device access.
const home=fileURLToPath(new URL('../../.cache/strike-plan-only/',import.meta.url))
const plan=data=>openStage(data,{device(){throw Error('CPU only')}},{plan:true})
const source={strokes:[{points:[[-100,0,0],[100,0,0]]}]}
const spec={from:[-900,0,0],to:[100,0,0],speed:2000}
const shot=strike=>arcAnchors({...spec,strike}).shot
const small={fps:30,hold:0,duration:6,size:[300,400],music:{timing:{hits:{kick:[3.02]}}}}
const compile=(s,video=small)=>compileParticleVideo(home,home,{video,shots:[s]})
for(const strike of [{cue:null},{at:1,cue:{}},{cue:{prefer:'bad'}},{cue:{window:-1}},
  {at:.5,align:'arrival'},{cue:{},align:'tip'},{cue:{},heat:{vapor:.1}}])
  assert.throws(()=>shot(strike))
for(const heat of [{vapor:-1},{vapor:.251},{vapor:null},{vapor:.2,phaseChange:false}])
  assert.throws(()=>arcAnchors({...spec,forModel:true,strike:{cue:{},heat}}))

// Float rounding in the channel division must not outrun the receiver.
const f=Math.fround
for(let j=0;j<320;j++){
  const speed=1000/(1/60+(20-1/60)*(j+.5)/320)
  const {shot:s,propagation:p}=arcAnchors({...spec,speed,forModel:true,strike:{at:.503,heat:{}}})
  const a=s.ambient
  assert(p.arrival>=p.launch+p.delay)
  assert(f(p.arrival-p.launch)>=f(f(a.span)/f(a.speed)))
  assert.equal(s.set.heatSource.from,p.arrival)
}
const hot=arcAnchors({...spec,forModel:true,strike:{at:.503,heat:{vapor:.18}}})
const cold=arcAnchors({...spec,forModel:true,strike:{at:.503,heat:{vapor:.18,amount:.14}}})
assert(cold.warnings.some(w=>w.includes('dose is too low')))
assert(arcAnchors({...spec,strike:{cue:{prefer:'attackFlux'}}}).warnings.some(w=>w.includes('framePeaks')))
assert.equal(hot.shot.set.wet,1)
assert.equal(hot.shot.set.heat,.93)
assert.equal(hot.shot.set.heatSource.phaseChange,true)
assert.equal(hot.propagation.homeBy,hot.propagation.coolBy+1.26)
assert.equal(hot.shot.strikeTiming,undefined)
const raw=await compile({...hot.shot,source})
assert.equal(raw.report.timeline[0].strikeTiming,undefined)
assert.equal(raw.data.acts[0].world[1].set.strikeAt,hot.propagation.launch)

const plain=shot({cue:{prefer:'kick'}})
const output=await compile(plain)
assert.equal(output.report.timeline[0].strikeTiming.layer,0)
assert.equal(output.report.timeline[0].strikeTiming.time,3.02)
assert.equal(output.data.acts[0].set.strikeAt,output.report.timeline[0].strikeTiming.launch)
assert.equal(plain.ambient.strikeAt,undefined)
await assert.rejects(compile({...plain,cue:undefined}),/strikeTiming.*cue/)
await assert.rejects(compile({...plain,strikeTiming:true}),/strikeTiming.*launch/)
await assert.rejects(compile({...plain,ambient:{...plain.ambient,strikeAt:1}}),/explicit strikeAt/)
await assert.rejects(compile({...plain,ambient:{...plain.ambient,speed:'2000+20*p'}}),/fixed speed/)
await assert.rejects(compile({...plain,layers:[{environment:'discharge',share:.3}]}),/exactly one arc/)
await assert.rejects(compile({...plain,environment:'embers',ambient:{}}),/exactly one arc/)
await assert.rejects(compile({...plain,cue:{prefer:'scoreHit'}}),/no matching musical event/)
await assert.rejects(compile(arcAnchors({...spec,forModel:true,strike:{cue:{},heat:{}}}).shot),/source/)
await assert.rejects(compile({...hot.shot,source,cue:{at:.5},strikeTiming:'launch'}),/heatSource.from/)
const limit=(at,t,align,duration=2)=>compile(shot({cue:{at,window:.1,prefer:'kick'},align}),
  {...small,duration,music:{timing:{hits:{kick:[t]}}}})
await assert.rejects(limit(.1,.2,'arrival'),/launch precedes/)
await assert.rejects(limit(.85,1.71,'launch'),/no frame after arrival/)
// Frame 60 is before 2.01 s, but the complete output has only 60 frames.
await assert.rejects(limit(.74,1.49,'launch',2.01),/no frame after arrival/)

// The front may have already vanished by the first exposure after launch.
// The event remains correctly timed. Warn only if no channel light can land.
async function shortFlash({kick=.503,align='launch',fps=12,shutter,decay=.06,branches=0}={}){
  const {shot}=arcAnchors({from:[0,0,0],to:[100,0,0],speed:6000,branches,electrodes:0,
    strike:{cue:{at:.25,prefer:'kick',window:.4},align,decay}})
  const video={...small,duration:2,fps,shutter,music:{timing:{hits:{kick:[kick]}}}}
  const {data,report}=await compile(shot,video)
  const timing=report.timeline[0].strikeTiming
  assert.equal(data.acts[0].set.strikeAt,timing.launch)
  assert(Math.abs(timing[align]-kick)<1e-6)
  return report.warnings.some(w=>w.includes('Shot 0 strikeTiming: channel light falls between exposures'))
}
assert(await shortFlash({shutter:0}))
assert(await shortFlash({shutter:0,kick:.5})) // exactly at launch the light is still zero
assert(await shortFlash({shutter:.04,align:'arrival',kick:.503+1/60}))
for(const options of [{},{shutter:.05},{shutter:1},{shutter:0,kick:.507},
                      {shutter:0,fps:24},{shutter:0,decay:.1},{shutter:0,branches:2}])
  assert.equal(await shortFlash(options),false)

// Keep entry and exit on score section boundaries. The emitter has no
// model. The arrival coincides with the event during the outgoing blend.
const name='span'
const timed=shot({cue:{at:.7,prefer:'scoreHit'},align:'arrival'})
const section=await compileParticleVideo(home,home,{direction:'manual',
  video:{...small,music:{start:13.25,bpm:120,timing:{hits:{scoreHit:[16.65]},
    sections:[{name,from:14.5,to:17.5}]}}},
  shots:[{environment:'embers'},{...timed,from:{section:name},travel:{cut:true}},
    {environment:'dustSweep',from:{section:name,end:true},travel:{seconds:2,before:.5}}]})
const middle=section.report.timeline[1]
assert.equal(middle.from,1.25)
assert.equal(middle.to,4.25)
assert(Math.abs(middle.strikeTiming.arrival-3.4)<1e-6)
assert(section.report.warnings.some(w=>w.includes('front overlaps a shot transition')))

const from=1.25,to=7.25,event=4.261
const guided=effectCamera('discharge',42,{camera:'guided',seconds:6,radius:430})
let plans=0,early=0
for(const fps of [24,30,60])for(const start of [0,.137,13.25]){
  for(const prefer of ['kick','scoreHit','scoreVoice','attackFlux']){
    const shifted=start+event,tick=Math.round(60*shifted)
    const values=Array(Math.ceil((start+10)*60)+1).fill(0)
    values[tick]=.95
    const signal=['attackFlux','scoreVoice'].includes(prefer)
    const hits=signal?{}:{[prefer]:[[start+from-.002,1],[start+4.16,.5],[shifted,.83],[start+to+.1,1]]}
    const signals=signal?{[prefer]:{fps:60,values}}:{}
    const timing={schema:'roccia.timing/1',seconds:start+10,hits,signals}
    const framePeaks=prefer==='attackFlux'?['attackFlux']:[]
    const expected=signal?tick/60-start:event
    for(const align of ['launch','arrival']){
      const strike={cue:{prefer,window:.54},align,heat:{vapor:.18}}
      const template=arcAnchors({...spec,forModel:true,strike})
      assert.equal(template.propagation.launch,undefined)
      const s={...template.shot,source,count:4096,from,travel:{cut:true},...guided,cameraTiming:{radius:430}}
      const video={...small,duration:10,fps,shutter:plans%2,music:{start,timing,framePeaks,bpm:100}}
      const shots=[{environment:'embers'},s,{environment:'dustSweep',from:to,travel:{cut:true}}]
      const before=structuredClone(shots)
      const {data,report}=await compileParticleVideo(home,home,{video,direction:plans%2?'cinema':'manual',shots})
      assert.deepEqual(shots,before)
      const row=report.timeline[1],m=row.strikeTiming
      assert.equal(m.align,align)
      assert.equal(m.source,prefer)
      assert.equal(m.snap,row.at)
      assert.equal(row.frame,prefer==='attackFlux'?peakFrameForTick(tick,start,fps):Math.round(expected*fps))
      assert(Math.abs(m.time-expected)<1e-11)
      if(m.snap<m.time-1e-11)early++
      assert(m[align]>=m.time&&m[align]-m.time<1e-6)
      assert(m.launch>=from&&m.arrival>=m.launch+.5&&m.channelEnd>m.arrival)
      assert(m.coolBy>m.arrival&&m.homeBy===m.coolBy+1.26)
      assert(report.warnings.some(w=>w.includes('strikeTiming')&&w.includes('vapor return')))
      assert(row.cameraTiming)
      assert.equal(data.acts[1].strikeTiming,undefined)
      const resolved=(await plan(data)).acts[1]
      assert.equal(resolved.layers[m.layer].set.strikeAt,m.launch)
      assert.equal(resolved.layers[m.receiver].given.heatSource.from,m.arrival)
      assert.equal(resolved.layers[m.receiver].heatSource[1][0],m.arrival)
      assert.equal(resolved.layers[m.receiver].heatSource[2][2],8.18)
      assert.equal(resolved.cue.time,m.time)
      plans++
    }
  }
}
// Local sources are translated once. Their delays, including the time
// between a water pulse and a later heat front, remain in physical seconds.
const steam=effectIdeas({forModel:true,vapor:.18,count:1}).ideas[0].shot
assert.equal(steam.sourceTiming,'shot')
const original=structuredClone(steam)
const music={start:10,bpm:120,timing:{hits:{kick:[22.013]},sections:[{name:'late',from:18,to:26}]}}
const two=(s,{fps=30,direction='manual',track=music}={})=>compileParticleVideo(home,home,{
  video:{...small,fps,duration:16,music:track},direction,
  shots:[{environment:'embers'},{source,from:{section:'late'},travel:{seconds:.4},...s}]})
const focus={at:.5,prefer:'kick'}
const vaporSet={...steam.set,heatSource:{...steam.set.heatSource,from:0}}
const close=(a,b)=>assert(Math.abs(a-b)<1e-10,a+' vs '+b)
for(const direction of ['manual','cinema'])for(const fps of [12,25,30,60]){
  const opts={direction,fps}
  for(const cue of [undefined,focus,{at:.5,prefer:'scoreHit'}]){
    const {report,data}=await two({...steam,cue},opts)
    const timed=report.timeline[1].sourceTiming
    assert.equal(timed.time,8)
    assert.equal(timed.emitters[0].from,8.25)
    close(timed.emitters[0].homeBy,14.674358974358974)
    assert.equal(data.acts[1].sourceTiming,undefined)
    const stage=await plan(data)
    assert.equal(stage.acts[1].layers[0].heatSource[1][0],8.25)
    assert(!report.warnings.some(w=>w.includes('front has ended')))
  }
  const timedShot={...steam,cue:focus,sourceTiming:'cue',set:vaporSet}
  const {report,data}=await two(timedShot,opts)
  const {sourceTiming:r}=report.timeline[1]
  assert.equal(r.source,'kick')
  close(r.time,12.013)
  assert.notEqual(r.time,r.snap)
  assert.equal(r.emitters[0].from,r.time)
  assert(report.warnings.some(w=>w.includes('vapor return')))
  const explicit=await two({...timedShot,sourceTiming:undefined,set:{...vaporSet,
    heatSource:{...vaporSet.heatSource,from:r.time}}},opts)
  assert.deepEqual(explicit.data,data)
}
assert.deepEqual(steam,original)
const absolute=await two({...steam,sourceTiming:undefined})
assert.equal(absolute.data.acts[1].set.heatSource.from,.25)
assert.equal(absolute.report.timeline[1].sourceTiming,undefined)
assert(absolute.report.warnings.some(w=>w.includes('front has ended')))
const wetSource={from:-.5,duration:1.75}
const radial={from:.25,radius:430,speed:360}
const pair={sourceTiming:'cue',cue:focus,from:{bar:9},travel:{cut:true},
  set:{wet:1,heat:1,wetSource,heatSource:radial},layers:[{source,set:{wet:1,wetSource:{}}}]}
const duet=await two(pair)
const {emitters}=duet.report.timeline[1].sourceTiming
assert.equal(emitters.length,3)
close(emitters[0].from,12.263)
close(emitters[1].from,11.513)
close(emitters[1].stop,13.263)
close(emitters[2].from,12.013)
assert.equal(emitters[2].layer,1)
const layers=(await plan(duet.data)).acts[1].layers
assert.equal(layers[0].wetSource[2][0],emitters[1].from)
assert.equal(layers[0].heatSource[1][0],emitters[0].from)
assert.equal(layers[1].wetSource[2][0],emitters[2].from)
assert.equal(wetSource.from,-.5)
assert.equal(radial.from,.25)
await assert.rejects(two({...hot.shot,sourceTiming:'shot'}),/explicit strikeAt/)
const oldStrike=await two({...hot.shot})
assert(oldStrike.report.warnings.some(w=>w.includes('arcAnchors.strike.at')))
assert(!oldStrike.report.warnings.some(w=>w.includes('set sourceTiming to shot')))
const dose=async(duration,wet=1,heat=1)=>{
  const x=await compile({...steam,source,set:{...steam.set,wet,heat}},{...small,duration})
  return x.report.warnings.join(' ')
}
assert.match(await dose(1,0),/initial water/)
assert.match(await dose(4,1,.1),/insufficient heat dose/)
assert.doesNotMatch(await dose(4,1,.1),/cut off vapor return/)
const short=await two({...steam,from:15.2,travel:{cut:true}})
assert(short.report.warnings.some(w=>w.includes('insufficient heat dose')))
assert.match(await dose(1),/cut off vapor return/)
const lastWet=at=>compile({source,sourceTiming:'shot',set:{wet:1,wetSource:{from:at}}},
  {...small,duration:1,fps:60,shutter:0})
await assert.rejects(lastWet(59/60-1e-9),/no frame after wetSource/)
await lastWet(59/60-1e-5)
await assert.rejects(two({sourceTiming:'shot'}),/sourceTiming.*requires a radial/)
await assert.rejects(two({...steam,sourceTiming:true}),/sourceTiming.*shot or cue/)
await assert.rejects(two({...steam,sourceTiming:'cue'}),/sourceTiming.*requires a shot cue/)
await assert.rejects(two({...steam,sourceTiming:'cue',cue:{at:.5,prefer:'scoreHit'}}),/no matching musical event/)
await assert.rejects(two({...steam,strikeTiming:'arrival'}),/choose sourceTiming or strikeTiming/)
await assert.rejects(two({set:{wet:1,wetSource:{from:7.99}},sourceTiming:'shot'}),/no frame after wetSource/)
await assert.rejects(two({set:{heat:1,heatSource:{from:86400}},sourceTiming:'shot'}),/resolved from/)
for(const effect of ['heatFront','meltToDrops','meltAndDry','surfaceSteam','localShower']){
  const {report}=await two({effect,sourceTiming:'shot'})
  const q=report.timeline[1].sourceTiming.emitters[0]
  assert.equal(q.from,effect==='localShower'?8:8.25)
}
const plate=effectIdeas({brief:'Piastra vibrante',seconds:4,count:1}).ideas[0]
assert.equal(plate.id,'nodalPlate')
assert.equal(plate.shot.ambient.start,'T-t')
const {data:plateData}=await two({...plate.shot,source:undefined,slowMotion:{at:.3}})
const pAct=(await plan(plateData)).acts[1]
assert.equal(pAct.from,8)
assert.equal(pAct.layers[0].set.start,'T-t')
console.log('Source origins OK')
assert(early>0)
console.log('Arc strike timing OK',plans,'plans,',early,'camera samples before the physical event')
