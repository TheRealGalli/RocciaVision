import test from 'node:test'
import assert from 'node:assert/strict'
import {calibration} from '../../engine/machine/calibration.js'

// Synthetic coupons only. No material database or experimental observations.
const specimen = {area:1e-4, length:0.1, elasticCount:3,
  samples:[[0,0],[0.00005,50],[0.0001,100],[0.0002,100],[0.002,0]]}
const near = (x,y) => assert.ok(Number.isFinite(x) && Math.abs(x-y) <= 1e-12*Math.abs(y), `${x} ≠ ${y}`)

test('Provino sintetico · modulo, massimo nominale e lavoro fino alla separazione', () => {
  const copy = structuredClone(specimen)
  const r = calibration(specimen)
  near(r.young,1e9)
  near(r.strength,1e6)
  near(r.peakForce,100)
  near(r.youngStdError,0)
  near(r.intercept,0)
  near(r.r2,1)
  // Area under a triangle, a plateau and a second triangle, in J.
  near(r.work,0.005+0.01+0.09)
  near(r.toughness,1050)
  assert.deepEqual(specimen,copy)
  assert.deepEqual(calibration(copy),r)
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r)
})

test('Cedevolezza nota · il banco modifica la pendenza apparente e restituisce il lavoro elastico', () => {
  const compliance = 5e-7
  const samples = specimen.samples.map(([d,f])=>[d+compliance*f,f])
  const raw = calibration({...specimen,samples})
  const corrected = calibration({...specimen,samples,compliance})
  near(raw.young,1e9/1.5)
  near(corrected.young,1e9)
  near(raw.work,corrected.work)
  near(corrected.toughness,1050)
  near(corrected.strength,1e6)
})

test('Regressione libera · residui sintetici con un grado di libertà', () => {
  // At x = 0, 0.1, 0.2 mm, deviations in N are −10/3, 20/3, −10/3.
  const r = calibration({...specimen,samples:[[0,0],[0.0001,110],[0.0002,200],[0.0004,300],[0.001,0]]})
  near(r.intercept,(10/3)/specimen.area)
  near(r.young,1e9)
  near(r.youngStdError,1e9/Math.sqrt(300))
  near(r.r2,300/301)
  near(r.strength,3e6)
})

test('Caduta verticale, apertura iniziale traslata e normalizzazione per la sezione', () => {
  const samples = [[0.01,0],[0.0105,50],[0.011,100],[0.011,0]]
  const r = calibration({...specimen,samples,area:2e-4})
  near(r.young,5e7)
  near(r.strength,5e5)
  near(r.work,0.05)
  near(r.toughness,250)
})

test('Scarta curve incomplete, picco fuori finestra, compressione e correzione impossibile', () => {
  const invalid = [
    {samples:[[0,1],[1,2],[2,3],[3,0]]}, {samples:specimen.samples.slice(0,-1)},
    {samples:[[0,0],[1,0],[2,0],[3,0]]}, {samples:[[0,0],[1,-1],[2,3],[3,0]]},
    {samples:[[0,0],[1,5],[2,2],[3,0]]}, {samples:[[0,0],[1,2],[2,3],[1,0]]},
    {samples:[[0,0],[0,2],[2,3],[3,0]]}, {compliance:1e-6}, {compliance:2e-6},
    {elasticCount:2}, {elasticCount:5}, {elasticCount:3.1}, {area:0}, {length:-1},
    {compliance:-1}, {area:Number.MIN_VALUE}
  ]
  for (const patch of invalid) assert.throws(()=>calibration({...specimen,...patch}),/calibration/)
})

test('Solo dati JSON finiti, senza coercizioni, campi aggiuntivi o getter', () => {
  let reads = 0
  const pair = [0,0]
  Object.defineProperty(pair,0,{enumerable:true,get(){ reads++; return 0 }})
  for (const patch of [{extra:1},{area:Infinity},{length:'0.1'},{compliance:undefined},
    {samples:new Array(65537)},{samples:Array(4)}, ...[pair,[0,0,1],[0,NaN],[0,'0'],[0,,]].map(
      first=>({samples:[first,...specimen.samples.slice(1)]}))]) {
    assert.throws(()=>calibration({...specimen,...patch}),/calibration/)
  }
  assert.throws(()=>calibration({...specimen,get area(){ reads++; return 1 }}),TypeError)
  assert.equal(reads,0)
})
