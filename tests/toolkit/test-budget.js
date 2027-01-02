import assert from 'node:assert/strict'
import {test} from 'node:test'
import {info,run} from '../../engine/toolkit/budget.js'
import {calibrate} from '../../engine/toolkit/budget/calibrate.js'

const MiB = 1048576
const plan = args => run({...info.example,...args})
const large = {ramMiB:32768,availableMiB:16384,maxWorkers:3}
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' vs '+b)

test('01 · 8 GiB, riserva e piano ripetibile', () => {
  const x = Object.freeze({...info.example,maxWorkers:8})
  const r = run(x)
  assert.equal(r.status,'ready')
  assert.equal(r.plan.workers,1)
  assert.equal(r.plan.batchSize,8)
  assert.equal(r.memory.usableBytes,768*MiB)
  assert.ok(r.memory.peakBytes<=768*MiB)
  assert.deepEqual(run(x),JSON.parse(JSON.stringify(r)))
  assert.ok(run({width:1,height:1,points:1,frames:1}).warnings.includes('assumed-available-memory'))
})

test('02 · tre worker, coda e intervalli senza perdite', () => {
  const input = {...large,frames:101}
  const {plan:p} = plan(input)
  assert.deepEqual([p.batches,p.waves,p.lastBatchFrames],[13,5,5])
  let completed = 0
  for (let i=0; i<5; i++) {
    const next = plan({...input,completed}).plan.next
    assert.equal(next.start,completed)
    completed = next.endExclusive
  }
  assert.equal(completed,101)
  const done = plan({...input,completed,availableMiB:0})
  assert.equal(done.status,'complete')
  assert.equal(done.time.idealSeconds,0)
  assert.equal(done.plan.next,null)
})

test('03 · due sonde JS piccole, mediana e dispersione ricalcolate', t => {
  const probe = calibrate()
  for (const {samples,medianNs,madNs,checksum} of [probe.point,probe.pixel]) {
    assert.equal(samples.length,7)
    assert.equal([...samples].sort((a,b)=>a-b)[3],medianNs)
    assert.equal(samples.map(v=>Math.abs(v-medianNs)).sort((a,b)=>a-b)[3],madNs)
    assert.ok(medianNs>0 && Number.isFinite(checksum))
  }
  assert.equal(plan({calibration:probe.calibration}).time.source,'calibration')
  t.diagnostic(JSON.stringify(probe))
})

test('04 · cache RGBA8 intera e spazio su disco indipendente', () => {
  const input = {width:1920,height:1080,cacheMiB:64}
  const a = plan(input), b = plan({...input,diskMiB:128})
  assert.equal(a.cache.frameBytes,8294400)
  assert.equal(a.cache.ramFrames,8)
  assert.equal(64*MiB-a.cache.ramBytes,753664)
  assert.equal(b.cache.diskFrames,16)
  assert.equal(b.memory.peakBytes,a.memory.peakBytes)
  assert.equal(plan({...input,cacheMiB:63}).cache.ramFrames,7)
})

test('05 · modello calibrato con costo fisso, punti e pixel separati', () => {
  const calibration = {fixedMs:5,pixelNs:20e6/(960*540),pointNs:150}
  const a = plan({width:960,height:540,points:100000,calibration})
  const b = plan({width:1920,height:1080,points:200000,calibration,frames:900})
  near(a.time.frameMs,40)
  near(b.time.frameMs,115)
  near(b.time.serialSeconds,103.5)
})

test('06 · tre pose, due residenti e blocco di appoggio', () => {
  const {memory:m} = plan({poses:3})
  assert.equal(m.modelBytes,24*MiB)
  assert.equal(m.poseScratchBytes,384*1024)
  assert.equal(m.modelBytes+m.poseScratchBytes,25559040)
})

test('07 · cambio macchina isolato dalle dimensioni dei buffer', () => {
  const a = plan({calibration:{pointNs:10,pixelNs:2}})
  const b = plan({calibration:{pointNs:20,pixelNs:4}})
  assert.equal(b.time.serialSeconds,2*a.time.serialSeconds)
  assert.deepEqual(b.memory,a.memory)
  assert.deepEqual(b.cache,a.cache)
})

