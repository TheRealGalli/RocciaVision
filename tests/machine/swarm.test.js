import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceParticle, advanceSwarm } from '../../engine/machine/swarm.js'

const base = {id:'p', position:[1,0,0], velocity:[0,-4,0], mass:1, charge:2}
const zero = [0,0,0]
const vacuum = () => ({E:zero, B:zero})
const near = (x,y,tol=1e-11) => assert.ok(Math.abs(x-y) <= tol, `${x} ≠ ${y} ± ${tol}`)

test('orbita nel piano XY: verso di Lorentz, raggio e convergenza al secondo ordine', () => {
  const field = () => ({E:zero, B:[0,0,2]})
  function orbit(n) {
    const dt = 2*Math.PI / (4*n)
    let p = base
    for (let i = 1; i <= n; i++) {
      p = advanceParticle(p, dt, field)
      near(Math.hypot(...p.position), 1)
      if (i === n/4) near(p.position[1], -1, 1e-5)
    }
    return Math.hypot(p.position[0]-1, p.position[1])
  }
  const coarse = orbit(64), fine = orbit(128)
  near(coarse / fine, 4, .01)
  assert.ok(fine < .0013)
  assert.ok(advanceParticle({...base, charge:-2}, .01, field).velocity[0] > 0)
})

test('B obliquo variabile non compie lavoro, anche con rotazioni molto grandi', () => {
  let p = {...base, velocity:[3,4,-2], mass:2}
  const energy = p => p.mass * Math.hypot(...p.velocity)**2 / 2
  const initial = energy(p)
  const field = ([x,y,z]) => ({E:zero, B:[1+y, 3-z, 2+x]})
  for (let i=0; i<512; i++) p = advanceParticle(p,.005,field)
  near(energy(p), initial)
  const large = advanceParticle(p, 1, () => ({E:zero, B:[1e200,0,-1e200]}))
  near(energy(large), initial)
})

test('campo al punto medio, accelerazione elettrica e gravità in unità SI', () => {
  const p = {...base, mass:2, charge:-4, velocity:[2,3,4]}
  let calls = 0
  const result = advanceParticle(p,.5,position => {
    calls++
    assert.deepEqual(position, [1.5,.75,1])
    position.fill(0)
    return {E:[1,0,-2], B:zero}
  }, [0,-10,0])
  assert.equal(calls, 1)
  assert.deepEqual(result, {...p, position:[1.75,.25,2.5], velocity:[1,-2,6]})
  const neutral = advanceParticle({...p,charge:0},.5,() => ({E:[3,2,1],B:[2,3,4]}),[0,-10,0])
  assert.deepEqual(neutral.position,[2,.25,2])
  assert.deepEqual(neutral.velocity,[2,-2,4])
})

test('campi incrociati e gravità in equilibrio, nessuna deriva spuria', () => {
  // v × B = [-8,0,0], q/m = 2, E = [8,5,0], g = [0,-10,0].
  const fields = () => ({E:[8,5,0], B:[0,0,2]})
  const out = advanceParticle(base,.25,fields,[0,-10,0])
  assert.deepEqual(out.velocity, base.velocity)
  assert.deepEqual(out.position, [1,-1,0])
})

test('sciame deterministico e indipendente, una valutazione per particella', t => {
  const input = Array.from({length:512}, (_,i) => ({...base, id:String(i), charge:i%3-1}))
  const copy = structuredClone(input)
  let calls = 0
  const field = () => { calls++; return {E:zero, B:[0,0,2]} }
  const start = performance.now()
  const result = advanceSwarm(input,.01,field)
  t.diagnostic(`512 particelle, un passo CPU in ${(performance.now()-start).toFixed(2)} ms`)
  assert.equal(calls, input.length)
  assert.deepEqual(result, advanceSwarm(input,.01,field))
  assert.deepEqual(result, input.map(p => advanceParticle(p,.01,field)))
  assert.deepEqual(input, copy)
  assert.notEqual(result[0].position, input[0].position)
  assert.notEqual(result[0].velocity, input[0].velocity)
  assert.deepEqual(advanceSwarm([],.01,field), [])
})

test('rifiuta dati estranei, valori non finiti, buchi e accessori senza invocarli', () => {
  for (const patch of [{mass:0},{mass:-1},{mass:Infinity},{charge:NaN},{id:4},{id:' '},
    {velocity:[1,,0]}, {position:[1,2,'3']}, {position:[1,2,3,4]}, {extra:true}]) {
    assert.throws(() => advanceParticle({...base,...patch},.01,vacuum), /swarm/)
  }
  const invalid = {...base, get charge() { assert.fail('getter eseguito') }}
  assert.throws(() => advanceSwarm([base,invalid],1,() => assert.fail('campionamento anticipato')), /particle/)
  assert.throws(() => advanceSwarm(Array(1),1,vacuum), /dense/)
  assert.throws(() => advanceSwarm(Array(100001),1,vacuum), /100000/)
  for (const dt of [0,-1,Infinity,NaN,'1']) assert.throws(() => advanceParticle(base,dt,vacuum), /dt/)
  assert.throws(() => advanceParticle(base,1,null), /sample/)
  assert.throws(() => advanceParticle(base,1,vacuum,[0,0,NaN]), /gravity/)
  assert.throws(() => advanceParticle(base,1,() => ({E:zero})), /sample/)
  assert.throws(() => advanceParticle(base,1,() => ({E:zero,B:[Infinity,1,2]})), /B /)
  assert.throws(() => advanceParticle(base,Number.MAX_VALUE,vacuum), /midpoint/)
})

test('Boris conserva gli impulsi finiti con rapporti e mezzi passi fuori scala', () => {
  for (const [charge,mass,dt,field] of [
    [1e-200,1e200,1e200,1e200], // q/m underflows
    [1e200,1e-200,1e-200,1e-200], // q/m overflows
    [1e-200,1,1e-130,1e300], // qh/m underflows
    [1e200,1,1e130,1e-300], // qh/m overflows
    [1e-320,1,1e300,1e20] // subnormal q
  ]) {
    const p = {...base, position:zero, velocity:zero, charge, mass}
    const expected = (charge * field) * (dt / mass)
    const out = advanceParticle(p,dt,() => ({E:[field,0,0], B:zero}))
    near(out.velocity[0]/expected,1)
    near(out.position[0]/dt/expected,.5)
    const mag = advanceParticle({...p,velocity:[1,0,0]},dt,() => ({E:zero,B:[0,0,field]}))
    const t = expected / 2
    near(mag.velocity[0], (1-t*t)/(1+t*t))
    near(mag.velocity[1]/(-expected/(1+t*t)),1)
  }
})

test('campo nullo o rotazione magnetica limite con q/m fuori scala', () => {
  const p = {...base,charge:-1e250,mass:1e-250,velocity:[1,2,3]}
  assert.deepEqual(advanceParticle(p,1,vacuum).velocity,p.velocity)
  const out = advanceParticle(p,1,() => ({E:zero,B:[0,0,1]}))
  assert.deepEqual(out.velocity,[-1,-2,3])
})
