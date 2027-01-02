import test from 'node:test'
import assert from 'node:assert/strict'
import {run,info} from '../../engine/toolkit/budget.js'
import {recommendSolid} from '../../engine/toolkit/budget/limited.js'

const MiB=1048576
const job = {
  mode:'solid_studio',op:'film',backend:'gpu',width:640,height:360,frames:48,
  samples:4,temporal:1,ramMiB:8192,availableMiB:1024,diskMiB:128,outputBytes:8*MiB,
  encodeFrameMs:8,startupMs:500,calibration:[
    {backend:'gpu',width:320,height:180,samples:2,temporal:1,elapsedMs:40},
    {backend:'gpu',width:640,height:360,samples:2,temporal:1,elapsedMs:100}
  ]
}
const limited = patch => recommendSolid({...job,...patch})

test('8 GiB, previsione indipendente di RAM, coda, spazio e durata', () => {
  const snapshot = structuredClone(job)
  const r = recommendSolid(job), p = r.estimate
  assert.deepEqual(job,snapshot)
  assert.deepEqual(p,run(r.input))
  assert.equal(r.action,'ready')
  assert.equal(r.previewOnly,false)
  assert.equal(p.plan.inFlight,1)
  assert.equal(p.plan.batchSize,5)
  assert.equal(p.plan.batches,10)
  assert.equal(p.time.batchMs,940)
  assert.deepEqual(r.duration,{startupSeconds:.5,renderSeconds:8.64,encodeSeconds:.384,totalSeconds:9.524})
  assert.ok(p.warnings.includes('extrapolated-samples'))
  assert.equal(p.memory.minimumBytes,281337856)
  assert.equal(r.resources.minimumAvailableMiB,781)
  assert.equal(r.resources.additionalAllocatedBytes,8*MiB+36*921600)
  assert.equal(p.cache.newFrames,36)
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r)
  r.input.calibration[0].width=1
  assert.deepEqual(job,snapshot)
})

test('profilo ridotto al limite, poi pausa senza toccare la produzione', () => {
  for (const [availableMiB,width,action] of [[781,640,'ready'],[780,320,'ready'],[772,320,'ready'],[771,320,'wait']]) {
    const r=limited({availableMiB})
    assert.equal(r.action,action)
    assert.equal(r.input.width,width)
    assert.equal(r.previewOnly,width===320)
    assert.equal(r.input.frames,48)
    if (action==='wait') assert.ok(r.reasons.includes('insufficient-ram'))
    else assert.ok(r.resources.ramHeadroomBytes>=0)
  }
  const stricter=limited({reserveMiB:640,deviceExtraMiB:80,cacheMiB:4,maxBatchMs:450})
  assert.equal(stricter.input.reserveMiB,640)
  assert.equal(stricter.input.deviceExtraMiB,80)
  assert.equal(stricter.input.cacheMiB,4)
  assert.equal(stricter.input.maxBatchMs,450)
})

test('variante verticale, cambio impostazioni e invalidazione di misure obsolete', () => {
  const {calibration,...observed} = job
  const r = recommendSolid({...observed,width:1080,height:1920,temporal:4,samples:32,recentFrameMs:[70,80]})
  assert.deepEqual([r.input.width,r.input.height,r.input.temporal,r.input.samples],[360,640,1,4])
  assert.equal(r.action,'measure')
  assert.equal(r.duration.totalSeconds,null)
  for(const key of ['recentFrameMs','outputBytes','encodeFrameMs']) assert.ok(!Object.hasOwn(r.input,key))
  const {diskMiB,availableMiB,...unknown} = observed
  const missing=recommendSolid({...unknown,observedFrameMs:15})
  assert.equal(missing.action,'check-resources')
  assert.deepEqual(missing.missing,['availableMiB','diskMiB'])
})

test('ripresa senza invalidare le immagini o duplicare lo spazio già occupato', () => {
  const r = limited({reused:40,width:1280,height:720,samples:8,temporal:2,observedFrameMs:250})
  assert.equal(r.previewOnly,false)
  assert.equal(r.input.width,1280)
  assert.equal(r.input.samples,8)
  assert.equal(r.input.temporal,2)
  assert.equal(r.input.cacheMiB,141)
  assert.equal(r.estimate.cache.existingBytes,40*1280*720*4)
  assert.equal(r.resources.additionalAllocatedBytes,8*MiB)
  assert.equal(r.duration.renderSeconds,2)
  assert.equal(r.duration.encodeSeconds,.384)
  assert.equal(r.duration.totalSeconds,2.884)
})

test('cache limitata dai blocchi disco e spazio riservato al file finale', () => {
  const small=limited({width:16,height:16,frames:1200,diskMiB:9,observedFrameMs:10})
  assert.equal(small.resources.checkpointAllocatedBytes,4096)
  assert.equal(small.input.cacheMiB,0)
  assert.equal(small.resources.additionalAllocatedBytes,8*MiB)
  assert.equal(small.action,'ready')
  const noSpace=limited({width:16,height:16,frames:1,diskMiB:0,observedFrameMs:10})
  assert.equal(noSpace.action,'wait')
  assert.ok(noSpace.reasons.includes('insufficient-disk'))
})

test('foto con canvas e PNG, GPU dedicata e CPU', () => {
  const input={mode:'solid_studio',op:'photo',width:320,height:180,observedFrameMs:25,
    diskMiB:64,availableMiB:1024,outputBytes:MiB}
  const cpu = recommendSolid({...input,backend:'cpu'})
  assert.equal(cpu.estimate.memory.imageBytes,320*180*8+MiB)
  assert.equal(cpu.estimate.memory.devicePeakBytes,0)
  assert.equal(cpu.estimate.memory.encoderBytes,0)
  const dedicated=recommendSolid({...input,backend:'gpu',gpuMiB:128})
  assert.equal(dedicated.estimate.memory.minimumBytes,cpu.estimate.memory.minimumBytes)
  assert.equal(dedicated.resources.deviceHeadroomBytes,64*MiB-320*180*24)
  assert.equal(recommendSolid({...input,backend:'gpu',gpuMiB:64}).action,'wait')
})

test('validazione rigorosa e contratto delle particelle invariato', () => {
  assert.throws(()=>limited({width:'640'}),/width/)
  assert.throws(()=>recommendSolid({...job,get width(){assert.fail('getter')}}),/budget/)
  assert.throws(()=>recommendSolid(info.example),/solid_studio/)
  assert.equal(run(info.example).memory.peakBytes,338132992)
})