test('08 · nessuna coercizione, chiave sconosciuta o accessorio', () => {
  for (const input of [null,[],{},true,new Date(),Object.create({width:2})])
    assert.throws(()=>run(input),/budget/)
  for (const patch of [{width:'1920'},{height:0},{frames:1.5},{completed:121},{poses:4},
    {points:Infinity},{ramMiB:null},{availableMiB:9000},{diskMiB:1e10},{cacheMiB:-1},
    {calibration:{pointNs:1}},{observedFrameMs:NaN},{other:0},{maxWorkers:undefined},
    {calibration:{get pointNs(){assert.fail('getter')}}}])
    assert.throws(()=>plan(patch),/budget/)
  assert.throws(()=>run({...info.example,get width(){assert.fail('getter')}}),/budget/)
})

test('09 · pressione RAM tra lotti, pausa e ripresa', () => {
  const input = {width:2048,height:1024,batchFrames:16,cacheMiB:0,completed:31}
  const a=plan(input), b=plan({...input,availableMiB:530})
  assert.equal(a.plan.batchSize,16)
  assert.equal(b.plan.batchSize,3)
  const c = plan({...input,availableMiB:448})
  assert.equal(c.status,'paused')
  assert.equal(c.plan.next,null)
  assert.equal(c.memory.peakBytes,0)
  assert.equal(c.time.idealSeconds,null)
  assert.equal(plan({...input,availableMiB:1024}).plan.next.start,31)
})

test('10 · un milione di frame 4K, costo costante del piano', () => {
  const input = {...large,maxWorkers:1,width:3840,height:2160,batchFrames:127,observedFrameMs:8,cacheMiB:0}
  const r = plan({...input,frames:1000000})
  assert.equal(r.plan.batches,7875)
  assert.equal(r.plan.lastBatchFrames,2)
  assert.equal(r.cache.rawTotalBytes,33177600000000)
  assert.equal(r.memory.peakBytes,plan({...input,frames:127}).memory.peakBytes)
  assert.ok(JSON.stringify(r).length<4096)
  assert.ok(Number.isSafeInteger(plan({width:16384,height:16384,frames:1e6}).cache.rawTotalBytes))
})

test('11 · soglia esatta del primo frame e deficit', () => {
  const input = {width:1024,height:1024,points:65536,availableMiB:475}
  const r = plan(input)
  assert.equal(r.memory.minimumBytes,219*MiB)
  assert.equal(r.plan.batchSize,1)
  const blocked = plan({...input,availableMiB:474})
  assert.equal(blocked.memory.deficitBytes,MiB)
  assert.equal(blocked.plan.batchSize,0)
})

test('12 · file di lavoro sbilanciate e costi di avvio', () => {
  const input = {...large,frames:20,batchFrames:2,observedFrameMs:1000,maxBatchMs:3000,
    batchOverheadMs:100,startupMs:500}
  near(plan(input).time.idealSeconds,8.9)
  near(plan(input).time.serialSeconds,21.5)
  near(plan({...input,frames:19}).time.idealSeconds,7.9)
})

test('13 · memoria unificata, GPU dedicata e limite modelli indipendente', () => {
  const input = {width:1024,height:1024,points:65536,availableMiB:465}
  assert.equal(plan(input).status,'paused')
  assert.equal(plan({...input,gpuMiB:19}).status,'ready')
  assert.ok(plan({...input,gpuMiB:18}).reasons.includes('insufficient-dedicated-gpu'))
  const r = plan({...large,points:1e6,worlds:3,gpuMiB:4096})
  assert.ok(r.reasons.includes('model-over-128-MiB'))
})

test('14 · passate progressive con accumulatore riusato', () => {
  const input = {width:1024,height:1024,calibration:{pixelNs:10,pointNs:2},batchFrames:1}
  for (const samples of [1,4,16]) {
    const r = plan({...input,samples})
    assert.equal(r.memory.accumulatorBytes,16*MiB)
    assert.equal(r.cache.frameBytes,4*MiB)
    assert.equal(r.memory.peakBytes,plan(input).memory.peakBytes)
    near(r.time.pixelsMs,10.48576*samples)
  }
})

test('15 · adattamento del lotto al tempo osservato', () => {
  const input = {maxBatchMs:2000,batchOverheadMs:80,batchFrames:32}
  assert.equal(plan({...input,observedFrameMs:120}).plan.batchSize,16)
  const r = plan({...input,observedFrameMs:190})
  assert.equal(r.plan.batchSize,10)
  assert.equal(r.time.batchMs,1980)
  assert.ok(plan({...input,observedFrameMs:1921}).reasons.includes('frame-exceeds-batch-time'))
})

