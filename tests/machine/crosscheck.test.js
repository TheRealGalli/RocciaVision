import test from 'node:test'
import assert from 'node:assert/strict'
import {compileClock} from '../../engine/machine/clock.js'
import {compileDrive} from '../../engine/machine/drive.js'
import {compileThermal} from '../../engine/machine/thermal.js'
import {compileSignal, envelopeSignal} from '../../engine/machine/controls.js'
import {compileField} from '../../engine/machine/fields.js'
import {advanceParticle} from '../../engine/machine/swarm.js'
import {particleTrails} from '../../engine/machine/trails.js'
import {compileCoil} from '../../engine/machine/coil.js'
import {compileMachine, realtimeMachine} from '../../engine/machine/runtime.js'

const origin = [0,0,0]
const near = (x, y, tol) => assert.ok(Number.isFinite(x) && Math.abs(x-y) <= tol, `${x} ≠ ${y} ± ${tol}`)

test('Clock · 960 Hz su cinque intervalli da 20 ms equivale a 100 ms', () => {
  const options = {hz:960, maxSteps:128}
  const tick = compileClock(options)
  const split = Array.from({length:5}, () => tick(1/50))
  const once = compileClock(options)(0.1)
  assert.equal(once.steps,96)
  assert.deepEqual({steps:split.reduce((n,f)=>n+f.steps,0), alpha:split.at(-1).alpha,
    droppedSeconds:split.reduce((n,f)=>n+f.droppedSeconds,0)},once)
})

test('Motore fermo · lavoro nullo e dissipazione integrale nel rame', () => {
  const drive = compileDrive({resistance:2, inductance:0.01, inertia:0.002, k:0.1})
  const heat = compileThermal({capacity:100, conductance:0, ambient:300})
  const voltage = envelopeSignal([6,6],1)
  const load = compileSignal([[0,0.3],[10,0.3]])
  let state = {angle:0,omega:0,current:3}, temperature = 300
  for (let i=0; i<100; i++) {
    state = drive(state,0.1,voltage(i/10),load(i/10))
    temperature = heat(temperature,2*state.current**2,0.1)
  }
  near(state.angle,0,1e-10)
  near(state.omega,0,1e-10)
  near(temperature,301.8,1e-10)
})

test('Bobina · al centro una carica in moto assiale non devia', () => {
  const coil = compileCoil({center:origin, axis:[0,1,0], radius:0.04, turns:80})
  const B = coil(origin,2)
  near(B[1], 4e-7*Math.PI*80*2/(2*0.04),1e-15)
  const p = {id:'asse', mass:1e-6, charge:1e-4, position:[0,-0.01,0], velocity:[0,2,0]}
  const out = advanceParticle(p,0.01,x=>({E:origin,B:coil(x,2)}))
  assert.deepEqual(out.velocity,p.velocity)
  assert.deepEqual(out.position,[0,0.01,0])
})

test('Boris · il rapporto q/m intermedio non deve azzerare un impulso finito', () => {
  const field = compileField({electric:[1e200,0,0]})
  const p = {id:'prova',mass:1e200, charge:1e-200, position:origin, velocity:origin}
  const out = advanceParticle(p,1e200,field)
  near(out.velocity[0],1,1e-12)
  near(out.position[0]/1e200,0.5,1e-12)
})

test('Controlli · un tratto lineare conserva la distanza dal nodo finale', () => {
  const signal = compileSignal([[-1e16,1e16],[1,0]])
  near(signal(0),1,1e-12)
})

test('Tracce · una coordinata con getter non deve introdurre NaN al secondo passaggio', () => {
  let reads = 0
  const position = [0,0,0]
  Object.defineProperty(position,0,{enumerable:true,get:()=>++reads <= 2 ? 0 : NaN})
  const particle = {id:'test',position,velocity:origin,mass:1,charge:0}
  let trails
  try { trails = particleTrails([{time:0,particles:[particle]}]) }
  catch (error) { assert.ok(error instanceof TypeError || error instanceof RangeError) }
  if (trails) assert.ok(Number.isFinite(trails[0].points[0][0]),'La traccia contiene NaN')
  assert.equal(reads,0,'Getter eseguito')
  assert.equal(trails,undefined)
})

test('Motore · l’equilibrio di stallo conserva l’angolo con inerzia minima', () => {
  const step = compileDrive({resistance:7,inductance:1e-12,k:1e-8,inertia:1e-15})
  const state = {angle:0,omega:0,current:1}
  // V = Ri, carico = ki. Entrambe le derivate sono nulle.
  near(step(state,1000,7,1e-8).angle,0,1e-8)
})

test('Runtime · un ingresso respinto non consuma la frazione di passo', () => {
  const run = realtimeMachine({hz:10,probes:[origin]})
  assert.throws(()=>run(0.05,{load:1}))
  const good = run(0.05)
  assert.equal(good.state.tick,0)
  near(good.alpha,0.5,1e-15)
})

test('Runtime · la quadratura deve risolvere o segnalare il transitorio elettrico', t => {
  const motor = {resistance:1,inductance:1e-6,k:0.1,inertia:0.1}
  const run = compileMachine({motor,hz:100,voltage:10,thermal:{capacity:1,conductance:0,ambient:300}})
  const {energy,temperature} = run.step()
  // Nei primi 10 ms, 0 ≤ i ≤ 10 A implica 0 ≤ ω ≤ 0.1 rad/s.
  // Quindi V − kω ≥ 9.99 V e dopo 10 µs i ≥ 9.99 (1 − exp(−10)).
  const lower = (0.01-1e-5)*(9.99*-Math.expm1(-10))**2
  const warnings = run.warnings()
  t.diagnostic(JSON.stringify({lower,energy,temperature,warnings}))
  assert.ok(energy.loss >= lower || warnings.length > 0,
    `Perdita ${energy.loss} J sotto il minimo ${lower} J senza avviso`)
})
