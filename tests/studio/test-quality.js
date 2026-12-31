import assert from 'node:assert/strict'
import {qualityReport} from '../../engine/quality.js'
import {registerQuality} from '../../mcp/quality.js'
import {compileParticleVideo} from '../../engine/particle-video.js'

const score={seconds:17,bpm:120,hits:{kick:[[4,.8],[5.5,0],[6.5,.9],9,17]},sections:[{name:'bridge',from:8,to:14}]}
const model={world:'model',set:{scene:'assets/a.rvp',count:4096,turn:'20*p'},camera:{distance:'2000-150*p'},light:{glow:'kick*.2'}}
const clip={
  size:[1080,1350],fps:30,duration:12,marks:{shape:'letters'},
  music:{file:'assets/song.wav',timing:score,start:5},
  acts:[{...model,cue:{at:.5,prefer:'kick'}},
    {world:'fractal',from:{section:'bridge'},travel:{seconds:2}},
    {...model,from:{bar:7},travel:{seconds:2}}]
}
const opts={direction:'sigillo',target:'post'}
const before=structuredClone(clip)
const base=qualityReport(clip,opts)
assert.equal(base.status,'pass',JSON.stringify(base.issues))
assert.equal(base.metrics.kickHits,2)
assert.equal(base.metrics.matched,1)
assert.equal(base.metrics.nonModelSeconds,6)
assert.equal(base.metrics.modelSeconds,6)
assert.equal(base.metrics.intro.camera,true)
assert.equal(base.metrics.intro.subject,true)
assert.equal(base.metrics.intro.light,true)
assert.equal(base.reviewTimes.at(0),0)
assert.equal(base.reviewTimes.at(-1),11.966667)
assert.ok(base.reviewTimes.includes(1.5))
assert.deepEqual(before,clip)
assert.deepEqual(qualityReport(clip,opts),base)
const bad=structuredClone(clip)
bad.acts[2].set={count:400}
bad.acts[1].travel={cut:true}
bad.acts[2].marks={shape:'pixel'}
bad.acts[0].cue={at:.25,window:.1,prefer:'kick'}
bad.music.file=null
bad.music.timing.hits.kick=[[5,0],[17,1]]
bad.music.timing.seconds=16
bad.acts[2].from=10
const report=qualityReport(bad,{...opts,target:'reel'})
assert.equal(report.status,'fail')
for(const code of ['cut','samples','marks','format','silent','no-kick','score-length','cue-miss','balance'])
  assert(report.issues.some(i=>i.code===code&&i.fix),code)
const hold={duration:10,acts:[{world:'model',set:{spin:0},camera:{turn:20}}]}
assert.deepEqual(qualityReport(hold).issues.map(i=>i.code),['model-hold','opening'])
assert.equal(qualityReport(hold,{direction:'manual'}).status,'pass')
const stretch={duration:8,music:{start:3,timing:{hits:{mid:[2,4]}}},acts:[{world:'model',set:{spin:0,elastic:{hit:'snare'}}}]}
assert.equal(qualityReport(stretch).metrics.intro.subject,true)
stretch.acts[0].set.elastic.hit='impact'
assert.ok(qualityReport(stretch).issues.some(i=>i.code==='elastic-rest'))
stretch.acts[0].set.elastic.impulses=[[.2,1]]
assert.equal(qualityReport(stretch).metrics.intro.subject,true)
assert.equal(qualityReport({...hold,acts:[...hold.acts,{world:'mist',from:.1}]}).status,'fail')
assert.throws(()=>qualityReport({shots:[]}),/native video/)
assert.throws(()=>qualityReport(clip,{target:'unknown'}),/generic/)
const cameraJump=qualityReport({...hold,acts:[...hold.acts,{world:'mist',camera:{turn:155,distance:0},from:5,travel:{seconds:.8}}]})
assert(cameraJump.issues.some(i=>i.code==='camera-jump'))
assert(cameraJump.issues.some(i=>i.code==='camera-range'))
const many=qualityReport({duration:256,acts:Array.from({length:128},(_,i)=>({world:'mist',from:i*2,travel:{seconds:.1}}))})
assert(many.reviewTimes.length<=24)
assert(many.issues.some(i=>i.code==='fast-travel'))
const {data,report:compiled}=await compileParticleVideo('.','.',{
  direction:'cinema',video:{duration:6,music:{timing:{hits:{kick:[1,3]}}}},
  shots:[{environment:'menger',cue:{at:1/3,prefer:'kick'}},{from:3,environment:'fog'}]
})
const plan=qualityReport(data,{report:compiled})
assert.equal(plan.metrics.kickHits,2)
assert.equal(plan.metrics.matched,1)
assert(plan.metrics.intro.camera)
let call,checks=0
registerQuality((name,title,description,props,required,run,readOnly)=>{
  assert.equal(name,'quality')
  assert.deepEqual(required,['project','name'])
  assert(readOnly)
  call=run
},{proj:{},s:()=>({}),b:()=>({}),txt:x=>x,P:{
  load:()=>data,inside:()=>'.',check:async()=>{checks++;return {issues:[{where:'1 s',what:'motion',level:'warn'}]}}
}})
const [local]=await call({project:'test',name:'test'})
assert.equal(local.scope,'plan')
assert.equal(checks,0)
assert.equal(local.metrics.matched,1)
const [measured]=await call({project:'test',name:'test',measure:true})
assert.equal(measured.scope,'plan+sampled')
assert.equal(checks,1)
assert(measured.issues.some(i=>i.code==='sample'))
console.log('Quality OK • local planning, score timing, transitions, delivery and sampled findings')
