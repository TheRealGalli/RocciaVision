import test from 'node:test'
import assert from 'node:assert/strict'
import {simulateMachine, machinePlayback} from '../../engine/machine/simulate.js'
import {compileMachine, realtimeMachine} from '../../engine/machine/runtime.js'
import {compileRotors} from '../../engine/machine/player.js'

const motor = {resistance:1, inductance:1, k:1, inertia:1}
const model = {
  design:{unit:'m',parts:[{name:'wheel',part:1,radius:0.1,at:[0,0,0]}]},
  bindings:[{part:'wheel',shaft:'motor',axis:'z'}]
}

test('Video · un’inversione fra campioni non può cancellare più di mezzo giro', () => {
  // 20 rad/s iniziali, carico 40 N·m, J = 1 kg·m². L’albero si ferma a circa 5 rad e torna.
  const machine = {motor:{...motor,k:0.001},hz:20,load:40,initial:{angle:0,omega:20,current:0}}
  const request = {machine,model,steps:20}
  const {frames} = simulateMachine({...request,detail:'frames'})
  assert.ok(frames[10].motor.angle > Math.PI)
  assert.ok(Math.abs(frames[20].motor.angle) < 0.001)
  const {rotors} = machinePlayback(machine,model)
  const point = new Float32Array([1,0,0,1,1,0,0,0,1,1,1,1])
  const atTurn = compileRotors(point,rotors)(frames[10].shafts)
  assert.ok(atTurn[1] < -0.9)
  // Una traccia valida conserva la rotazione intermedia oppure segnala il sottocampionamento.
  let result
  try { result = simulateMachine({...request,detail:'video',every:20}) }
  catch (error) { return assert.match(error.message,/turn|sampl|every|alias|giro|campion/i) }
  const {times} = result.video.set.motion[0].rigid
  assert.ok(times.length > 2 || result.warnings.length, 'Traccia quasi ferma con soli due estremi e nessun avviso')
})

test('Runtime · spostare lo zero angolare non genera corrente né calore', () => {
  // Regime a vuoto, V = kω = 1 V. I = 0 A e potenza nulla per qualunque origine.
  const run = angle => compileMachine({hz:1e6,motor:{...motor,inductance:1e-6},
    voltage:1,initial:{angle,omega:1,current:0},thermal:{capacity:1,conductance:0,ambient:300}}).step(10)
  const a = run(0), b = run(1e9)
  assert.equal(b.motor.current,0)
  assert.equal(b.motor.omega,1)
  assert.ok(Math.abs(b.energy.input-a.energy.input) < 1e-15,JSON.stringify(b.energy))
  assert.ok(Math.abs(b.temperature-a.temperature) < 1e-12)
})

test('Tempo reale · un freno mai applicato a un passo non lascia avvisi permanenti', () => {
  const update = realtimeMachine({motor,hz:100})
  const unused = update(0.002,{brake:100})
  assert.equal(unused.steps,0)
  const actual = update(0.008)
  const expected = realtimeMachine({motor,hz:100})(0.01)
  assert.deepEqual(actual.state,expected.state)
  assert.deepEqual(actual.warnings,expected.warnings)
})

test('Runtime · un errore della sonda non rende illeggibile lo stato precedente', () => {
  // A corrente nulla il campionatore della bobina restituisce B = 0 anche sul filo.
  const recipe = {motor,hz:100,coil:{center:[0,0,0],axis:[0,1,0],radius:0.1,turns:1},
    probes:[[0.1,0,0]]}
  let machine
  try { machine = compileMachine(recipe) }
  catch (error) { return assert.match(error.message,/coil|probe|sonda/i) }
  const previous = machine.snapshot()
  assert.throws(()=>machine.step(1,{voltage:1}),/coil|probe|sonda/i)
  assert.deepEqual(machine.snapshot(),previous)
})

test('Player · una normale fuori scala va respinta prima di produrre Infinity in Float32', () => {
  const {rotors} = machinePlayback({motor},model)
  const cloud = new Float32Array([1,0,0,1,3e38,3e38,0,0,1,1,1,1])
  assert.ok(cloud.every(Number.isFinite))
  const shafts = [{id:'motor',angle:Math.PI/4,omega:0}]
  let result
  try { result = compileRotors(cloud,rotors)(shafts) }
  catch (error) { return assert.match(error.message,/normal|overflow|rotor|cloud|finite/i) }
  assert.ok(result.every(Number.isFinite),`Normale restituita: ${result.slice(4,7)}`)
})