test('16 · tempi recenti, singolo ritardo e rallentamento sostenuto', () => {
  const recentFrameMs = Object.freeze([1000,90,95,85,80,95,80,80,80,100])
  const base = {recentFrameMs,batchFrames:32}
  const a = plan(base)
  assert.deepEqual(a.time.recent,{count:10,p50Ms:85,p90Ms:100})
  assert.equal(a.plan.batchSize,20)
  assert.equal(a.time.source,'observed-p90')
  const b = plan({...base,completed:20,recentFrameMs:[...recentFrameMs,300,340,350]})
  assert.equal(b.time.frameMs,350)
  assert.equal(b.plan.batchSize,5)
  assert.deepEqual(b.plan.next,{start:20,endExclusive:25})
  assert.ok(plan({recentFrameMs:[40]}).warnings.includes('few-observations'))
  const accessor = Object.defineProperty([12],0,{get(){assert.fail('getter')}})
  for (const recentFrameMs of [[],[1,,1],[0],accessor,['30'],[NaN],new Array(33).fill(1)])
    assert.throws(()=>plan({recentFrameMs}),/recentFrameMs/)
  assert.throws(()=>plan({recentFrameMs,observedFrameMs:30}),/choose/)
})

test('17 · confronto con code esplicite per tutte le code finali', () => {
  for (let frames=1;frames<=80;frames++) {
    const r = plan({...large,frames,maxWorkers:5,batchFrames:7,observedFrameMs:10,batchOverheadMs:3})
    const {workers,batches,batchSize,lastBatchFrames} = r.plan
    assert.ok(workers<=batches)
    const queues = Array(workers).fill(0)
    for (let b=0;b<batches;b++) queues[b%workers] += 3+10*(b===batches-1?lastBatchFrames:batchSize)
    near(r.time.idealSeconds*1000,Math.max(...queues))
    near(r.time.serialSeconds*1000,queues.reduce((a,b)=>a+b,0))
  }
})

test('18 · stress combinatorio leggero, nessun buffer reale di rendering', () => {
  for (const ramMiB of [4096,8192,16384,65536]) for (const availableMiB of [0,256,512,1024,4096])
    for (const gpuMiB of [0,64,1024]) for (const width of [320,1920,3840,8192]) {
      const r = plan({ramMiB,availableMiB,gpuMiB,width,height:width*9/16,
        frames:1e6,completed:99,poses:3,maxWorkers:8,batchFrames:64,cacheMiB:4096})
      const {memory:m,plan:p,time:t} = r
      assert.ok(m.peakBytes<=m.usableBytes)
      assert.ok(!gpuMiB || m.devicePeakBytes<=gpuMiB*MiB)
      assert.equal(r.cache.ramFrames*r.cache.frameBytes,r.cache.ramBytes)
      if (r.status==='paused') {
        assert.ok(r.reasons.length)
        assert.equal(p.inFlight,0)
        continue
      }
      assert.ok(m.peakBytes+256*MiB<=availableMiB*MiB)
      assert.ok(t.batchMs<=t.maxBatchMs)
      assert.ok(t.idealSeconds<=t.serialSeconds)
      assert.equal((p.batches-1)*p.batchSize+p.lastBatchFrames,1e6-99)
      assert.equal(p.next.endExclusive-p.next.start,p.inFlight)
    }
})

// solid_studio: synthetic measurements only. No scenes or device calls.
const solidBase = Object.freeze({mode:'solid_studio',op:'film',backend:'gpu',width:560,height:640,
  frames:48,samples:32,temporal:4,availableMiB:1024,observedFrameMs:790,diskMiB:256})
const solid = patch => run({...solidBase,...patch})
const {observedFrameMs:unused,...withoutTime} = solidBase
const probes = [
  {width:100,height:100,samples:2,temporal:1,elapsedMs:30,backend:'gpu'},
  {width:200,height:100,samples:4,temporal:1,elapsedMs:180,frames:2,backend:'gpu'}
]

