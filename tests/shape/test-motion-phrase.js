import assert from 'node:assert/strict'
import {motionPhrase} from '../../engine/motion-phrase.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {directAct} from '../../engine/particle-score.js'
import {fn} from '../../engine/formula.js'

const options = {
  duration:6,first:2,second:3,
  axes:{
    'camera.turn':[-24,32,-8],
    'camera.distance':[1780,1580,1560,1700],
    'set.morph':[0,.5,1]
  }
}
const initial = structuredClone(options)
const plan = motionPhrase(options)
assert.deepEqual(options,initial)
assert.deepEqual(plan,JSON.parse(JSON.stringify(plan)))
assert.deepEqual(plan.warnings,[])
assert.deepEqual(plan.clock,{duration:6,first:2,second:3,fps:30,frames:180,firstFrame:60,secondFrame:90})
assert.deepEqual(plan.metrics['camera.turn'],{hold:true,velocity:[0,0,0,0],peakSpeed:[42,0,20]})
assert.equal(plan.metrics['camera.distance'].hold,false)

// Seconds remain local when the frame rate is fractional. No rounding of keys.
const offGrid = motionPhrase({...options,first:1.55,second:2.86,fps:23.976})
assert.equal(offGrid.clock.firstFrame,37)
assert.equal(offGrid.clock.secondFrame,69)
assert.deepEqual(offGrid.curves[0].keys,[[0,-24],[1.55,32],[2.86,32],[6,-8]])

// Full shot compiler in plan mode, with an in-memory model and no GPU.
const sphere = r => ({objects:[{shape:'sphere',r}]})
const shot = {source:sphere(1),target:sphere(2),count:1024,camera:'locked',effect:'still',curves:plan.curves}
const video = {size:[256,320],fps:30,duration:6,hold:0}
const {data,report} = await compileParticleVideo('.','.',{direction:'manual',video,shots:[shot]})
assert.equal(report.frames,plan.clock.frames)
const act = data.acts[0]
const turn = fn(act.camera.turn,['t'])
const distance = fn(act.camera.distance,['t'])
const morph = fn(act.set.morph,['t'])
for(let frame=60;frame<=90;frame++){
  assert.equal(turn(frame/30),32)
  assert.equal(morph(frame/30),.5)
}
assert(distance(2)>distance(2.5) && distance(2.5)>distance(3))
assert(turn(3+1/30)<32 && distance(3+1/30)>1560 && morph(3+1/30)>.5)
assert.equal(turn(7),-8)
assert.equal(turn(-1),-24)
assert.equal(turn(2.2),32)
assert.equal(morph(6),1)
await assert.rejects(compileParticleVideo('.','.',{video,shots:[{...shot,target:undefined}]}),/target/)

// A second shot can reuse all movement channels without shifting their keys.
const camera = ['turn','tilt','roll','distance','lens','focus','x','y','z']
const model = ['turn','tilt','roll','x','y','z','scale','morph','ring','scatter','coil','wave']
const axes = {
  ...Object.fromEntries(camera.map(k=>['camera.'+k,
    ['distance','focus','lens'].includes(k)?[1450,1250,1190,1600]:[-8,4,0]])),
  ...Object.fromEntries(model.map(k=>['set.'+k,[.1,.95,.52]]))
}
const all = motionPhrase({...options,axes})
const later = await compileParticleVideo('.','.',{direction:'manual',video:{...video,duration:7.5},
  shots:[{...shot,curves:[]},{...shot,from:1.5,travel:{seconds:0},curves:all.curves}]})
const secondAct = later.data.acts[1]
for(const {target,keys} of all.curves){
  const [scope,name]=target.split('.')
  const sample=fn(secondAct[scope][name],['t'])
  for(const [t,value] of keys)near(sample(t),value)
}

