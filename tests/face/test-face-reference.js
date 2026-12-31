import assert from 'node:assert/strict'
import {analyzeFaceReference as analyze,fitMaskRig} from '../../engine/face-reference.js'

const neutral={eyes:[[0,0],[100,0]],lids:[[15,-5],[15,5],[85,-5],[85,5]],
  brows:[[15,-20],[85,-20]],mouth:[[25,50],[75,50],[50,50],[50,50]]}
function frame(t,width=50,opening=0,lift=0){
  return {...neutral,t,mouth:[[50-width/2,50-lift],[50+width/2,50-lift],[50,50],[50,50+opening]]}
}
const frames=[
  frame(0),frame(.25),frame(.5,50,26),
  {...frame(.75,60,8,7.5),lids:[[15,0],[15,0],[85,0],[85,0]],brows:[[15,-30],[85,-30]]},
  {...frame(1,32,18,-7.5),brows:[[15,-10],[85,-10]]},
  {...frame(1.25,32,18),shape:'FV'},
  {...frame(1.5),shape:'REST'}
]
const input={neutral,frames,end:2},original=structuredClone(input)
const report=analyze(input)
assert.deepEqual(input,original)
assert.deepEqual(report.warnings,[])
assert.deepEqual(report.face.poses,[
  {shape:'MBP',from:0,to:.375},{shape:'A',from:.375,to:.625},
  {shape:'EI',from:.625,to:.875},{shape:'OU',from:.875,to:1.125},
  {shape:'FV',from:1.125,to:1.375},{shape:'REST',from:1.375,to:2}
])
assert.deepEqual(report.face.expressions[2],{t:.5,blink:0,brow:0,smile:0})
assert.deepEqual(report.face.expressions[3],{t:.75,blink:1,brow:1,smile:1})
assert.deepEqual(report.face.expressions[4],{t:1,blink:0,brow:-1,smile:-1})
assert.equal(report.measurements[5].suggested,'OU')
assert.equal(report.measurements[3].opening,.08)
assert.equal(report.measurements[3].width,.6)
assert.equal(report.measurements[3].widthRatio,1.2)

// Each sample may come from its own crop, scale and roll.
function moved(f,i){
  const angle=i*1.3, a=Math.cos(angle)*(1+i),b=Math.sin(angle)*(1+i)
  const out={...f}
  for(const key of ['eyes','lids','brows','mouth'])
    out[key]=f[key].map(([x,y])=>[x*a-y*b+13,y*a+x*b-78])
  return out
}
const rendered={neutral:moved(neutral,8),frames:frames.map(moved)}
assert.deepEqual(analyze({...rendered,end:2}),report)
const zero={openingRatio:0,widthRatio:0,blink:0,brow:0,smile:0}
assert.deepEqual(analyze({...input,rendered}).comparison.meanAbsolute,zero)
const errors=analyze({...input,rendered:{neutral,frames:frames.map(f=>f.t===.5?frame(.5,55,21):f)}}).comparison
assert.deepEqual(errors.errors[2],{t:.5,...zero,openingRatio:-.1,widthRatio:.1})
assert.equal(errors.meanAbsolute.openingRatio,.014286)

// A label on a narrow custom mask calibrates other samples in the sequence.
const small=frame(2,35,17)
assert.equal(analyze({neutral,frames:[small]}).measurements[0].suggested,'OU')
const custom=analyze({neutral,frames:[small,{...small,t:2.5,shape:'A'}]})
assert.deepEqual(custom.face.poses,[{shape:'A',from:2,to:2.75}])
assert.equal(custom.measurements[0].suggested,'A')
assert.deepEqual(analyze({neutral,frames:[frame(0)]}).face.poses,[{shape:'MBP',from:0,to:.04}])
const wink=analyze({neutral,frames:[{...frame(0),lids:[[15,0],[15,0],[85,-5],[85,5]]}]})
assert.equal(wink.face.expressions[0].blink,.5)
assert.equal(wink.warnings.length,1)

for(const [change,why] of [
  [{frames:[]},/at least one/],[{frames:[frame(1),frame(1)]},/increasing/],
  [{frames:[frame(-1)]},/seconds/],[{end:1.5},/after/],
  [{neutral:{...neutral,eyes:[[2,1],[2,1]]}},/distinct/],
  [{neutral:{...neutral,lids:frames[3].lids}},/open/],
  [{frames:[{...frame(0),shape:'AH'}]},/shape/],
  [{frames:[{...frame(0),brows:[[15,NaN],[85,0]]}]},/brows/],
  [{frames:[frame(0,0)]},/corners/],[{frames:[frame(0,10,-10)]},/upper/],
  [{rendered:{neutral,frames:[frame(1)]}},/match all/],
  [{rendered:{neutral,frames:[frame(.125),...frames.slice(1)]}},/match reference/]
])assert.throws(()=>analyze({...input,...change}),why)
const bounds=[-25,-75,150,180]
assert.deepEqual(fitMaskRig({neutral,bounds}),{mouth:[0,-175],mouthWidth:250,eyes:[175,75],eyeWidth:150,eyeTilt:0})
assert.throws(()=>fitMaskRig({neutral,bounds:[0,0,1,1]}),/outside/)
assert.throws(()=>fitMaskRig({neutral,bounds:[0,0,1,-1]}),/bounds/)
console.log('Face references: landmarks, calibration, pose timing and comparison OK')
