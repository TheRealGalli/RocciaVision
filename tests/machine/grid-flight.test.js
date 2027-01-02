import test from 'node:test'
import assert from 'node:assert/strict'
import {gridFlight} from '../../engine/machine/grid-flight.js'
import {advanceParticle} from '../../engine/machine/swarm.js'

const zero=()=>[0,0,0]
const particle={id:'p',mass:1,charge:1,position:[1,1,1],velocity:[0,0,0]}
function grid(shape=[5,4,3],dx=1,e=zero,b=zero) {
  const [nx,ny,nz]=shape
  const field=f=>Array.from({length:nx*ny*nz},(_,i)=>
    f(dx*(i%nx),dx*(Math.floor(i/nx)%ny),dx*Math.floor(i/(nx*ny))))
  return {shape,dx,E:field(e),B:field(b),particles:[particle],hz:100,steps:100}
}
function near(actual,expected,tol=2e-12) {
  expected.forEach((v,i)=>assert.ok(Math.abs(v-actual[i])<tol,actual[i]+' vs '+v))
}

test('electric drift, gravity and charge sign give the exact quadratic trajectory',()=>{
  const config=grid(undefined,1,()=>[1,0,0])
  config.gravity=[0,-.8,0]
  config.particles.push({...particle,id:'negative',charge:-1})
  config.every=13
  const original=structuredClone(config)
  const {frames,final,warnings}=gridFlight(config)
  assert.deepEqual(frames.map(f=>f.tick),[0,13,26,39,52,65,78,91,100])
  assert.deepEqual(final,frames.at(-1))
  assert.deepEqual(warnings,[])
  for (const {time:t,particles} of frames) {
    for (const p of particles) {
      near(p.position,[1+.5*p.charge*t*t,1-.4*t*t,1])
      near(p.velocity,[p.charge*t,-.8*t,0])
    }
  }
  frames[0].particles[0].velocity[1]=100
  assert.deepEqual(config,original)
})

test('X-fastest trilinear interpolation agrees with direct field evaluation at the Boris midpoint',()=>{
  const e=(x,y,z)=>[x*y*z+x+.1,(1-y)*z+x*y,2*x*y+3*y*z+4*x*z]
  const b=(x,y,z)=>[x*z+.2,2*y*z,2*x+y*z+x*y*z]
  const recipe=grid([5,4,3],.3,e,b)
  const p={...particle,position:[.77,.35,.21],velocity:[.16,.22,-.13]}
  const {final}=gridFlight({...recipe,particles:[p],steps:12})
  let expected=p
  for (let i=0;i<12;i++)
    expected=advanceParticle(expected,.01,r=>({E:e(...r),B:b(...r)}))
  near(final.particles[0].position,expected.position)
  near(final.particles[0].velocity,expected.velocity)
})

test('magnetic circle converges quadratically, preserves speed and reports under-resolution',()=>{
  const recipe=grid([5,5,1],.5,zero,()=>[0,0,2])
  const p={...particle,position:[1,1,0],velocity:[1,0,0]}
  function error(hz) {
    const {final,warnings}=gridFlight({...recipe,particles:[p],hz,steps:hz})
    const {position,velocity}=final.particles[0]
    near([Math.hypot(...velocity)],[1])
    assert.equal(warnings.length,hz===10?1:0)
    return Math.hypot(position[0]-1-Math.sin(2)/2,position[1]-1-(Math.cos(2)-1)/2)
  }
  assert.ok(error(10)>3.9*error(20))
})

test('boundary corners, singleton dimensions, zero steps and coarse drift',()=>{
  const cfg=grid([4,1,1],.25,(x)=>[-x,0,0])
  const p={...particle,position:[.75,0,0]}
  const run=o=>gridFlight({...cfg,particles:[p],...o})
  assert.deepEqual(run({steps:0}).frames,[{tick:0,time:0,particles:[p]}])
  near(run({steps:1}).final.particles[0].velocity,[-.0075,0,0])
  assert.match(run({hz:1,steps:1}).warnings.join(' '),/cell/)
  const edge={...particle,position:[0,0,0]}
  assert.deepEqual(run({particles:[edge]}).final.particles,[edge])
})

test('rejects escaping paths at initial point, half drift, or any unsaved endpoint',()=>{
  const cfg=grid()
  function run(x,v) {
    return gridFlight({...cfg,particles:[{...particle,position:[x,1,1],velocity:[v,0,0]}],
      hz:1,steps:10,every:10})
  }
  assert.throws(()=>run(-.1,1),/p outside grid on X at step 0 .*start/)
  assert.throws(()=>run(3.75,1),/step 1 .*midpoint/)
  assert.throws(()=>run(2.4,1),/step 2 .*end/)
})

test('rejects malformed or oversized input before sampling, including unused grid data',()=>{
  const cfg=grid()
  const run=patch=>gridFlight({...cfg,...patch})
  const badE=structuredClone(cfg.E)
  badE[0][1]=Infinity
  const invalid=[{E:badE},{shape:[5,4,0]},{shape:[64,64,64]},{dx:0},{dw:2},
    {B:new Array(60)},{B:cfg.B.slice(0,-1)},{particles:[particle,particle]},
    {particles:[{...particle,mass:0}],steps:0},{steps:5000},{every:0},{hz:Infinity},
    {steps:100000,every:1000,particles:Array.from({length:6},(_,id)=>({...particle,id:String(id)}))}]
  for (const patch of invalid) assert.throws(()=>run(patch),/gridFlight/)
  assert.throws(()=>gridFlight({...cfg,get E(){assert.fail('accessor executed')}}),/JSON/)
})