test('19 · peso dei campioni spaziali e temporali, otturatore chiuso', () => {
  const r = solid({})
  assert.equal(r.job.samplesPerFrame,45875200)
  assert.equal(r.job.samplesToRender,2202009600)
  assert.equal(r.memory.temporalBytes,4300800)
  assert.equal(solid({temporal:8}).memory.temporalBytes,r.memory.temporalBytes)
  const closed = solid({shutter:0})
  assert.equal(closed.job.effectiveTemporal,1)
  assert.equal(closed.memory.temporalBytes,0)
  assert.equal(closed.job.samplesToRender,550502400)
  assert.equal(closed.job.samplesToRender,solid({temporal:1}).job.samplesToRender)
  assert.deepEqual(r,JSON.parse(JSON.stringify(r)))
})

test('20 · calibrazione affine e costo fisso, ripiego proporzionale e priorità dei tempi reali', () => {
  const input = {...withoutTime,width:100,height:100,temporal:2,samples:2,calibration:probes}
  const r = run(input)
  near(r.time.calibration.fixedMs,10)
  near(r.time.calibration.nsPerSample,1000)
  near(r.time.frameMs,50)
  near(r.time.estimatedSeconds,2.4)
  const single = run({...input,calibration:probes.slice(0,1)})
  near(single.time.frameMs,60)
  assert.ok(single.warnings.includes('proportional-calibration'))
  assert.ok(single.warnings.includes('extrapolated-samples'))
  assert.equal(run({...input,observedFrameMs:80}).time.frameMs,80)
  assert.equal(run({...input,recentFrameMs:[60,80,70]}).time.frameMs,80)
  const missing = run(withoutTime)
  assert.equal(missing.time.estimatedSeconds,null)
  assert.ok(missing.reasons.includes('calibration-required'))
  assert.deepEqual(run(input),r)
})

test('21 · tile GPU riutilizzato e VRAM unica o dedicata, limite al byte', () => {
  const shared = solid({}), dedicated = solid({gpuMiB:6})
  assert.equal(shared.memory.gpuTileBytes,6*MiB)
  assert.equal(shared.memory.minimumBytes-dedicated.memory.minimumBytes,6*MiB)
  assert.equal(shared.memory.devicePeakBytes,6*MiB)
  assert.equal(solid({samples:256}).memory.gpuTileBytes,6*MiB)
  assert.equal(solid({width:64,height:64}).memory.gpuTileBytes,64*64*24)
  assert.equal(solid({backend:'cpu'}).memory.devicePeakBytes,0)
  assert.ok(solid({gpuMiB:5}).reasons.includes('insufficient-dedicated-gpu'))
  assert.equal(solid({deviceExtraMiB:10,gpuMiB:16}).status,'ready')
  const tight = {width:1024,height:1024,temporal:1,availableMiB:486}
  assert.equal(solid(tight).status,'ready')
  assert.equal(solid({...tight,extraMiB:1}).memory.deficitBytes,MiB)
  assert.equal(solid({...tight,gpuMiB:6,extraMiB:1}).status,'ready')
})

test('22 · capacità checkpoint, quota in MiB interi e spazio del file finale', () => {
  const r = solid({cacheMiB:64})
  assert.equal(r.cache.frameBytes,1433600)
  assert.equal(r.cache.rawTotalBytes,68812800)
  assert.equal(r.cache.capacity,46)
  assert.equal(r.cache.newFrames,46)
  const tight = solid({outputBytes:2*MiB,diskMiB:2})
  assert.equal(tight.status,'ready')
  assert.equal(tight.cache.newFrames,0)
  assert.equal(tight.cache.suggestedMiB,0)
  const blocked = solid({outputBytes:2*MiB+1,diskMiB:2})
  assert.equal(blocked.space.deficitBytes,1)
  assert.equal(blocked.plan.workers,0)
  assert.equal(blocked.plan.next,null)
  const noDisk = run({...withoutTime,diskMiB:10,outputBytes:MiB+1,observedFrameMs:50})
  assert.equal(noDisk.cache.suggestedMiB,8)
  assert.ok(noDisk.space.additionalBytes<=10*MiB)
})