function near(x,y,epsilon=1e-8){
  assert(Math.abs(x-y)<=epsilon, x+' vs '+y+' (tolerance '+epsilon+')')
}
// Evaluate each derivative from the actual formula on ONE side only. This
// stencil is exact for every cubic segment, including endpoints at rest.
function slope(f,t,h){
  return (18*(f(t+h)-f(t))-9*(f(t+2*h)-f(t))+2*(f(t+3*h)-f(t)))/(6*h)
}
let worst=0, checks=0
function verify({curves,metrics},directed){
  for(const {target,keys} of curves){
    const [scope,name]=target.split('.')
    const sample=fn(directed[scope][name],['t'])
    const {velocity,peakSpeed}=metrics[target]
    for(let i=0;i<keys.length;i++){
      const [t,value]=keys[i]
      near(sample(t),value)
      const before=slope(sample,t,-(i?t-keys[i-1][0]:1)/8)
      const after=slope(sample,t,(i<keys.length-1?keys[i+1][0]-t:1)/8)
      worst=Math.max(worst,Math.abs(before-after))
      near(before,after)
      near(velocity[i],after)
      checks++
      if(i===keys.length-1)break
      const [end,goal]=keys[i+1],step=(end-t)/256
      let previous=sample(t),top=0
      for(let j=1;j<=256;j++){
        const next=sample(t+j*step)
        assert((next-previous)*Math.sign(goal-value)>=-1e-9)
        assert(next>=Math.min(value,goal)-1e-9 && next<=Math.max(value,goal)+1e-9)
        top=Math.max(top,Math.abs(next-previous)/step)
        previous=next
      }
      assert(top<=peakSpeed[i]+1e-8)
      near(top,peakSpeed[i],Math.max(1e-8,peakSpeed[i]*.008))
    }
  }
}
verify(plan,act)
for(const [duration,first,second] of [[4,.15,3.8],[5.3,1.9,2.1],[12,4,8],[22.75,8.73,11.98]]){
  for(const a of [-20,0,20])for(const b of [-10,0,10])for(const c of [-30,0,30]){
    const phrase = motionPhrase({duration,first,second,fps:29.97,
      axes:{'set.turn':[0,a,a+b,a+b+c],'camera.tilt':[0,a,a+c]}})
    verify(phrase,directAct({world:'model'},phrase))
  }
}
const rapid=motionPhrase({...options,first:1,second:1.001,axes:{'set.y':[0,2,70,80]}})
assert(rapid.warnings.some(w=>w.includes('one frame')))
assert(rapid.warnings.some(w=>w.includes('peak speed')))
const late=motionPhrase({...options,second:5.999})
assert(late.warnings.some(w=>w.includes('No frame after')))
assert.equal(late.clock.secondFrame,179)
const constant=motionPhrase({...options,axes:{'camera.x':[1,1,1]}})
assert(constant.warnings.some(w=>w.includes('still')))
for(const bad of [{second:2},{first:0},{first:Infinity},{duration:3},{fps:0},{fps:'30'},
  {pulse:1},{axes:{}},{axes:null},{axes:{'camera.turn':[1,2]}},{axes:{'camera.pan':[1,2,3]}},
  {axes:{'set.morph':[0,1.2,0]}},{axes:{'camera.distance':[15,50,100]}},
  {axes:{'set.turn':[0,NaN,0]}},{axes:{'set.y':[0,,2]}},{axes:{constructor:[0,1,2]}}])
  assert.throws(()=>motionPhrase({...options,...bad}),/motionPhrase/)
console.log('✓ motion phrase · '+checks+' velocity checks, max one-sided difference '+worst.toExponential(3)+', two accents on frames 60 and 90')

// Opt-in quintic with limited tangents. The default motion is unchanged.
assert.deepEqual(motionPhrase({...options,easing:'pchip'}),plan)
assert.throws(()=>motionPhrase({...options,easing:'bad'}),/easing/)
const suspended=motionPhrase({...options,easing:'c2'})
assert.deepEqual(suspended.metrics['camera.turn'].peakSpeed,[52.5,0,25])
const compiled=await compileParticleVideo('.','.',{direction:'manual',video,shots:[{...shot,curves:suspended.curves}]})
assert.equal(compiled.data.vars,undefined)
const q=fn(compiled.data.acts[0].camera.turn,['t'])
// Exact on either side of a quintic. Remove the DC term before differencing.
function d2(f,t,h){
  return [0,-154,214,-156,61,-10].reduce((s,w,j)=>s+w*(f(t+j*h)-f(t)),0)/(12*h*h)
}
for(const [t,value] of [[0,-24],[2,32],[3,32],[6,-8]]){
  assert.equal(q(t),value)
  near(d2(q,t,-.1),0)
  near(d2(q,t,.1),0)
}
const almostFlat=motionPhrase({duration:10,first:.1,second:9.9,easing:'c2',axes:{'camera.turn':[0,20,20.5,0]}})
const guarded=fn(directAct({world:'model'},almostFlat).camera.turn,['t'])
let last=20
for(let i=0;i<=500;i++){
  const y=guarded(.1+9.8*i/500)
  assert(y>=last-1e-10 && y<=20.5+1e-10)
  last=y
}
const c2path=keys=>directAct({world:'model'},{curves:[{target:'camera.roll',keys,time:'p',easing:'c2'}]})
const path=fn(c2path([[.25,-8],[.5,10],[.75,-1]]).camera.roll,['p'])
assert.deepEqual([0,.5,1].map(path),[-8,10,-1])
assert.throws(()=>c2path(Array.from({length:80},(_,i)=>[i/80,i%2])),/2000/)
assert.throws(()=>c2path([[0,1],[0,2]]),/increasing/)
console.log('✓ limited quintic · acceleration, peak speeds, monotonicity, normalized time and expression budget')
