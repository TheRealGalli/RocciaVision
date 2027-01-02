import test from 'node:test'
import assert from 'node:assert/strict'
import {heat} from '../../engine/machine/heat.js'
import {compileThermal} from '../../engine/machine/thermal.js'

const eq=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol, a+' vs '+b)
const run=(nodes,patch={})=>heat({nodes,ambient:300,hz:5,steps:300,every:10,...patch})
const node={capacity:5,initial:300,area:.01,convection:5,emissivity:.8,resistance:2,alpha:.004,current:2}
const sink={capacity:10,initial:300,area:.02,convection:10,emissivity:.7}

test('two heated components, signed losses and energy balance at every reported time',()=>{
  const input={nodes:[node,sink],links:[[0,1,.5]],ambient:300,hz:5,steps:301,every:10}
  const before=structuredClone(input)
  const {final,frames,warnings}=heat(input)
  assert.deepEqual(input,before)
  assert.equal(final.time,60.2)
  assert.equal(frames.length,32)
  assert.equal(frames.at(-2).time,60)
  assert.deepEqual(final,frames.at(-1))
  assert.deepEqual(warnings,[])
  assert.deepEqual(frames[0].joulePower,[8,0])
  for (const f of frames.slice(1)) {
    const [a,b]=f.temperature
    const e=f.energy
    assert.ok(a>b&&b>300)
    assert.ok(e.joule>f.time*8&&e.convection>0&&e.radiation>0)
    eq(e.stored,5*(a-300)+10*(b-300))
    eq(e.residual,0,1e-9)
    eq(f.resistance[0],2*(1+.004*(a-300)))
    eq(f.joulePower[0],4*f.resistance[0])
  }
  assert.deepEqual(run([node,sink],{steps:301,every:101,links:[[1,0,.5]]}).final,final)
  assert.deepEqual(JSON.parse(JSON.stringify(final)),final)
})

test('an isolated network equilibrates at the capacity-weighted mean even at coarse resolution',()=>{
  const nodes=[{capacity:5,initial:200},{capacity:10,initial:500},{capacity:15,initial:300}]
  const {frames,final,warnings}=run(nodes,{links:[[0,1,1e4],[1,2,1e4]],hz:1,steps:5,every:1})
  for (const f of frames) {
    eq(f.energy.stored,0,1e-8)
    assert.ok(f.temperature.every(t=>t>=200&&t<=500))
  }
  for(const t of final.temperature)eq(t,350,1e-9)
  assert.match(warnings.join(' '),/transient/)
  assert.doesNotMatch(warnings.join(' '),/roundoff/)
})

test('convection agrees with analytic single-node Newton cooling under timestep refinement',()=>{
  const sample={capacity:10,area:1,convection:5,power:20,initial:400}
  const exact=compileThermal({capacity:10,conductance:5,ambient:300})(400,20,2)
  const error=hz=>Math.abs(run([sample],{hz,steps:hz*2}).final.temperature[0]-exact)
  assert.ok(error(200)<error(100)*.51)
  assert.ok(error(1000)<.01)
})

test('radiative equilibrium, incoming radiation and fourth-power backward Euler losses',()=>{
  const sigma=5.6703744191844314e-8, area=.4, emissivity=.57, initial=350
  const p={capacity:3,initial,emissivity,area}
  const one=run([p],{steps:1,hz:2}).final
  eq(one.energy.radiation,area*emissivity*sigma*(one.temperature[0]**4-300**4)/2)
  eq(one.energy.stored,-one.energy.radiation)
  const power=area*emissivity*sigma*(initial**4-300**4)
  eq(run([{...p,power}]).final.temperature[0],initial)
  const cold=run([{...p,initial:0}],{steps:1,hz:.001}).final
  assert.ok(cold.temperature[0]>290&&cold.temperature[0]<300)
  assert.ok(cold.energy.radiation<0)
  eq(cold.energy.residual,0,1e-8)
})

test('resistance reference and growing Joule heating agree with the exact continuous solution',()=>{
  const p={capacity:4,resistance:2,reference:290,initial:300,alpha:.004,current:-2}
  const exact=300+1.04*Math.expm1(.008*10)/.004
  const {final}=run([p],{hz:200,steps:2000})
  eq(final.temperature[0],exact,.001)
  eq(final.energy.joule,final.energy.stored,1e-9)
  eq(final.joulePower[0],8*(1+.004*(final.temperature[0]-290)))
  assert.throws(()=>run([p],{hz:.001,steps:1}),/Joule/)
  assert.throws(()=>run([{...p,alpha:-.01,current:0,power:50}]),/resistance/)
})

test('deterministic signals and zero-duration snapshots',()=>{
  const p={capacity:2,resistance:2,current:[[0,0],[1,2]],power:[[0,1],[1,3]]}
  const {final}=run([p],{hz:2,steps:2})
  eq(final.energy.external,2)
  eq(final.energy.joule,2.5)
  eq(final.temperature[0],302.25)
  eq(final.joulePower[0],8)
  const start=run([p],{steps:0})
  assert.equal(start.frames.length,1)
  eq(start.final.time,0)
  assert.throws(()=>run([{...p,current:[[1,1],[1,2]]}]),/increasing/)
})

test('invalid SI, malformed JSON, command budgets and out-of-model temperatures fail explicitly',()=>{
  let called=false
  for(const bad of [{...node,capacity:0},{...node,area:0},{...node,convection:-1},{...node,emissivity:1.1},
    {capacity:1,current:2},{...node,current:null},{...node,power:NaN},{...node,initial:-1},
    {...node,get initial(){called=true}},{...node,extra:0},{...node,resistance:0},{...node,alpha:undefined},
    {...node,current:[[0,1],,[2,3]]},Object.create(node)])assert.throws(()=>run([bad]))
  assert.equal(called,false)
  for(const links of [[[0,1,0]],[[1,1,3]],[[1,3,2]],[[0,1,1],[1,0,1]]])
    assert.throws(()=>run([node,sink,sink],{links}))
  for(const patch of [{hz:0},{every:0},{steps:2.5},{steps:100001},{ambient:Infinity},
    {steps:4100,every:1},{nodes:Array(33).fill(node)},{nodes:[]},{links:null}])
    assert.throws(()=>run([node],patch))
  assert.throws(()=>run([{capacity:1,power:-500}],{hz:1,steps:1}),/temperature/)
})

test('two-node insulated transient matches exact exponential transfer under refinement',()=>{
  const parts=[{capacity:5,initial:200},{capacity:10,initial:500}]
  // 400 K is the capacity-weighted equilibrium. The initial difference is 300 K.
  const hotMean=400
  const target=hotMean-200*Math.exp(-.3)
  const error=hz=>{
    const {final,warnings}=run(parts,{hz,steps:hz,links:[[0,1,1]]})
    assert.deepEqual(warnings,[])
    eq(final.energy.stored,0,1e-8)
    return Math.abs(final.temperature[0]-target)
  }
  assert.ok(error(200)<error(100)*.51)
})
