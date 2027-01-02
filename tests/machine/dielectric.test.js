import {test} from 'node:test'
import assert from 'node:assert/strict'
import {dielectric} from '../../engine/machine/dielectric.js'

const eps = 8.8541878188e-12
function sample(shape = [5,4,3]) {
  const count = shape.reduce((a,b) => a*b)
  return {shape, dx:.01, epsilonR:Array(count).fill(2), charge:Array(count).fill(0), fixed:[[0,0],[count-1,10]]}
}
function near(a, b, tol) {
  assert.ok(Math.abs(a-b) <= tol, a + ' expected ' + b + ' ± ' + tol)
}

test('planar electrodes give linear V, E and exact discrete capacitance on each axis', () => {
  for (const axis of [0,1,2]) {
    const s = sample()
    const stride = [1,5,20][axis], n = s.shape[axis], length = (n-1)*s.dx
    const cap = eps * 2 * (60/n) * s.dx**2 / length
    s.fixed = []
    const cell = i => Math.floor(i/stride)%n
    for (let i=0; i<60; i++) {
      if (cell(i) === 0) s.fixed.push([i,8])
      if (cell(i) === n-1) s.fixed.push([i,-2])
    }
    const a = dielectric(s)
    for (let i=0; i<60; i++) {
      near(a.volts[i], 8-10*cell(i)/(n-1), 1e-8)
      for (let k=0;k<3;k++) near(a.E[i][k], k===axis ? 10/length : 0, 1e-6)
    }
    near(a.electrodes.reduce((sum,[i,q]) => sum+(cell(i)===0 ? q : 0),0), cap*10, 1e-9*cap)
    near(a.energy, .5*cap*100, cap*1e-9)
    near(a.chargeBalance,0,1e-9*cap)
    assert.ok(a.relativeResidual < 1e-9)
  }
})

test('normal displacement is continuous at a dielectric interface, with two capacitors in series', () => {
  const s = sample([6,1,1])
  s.epsilonR = [1,1,1,4,4,4]
  const a = dielectric(s)
  const cap = eps*s.dx / (2.5/1 + 2.5/4)
  for(const [i,v] of [0,3.2,6.4,8.4,9.2,10].entries()){
    near(a.volts[i],v,1e-11)
    near(a.E[i][0]*s.epsilonR[i],-320,1e-9)
    assert.equal(a.E[i][1],0)
    assert.equal(a.E[i][2],0)
  }
  near(a.electrodes[1][1],10*cap,cap*1e-10)
  near(a.energy,50*cap,cap*1e-10)
})

test('an isolated line with charge has an exact parabolic potential and conserved source work', () => {
  const s = sample([15,1,1])
  s.fixed = [[0,0],[14,0]]
  s.charge.fill(2*eps*s.dx)
  const a = dielectric(s)
  for (let i=0; i<15; i++) near(a.volts[i],i*(14-i)/2,1e-10)
  near(a.energy, .5*a.volts.reduce((z,x,i)=>z+x*s.charge[i],0),1e-20)
  for (const [,q] of a.electrodes) near(q,-15*eps*s.dx,1e-21)
  near(a.chargeBalance,0,1e-21)
})

test('interior electrode, arbitrary 3D charge, gauge shift, and global energy balance', () => {
  const s = sample()
  s.fixed.push([27,3.2])
  s.charge[18] = 2e-13
  s.charge[29] = -1e-13
  s.epsilonR = s.epsilonR.map((_,i)=>1+i%7)
  const copy = structuredClone(s)
  const a = dielectric(s)
  assert.deepEqual(copy,s)
  assert.deepEqual(a,dielectric(s))
  for (const [i,v] of s.fixed) assert.equal(a.volts[i],v)
  assert.ok(a.relativeResidual<=1e-9 && a.residual<1e-20)
  near(a.chargeBalance,0,1e-20)
  const work = s.charge.reduce((sum,q,i)=>sum+a.volts[i]*q,0)
    + a.electrodes.reduce((sum,[i,q])=>sum+a.volts[i]*q,0)
  near(work,2*a.energy,1e-18)
  const b = dielectric({...s,fixed:s.fixed.map(([i,v])=>[i,v+150])})
  near(b.energy,a.energy,1e-19)
  a.E.forEach((v,i)=>v.forEach((c,j)=>near(c,b.E[i][j],1e-6)))
})

test('constant potential, all-pinned and single-cell grids need no iterations', () => {
  const a = dielectric({...sample([1,1,1]),fixed:[[0,1]],charge:[3e-15]})
  assert.deepEqual(a.electrodes,[[0,-3e-15]])
  assert.deepEqual(a.E,[[0,0,0]])
  assert.equal(a.energy,0)
  const b = dielectric({...sample(),fixed:[[0,12.3]]})
  assert.equal(b.iterations,0)
  assert.ok(b.volts.every(v=>v===12.3))
  const c = dielectric(sample([2,1,1]))
  assert.equal(c.iterations,0)
  near(c.energy,100*eps*.01,1e-23)
})

test('protect data boundaries, scale limits, solver budget and offsets beyond Float64 precision', () => {
  const s = sample()
  const withGetter = [...s.charge]
  Object.defineProperty(withGetter, 3, {get(){assert.fail('read accessor')}})
  for (const p of [{dx:0},{dx:NaN},{charge:withGetter},{charge:s.charge.slice(1)},
    {epsilonR:s.epsilonR.with(1,-1)},{epsilonR:s.epsilonR.with(2,Infinity)},
    {fixed:[]},{fixed:[[9,8],[9,9]]},{fixed:[[60,0]]},{fixed:[[-1,4]]},
    {fixed:[[0,NaN]]},{fixed:[[0,1,2]]},{shape:[256,256,2]},
    {shape:[1,1,0]},{shape:[1.5,2,20]},{extra:1}]){
    assert.throws(()=>dielectric({...s,...p}),/dielectric/)
  }
  assert.throws(()=>dielectric({...sample([2,1,1]),fixed:[[0,1e12]],charge:[0,1e-25]}),/precision/)
})
