import test from 'node:test'
import assert from 'node:assert/strict'
import {piston} from '../../engine/machine/piston.js'
import {compileDrive} from '../../engine/machine/drive.js'
import {compileCrank} from '../../engine/machine/crank.js'

const motor={resistance:2,inductance:.025,k:.12,inertia:.00015,friction:.001}
const crank={radius:.012,length:.05}
const config={motor,crank,mass:.1,friction:1,load:1,voltage:1.1,hz:2400,steps:2400,every:20}
function near(a,b,tol=1e-11){assert.ok(Math.abs(a-b)<tol,a+' vs '+b)}

test('stroke, power, constant load work and moving inertia agree at every sample',()=>{
  const pose=compileCrank(crank)
  const {frames,final}=piston(config)
  assert.equal(frames.length,121)
  assert.equal(frames.at(-1),final)
  let last=0
  for(const f of frames){
    const p=pose(f.angle,f.omega)
    near(f.position,p.slider[1])
    near(f.velocity,p.velocity)
    near(f.inertia,motor.inertia+config.mass*pose(f.angle,1).velocity**2)
    assert.ok(f.energy.loss>=last)
    last=f.energy.loss
    near(f.energy.stored,(motor.inertia*f.omega**2+config.mass*p.velocity**2+
      motor.inductance*f.current**2)/2)
    near(f.energy.load,config.load*(f.position-frames[0].position))
    near(f.energy.residual,0)
  }
  assert.ok(final.angle>2*Math.PI)
  assert.deepEqual(final,piston({...config,every:47}).final)
})

test('vanishing piston resistance converges to the exact DC motor trajectory',()=>{
  const initial={angle:.03,current:.21,omega:2}
  const exact=compileDrive(motor)(initial,.01,1.1,0)
  function error(hz){
    const f=piston({...config,hz,steps:hz/100,mass:0,friction:0,load:0,initial}).final
    return Math.hypot(f.omega-exact.omega,f.angle-exact.angle,f.current-exact.current)
  }
  const a=error(1200),b=error(2400),c=error(4800)
  assert.ok(b<a*.26&&c<b*.26&&c<.0002)
})

// Independent reference directly integrates angular acceleration with the
// analytical second derivative of the rod height and a classical RK4 step.
function reference(dt,count){
  const {radius:r,length:l}=crank
  const rhs=([a,w,i])=>{
    const z=r*Math.cos(a),d=-r*Math.sin(a),h=Math.sqrt(l*l-d*d)
    const q=d*(1+z/h),dd=-z*(1+z/h)+d*d*(1-z*z/(h*h))/h
    return [w,(motor.k*i-motor.friction*w-q*(config.load+config.friction*q*w+config.mass*dd*w*w))/
      (motor.inertia+config.mass*q*q),(config.voltage-motor.resistance*i-motor.k*w)/motor.inductance]
  }
  let x=[0,0,0]
  for(let n=0;n<count;n++){
    const add=(k,t)=>x.map((v,j)=>v+dt*t*k[j])
    const a=rhs(x),b=rhs(add(a,.5)),c=rhs(add(b,.5)),d=rhs(add(c,1))
    x=x.map((v,j)=>v+dt*(a[j]+2*b[j]+2*c[j]+d[j])/6)
  }
  return x
}

test('loaded nonlinear linkage converges towards independent angular equations',()=>{
  const [a,w,i]=reference(1/19200,19200)
  const error=hz=>{
    const f=piston({...config,hz,steps:hz}).final
    return Math.hypot(a-f.angle,w-f.omega,i-f.current)
  }
  assert.ok(error(2400)<.28*error(1200))
  assert.ok(error(4800)<1e-6)
})

test('a moving piston back-drives the winding and a positive load acts downwards',()=>{
  const initial={angle:Math.PI/2,current:0,omega:0}
  const run=mass=>piston({...config,initial,mass,voltage:0,steps:60}).final
  const f=run(.1)
  assert.ok(f.omega>0&&f.current<0&&f.velocity<0)
  assert.ok(run(1).omega<f.omega)
  assert.ok(f.energy.load<0&&f.energy.input===0&&f.energy.loss>0)
  near(f.energy.stored+f.energy.loss,-f.energy.load)
})

test('dissipation is passive through reversals and zero voltage closes the winding',()=>{
  const initial={angle:-.2,current:1,omega:-11}
  const {frames}=piston({...config,initial,voltage:0,load:0})
  assert.ok(frames.every((f,j)=>!j||f.energy.stored<=frames[j-1].energy.stored))
  const reverse=piston({...config,voltage:[[0,1],[.3,1],[.35,-1]],load:[[0,1],[1,-1]]})
  assert.ok(reverse.final.omega<0)
  near(reverse.final.energy.residual,0)
})

test('strict input, budget, fractional end frame, substeps and sampling warning',()=>{
  const original=structuredClone(config)
  const run=patch=>piston({...config,...patch})
  const coarse=run({steps:24,hz:24,every:23})
  assert.deepEqual(coarse.frames.map(f=>f.tick),[0,23,24])
  assert.ok(coarse.substeps>24&&coarse.warnings.length)
  assert.deepEqual(config,original)
  assert.equal(run({steps:0}).frames.length,1)
  for(const invalid of [{extra:2},{mass:-.01},{mass:NaN},{friction:Infinity},{steps:2.5},{every:0},
    {steps:4100,every:1},{hz:1e7},{crank:{radius:1,length:1}},{motor:{...motor,k:0}},
    {load:[[0,0],[0,2]]},{voltage:null},{motor:{...motor,inductance:1e-12}}])
    assert.throws(()=>run(invalid))
  let invoked=false
  const signal=[[0,1]]
  Object.defineProperty(signal[0],1,{get(){invoked=true;return 0}})
  assert.throws(()=>run({voltage:signal}))
  assert.equal(invoked,false)
})
