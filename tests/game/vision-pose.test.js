import test from 'node:test'
import assert from 'node:assert/strict'
import {fn} from '../../engine/formula.js'
import {NR} from '../../engine/core/gpu.js'
import {compileParticleMotion,motionRows,writeParticleMotion} from '../../engine/core/particle-motion.js'
import {prepareVision} from '../../engine/game/vision.js'
import {createWorld} from '../../engine/game/world.js'

const dt=1/120,metresPerUnit=.00002,from=4.25,duration=1.5
const source='assets/check.rvp'
const boxes=[{min:[-20,-1,-20],max:[20,0,20]}]
const motion=[
  {firstPart:7,name:'tip',parent:'arm',pivot:[40,30,10],rotate:[0,0,'-35*p'],
    shift:['18*t','7-2*T',-3],scale:['1+0.25*p','0.8+0.1*t','1.2-0.04*T']},
  {firstPart:2,lastPart:5,name:'arm',pivot:[0,80,0],rotate:['15*t',0,0],
    shift:[4,0,'10*T'],scale:1.1}
]
const actors=[
  {key:'shared',position:[-2,0,-5],yaw:.64,parts:[{id:7,anchor:[110,35,25],radius:2}]},
  {key:'shared',position:[2,0,-4],yaw:-1.19,parts:[{id:7,anchor:[-50,90,-40],radius:4}]}
]
function vector(actual,expected,eps=1e-5){
  assert.equal(actual.length,expected.length)
  for(let i=0;i<actual.length;i++)assert.ok(Math.abs(actual[i]-expected[i])<eps,
    'component '+i+' was '+actual[i]+', expected '+expected[i])
}

// An independent point calculation in rest coordinates, followed by body
// yaw and metric translation. The two joints turn about different axes.
function tipInMetres(actor,t){
  const [x,y,z]=actor.parts[0].anchor,p=t/duration,T=from+t
  const u=(x-40)*(1+.25*p),v=(y-30)*(.8+.1*t)
  const a=-35*p*Math.PI/180,b=15*t*Math.PI/180
  const X=40+u*Math.cos(a)-v*Math.sin(a)+18*t
  const Y=30+u*Math.sin(a)+v*Math.cos(a)+7-2*T-80
  const Z=10+(z-10)*(1.2-.04*T)-3
  const rx=4+1.1*X,ry=80+1.1*(Y*Math.cos(b)-Z*Math.sin(b))
  const rz=10*T+1.1*(Y*Math.sin(b)+Z*Math.cos(b))
  const c=Math.cos(actor.yaw),s=Math.sin(actor.yaw)
  return [actor.position[0]+metresPerUnit*(c*rx-s*rz),.9+metresPerUnit*ry,
    actor.position[2]+metresPerUnit*(s*rx+c*rz)]
}

// Compare the entire sorted transform table with the native video writer.
const joints=compileParticleMotion(motion),rows=new Array(motionRows(joints.length))
function nativePose(rig,t){
  writeParticleMotion(rows,34,joints,x=>typeof x==='string'?
    fn(x,['t','T','p'])(t,from+t,t/duration):x)
  const start=rows[NR][1]
  for(let i=0;i<joints.length;i++){
    const r=start+4*i
    vector(rig.ranges.subarray(2*i,2*i+2),rows[r].slice(0,2))
    vector(rig.matrices.subarray(12*i,12*i+12),rows.slice(r+1,r+4).flat())
  }
}

function scene(shared={shot:{source,from,set:{motion}},metresPerUnit,duration}){
  const config=structuredClone({models:{shared},boxes,actors,poseInterpolation:true})
  return createWorld(prepareVision(config))
}

test('a shared Vision shot drives two actors at 120 Hz with local t, absolute T and normalized p',()=>{
  const w=scene(),[a,b]=w.actors.slice(1)
  assert.notEqual(a.rig.matrices,b.rig.matrices)
  for(let tick=0;tick<=192;tick++){
    if(tick)w.advance(dt)
    const t=Math.min(tick*dt,duration)
    for(const [i,actor] of [a,b].entries()){
      assert.equal(actor.scale,metresPerUnit)
      nativePose(actor.rig,t)
      vector(actor.parts[0].center,tipInMetres(actors[i],t),1e-9)
    }
  }
})

test('interpolated Vision poses do not change the current physical samples or the final hold',()=>{
  const w=scene(),a=w.actors[1]
  for(let tick=1;tick<=181;tick++){
    w.advance(dt)
    if(![1,73,180,181].includes(tick))continue
    const current=a.rig.matrices.slice(),center=a.parts[0].center.slice()
    // Linear channels and a single rotation axis per joint give an exact
    // reference for local interpolation before composing the hierarchy.
    for(const alpha of [.75,0,1,.25,.5]){
      const t=Math.min((tick-1+alpha)*dt,duration)
      for(const v of w.frame(alpha).instances)nativePose(v.rig,t)
      assert.equal(w.instances.length,2)
      assert.deepEqual(a.rig.matrices,current)
      assert.deepEqual(a.parts[0].center,center)
    }
  }
})

test('at freezes the exact local instant between ticks, including nonlinear motion and unnamed pivots',()=>{
  const at=.23
  const shot={source,from,set:{motion:[{firstPart:7,pivot:[1,2,3],rotate:[0,0,'60*p'],
    shift:['20*sin(5*t)',0,'T']}]}}
  const w=scene({shot,metresPerUnit,duration:1,at})
  const a=w.actors[1],angle=60*at*Math.PI/180
  const expected=[1+100*Math.cos(angle)+20*Math.sin(5*at),2+100*Math.sin(angle),3+from+at]
  for(let n=0;n<21;n++){
    if(n)w.advance(8*dt)
    w.frame(n%3*.5)
    vector(a.rig.point(7,[101,2,3]),expected)
    vector(a.visual.rig.point(7,[101,2,3]),expected)
  }
})