test('23 · recupero dei checkpoint, codifica in ordine di tutti i frame', () => {
  const x = solid({frames:100,reused:60,observedFrameMs:50,encodeFrameMs:10,outputBytes:MiB})
  assert.equal(x.job.remaining,40)
  assert.equal(x.job.framesToEncode,100)
  assert.equal(x.job.samplesToRender,x.job.samplesPerFrame*40)
  assert.equal(x.cache.newFrames,40)
  assert.equal(x.time.estimatedSeconds,3)
  assert.equal(x.plan.next.start,0)
  assert.equal(solid({reused:1}).time.estimatedSeconds,null)
  const all = run({...withoutTime,reused:48,encodeFrameMs:10})
  assert.equal(all.job.samplesToRender,0)
  assert.equal(all.time.estimatedSeconds,.48)
  assert.equal(all.memory.temporalBytes,0)
  assert.equal(all.memory.gpuTileBytes,0)
})

test('24 · foto, film e valori estremi senza allocare immagini', () => {
  const p = run({mode:'solid_studio',op:'photo',width:101,height:57,backend:'cpu',observedFrameMs:300})
  assert.equal(p.job.frames,1)
  assert.equal(p.job.framesToEncode,0)
  assert.equal(p.cache.capacity,0)
  assert.equal(p.memory.encoderBytes,0)
  assert.ok(p.warnings.includes('disk-space-unverified'))
  const big = solid({width:4096,height:4096,frames:18000,samples:256,temporal:8})
  assert.equal(big.job.samplesToRender,618475290624000)
  assert.ok(Number.isSafeInteger(big.job.samplesToRender))
  assert.ok(JSON.stringify(big).length<4096)
  assert.equal(solid({}).plan.batchSize,2)
  assert.equal(solid({}).plan.batches,24)
  assert.equal(solid({}).plan.inFlight,1)
  assert.equal(solid({observedFrameMs:3500}).time.estimatedSeconds,168)
})

test('25 · input isolati, validazione delle prove e backend coerente', () => {
  for (const patch of [{mode:'solid'},{op:'video'},{width:101},{height:4098},{frames:18001},
    {samples:257},{temporal:9},{shutter:NaN},{points:0},{reused:49},{cacheMiB:1025},
    {backend:'auto'},{backend:'cpu',gpuMiB:10},{reused:1,cacheMiB:0},
    {outputBytes:1.5},{calibration:[]},{calibration:[,]},{calibration:{pointNs:1}},
    {calibration:[{...probes[0],backend:'cpu'}]},{calibration:[{...probes[0],samples:0}]},
    {calibration:[{...probes[0],frames:0}]},{calibration:[{...probes[0],elapsedMs:'12'}]},
    {calibration:[{...probes[0],get width(){assert.fail('getter')}}]}])
    assert.throws(()=>solid(patch),/budget/)
  assert.throws(()=>plan({temporal:1}),/budget/)
  assert.throws(()=>run({...info.example,get mode(){assert.fail('getter')}}),/budget/)
  assert.equal(plan({poses:2}).memory.modelBytes,24*MiB)
})

test('26 · disco quasi pieno e checkpoint già presenti non conteggiati due volte', () => {
  const x = solid({reused:1,diskMiB:1,outputBytes:MiB,encodeFrameMs:2})
  assert.equal(x.status,'ready')
  assert.equal(x.cache.suggestedMiB,2)
  assert.equal(x.cache.newBytes,0)
  assert.equal(x.space.additionalBytes,MiB)
  const y = solid({width:64,height:64,reused:1,diskMiB:1,outputBytes:MiB,encodeFrameMs:2})
  assert.ok(y.reasons.includes('checkpoint-quota-granularity'))
  assert.equal(y.plan.workers,0)
})

test('27 · matrice spazio disponibile e lavoro per solid_studio senza alcun render', () => {
  for (const width of [16,320,560,4096]) for (const diskMiB of [0,1,16,128])
    for (const temporal of [1,2,8]) for (const backend of ['cpu','gpu']) {
      const r = solid({width,diskMiB,temporal,backend,outputBytes:MiB})
      assert.equal(r.job.samplesPerFrame,width*640*32*temporal)
      assert.equal(r.memory.minimumBytes,r.memory.hostBytes+r.memory.deviceBytesPerWorker)
      if (r.status==='ready') {
        assert.ok(r.space.additionalBytes<=r.space.freeBytes)
        assert.ok(r.memory.peakBytes<=r.memory.usableBytes)
        assert.equal(r.cache.newBytes,r.cache.newFrames*r.cache.frameBytes)
      }
    }
})
