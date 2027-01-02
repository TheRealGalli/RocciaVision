import test from 'node:test'
import assert from 'node:assert/strict'
import {advanceSwarm} from '../../engine/machine/swarm.js'
import {uniformStepper} from '../../engine/machine/uniform.js'

const zero = [0,0,0]
const vacuum = {E:zero,B:zero}
const field = {E:[3,-1,2], B:[-.75,2,.25]}
const gravity = [0,-9.81,0]
const particle = (i=0) => ({
  id:'p'+i, position:[i*.01,2,-1], velocity:[.5,-.4,i*.005],
  mass:(i%4 + 1)*.01, charge:i%3 - 1
})
const batch = n => Array.from({length:n}, (_,i) => particle(i))

function reference(input, dt, fields, g, steps) {
  let state = input
  for (let i=0; i<steps; i++) state = advanceSwarm(state, dt, () => fields, g)
  return state
}

test('Boris coincide passo per passo con campi incrociati, gravità e specie miste', () => {
  const input = batch(24)
  for (const dt of [.001,.03]) {
    const next = uniformStepper(input,dt,field,gravity)
    let expected = input
    for (const n of [0,1,7,0,24]) {
      expected = reference(expected,dt,field,gravity,n)
      assert.deepEqual(next(n),expected)
    }
    assert.deepEqual(next(0),uniformStepper(input,dt,field,gravity)(32))
  }
})

test('stato cumulativo isolato dagli input e dalle copie restituite', () => {
  const input = batch(4), original = structuredClone(input)
  const fields = structuredClone(field), g = gravity.slice()
  const next = uniformStepper(input,.01,fields,g)
  assert.deepEqual(input,original)
  input[0].velocity.fill(100)
  input[1].position.fill(100)
  input[2].id = 'altro'
  fields.E.fill(0)
  fields.B.fill(0)
  g.fill(0)
  const copy = next(0)
  assert.deepEqual(copy,original)
  copy[2].mass = 100
  copy[3].position.fill(400)
  const first = next(1)
  first[0].velocity.fill(400)
  assert.deepEqual(next(9),reference(original,.01,field,gravity,10))
  assert.deepEqual(uniformStepper([],1,vacuum)(10),[])
})

test('campo magnetico intenso e rapporti q/m estremi con impulso rappresentabile', () => {
  const p = {...particle(),position:zero,velocity:zero}
  for (const [charge,mass,dt,value] of [
    [1e-200,1e200,1e200,1e200],
    [-1e200,1e-200,1e-200,1e-200],
    [1e200,1,1e130,1e-300]
  ]) {
    const inputs = [{...p,charge,mass}, {...p,id:'neutra',charge:0}]
    const fields = {E:[value,0,0], B:[0,value,0]}
    const next = uniformStepper(inputs,dt,fields)
    assert.deepEqual(next(3),reference(inputs,dt,fields,zero,3))
  }
  const inputs = batch(6)
  const strong = {E:zero,B:[1e308,0,1e308]}
  assert.deepEqual(uniformStepper(inputs,1,strong)(4),reference(inputs,1,strong,zero,4))
})

test('passo respinto senza modifiche parziali, anche quando fallisce la seconda particella', () => {
  const input = [particle(), {...particle(1),velocity:[1e308,0,0]}]
  const next = uniformStepper(input,1,vacuum)
  assert.throws(() => next(2), /non-finite/)
  assert.deepEqual(next(0),input)
  assert.deepEqual(next(1),reference(input,1,vacuum,zero,1))
  assert.throws(() => uniformStepper([particle()],1,{E:[1e308,0,0],B:zero}), /finite/)
  assert.throws(() => uniformStepper(input,Number.MIN_VALUE,vacuum), /dt/)
})

test('dati JSON, campi costanti e limiti di lavoro verificati prima del passo', () => {
  const input = batch(4), next = uniformStepper(input,.01,field)
  for (const n of [-1, .2, '1', null, undefined, Infinity, NaN, 1_000_001])
    assert.throws(() => next(n), /steps/)
  assert.deepEqual(next(0),input)
  assert.throws(() => uniformStepper(input,0,field), /dt/)
  assert.throws(() => uniformStepper(input,1,{...field,extra:0}), /JSON/)
  assert.throws(() => uniformStepper([],1,{E:zero,B:[0,0,Infinity]}), /finite/)
  assert.throws(() => uniformStepper(input,1,{get E(){assert.fail('getter')},B:zero}), /JSON/)
  assert.throws(() => uniformStepper(input,1,field,[0,,0]), /gravity/)
  assert.throws(() => uniformStepper([{...particle(),mass:0}],1,field), /mass/)
  assert.throws(() => uniformStepper(batch(32),1,vacuum)(600000), /steps/)
})

test('misura CPU breve con 4096 particelle e coefficienti riutilizzati', t => {
  const input = batch(4096), dt = .001
  const next = uniformStepper(input,dt,field,gravity)
  const start = performance.now()
  const expected = reference(input,dt,field,gravity,1)
  const baseline = performance.now() - start
  assert.deepEqual(next(1),expected)
  const before = performance.now()
  const result = next(64)
  const elapsed = performance.now() - before
  assert.equal(result.length,4096)
  assert.deepEqual(result[4095],reference([expected[4095]],dt,field,gravity,64)[0])
  t.diagnostic('4096 particelle, advanceSwarm 1 passo ' + baseline.toFixed(2) +
    ' ms, uniformStepper 64 passi ' + elapsed.toFixed(2) + ' ms, inizializzazione esclusa')
})
