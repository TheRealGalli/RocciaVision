import test from 'node:test'
import assert from 'node:assert/strict'
import {run,info} from '../../engine/toolkit/continuity.js'
import {createReview} from '../../engine/solids/review.js'
import {toolkit} from '../../engine/toolkit/index.js'

const codes=q=>q.recommendations.map(r=>r.code)
function receipt(frames,width=2,height=1,fps=25) {
  const meter=createReview(width,height,fps,frames.length)
  frames.forEach((f,i)=>meter.add(i,Uint8Array.from(f.flatMap(x=>[x,x,x,255]))))
  return meter.finish()
}
function samples(duplicates=[],cut=Infinity) {
  let x=0
  const frames=Array.from({length:21},(_,i)=>{
    if(!duplicates.includes(i)) x+=5
    const f=[x,255-x]
    return i<cut?f:f.reverse()
  })
  return {width:2,height:1,fps:25,frames,quality:true}
}

test('Richiesta facoltativa, misure precedenti identiche, nessuna modifica',async()=>{
  const base=structuredClone(info.example)
  const {quality,...legacy}=await toolkit({area:'continuity',input:{...base,quality:true}})
  assert.deepEqual(run(base),legacy)
  assert.deepEqual(base,info.example)
  assert.equal(quality.automaticChanges,false)
  assert.deepEqual(codes(quality),['flash'])
  assert.deepEqual(quality.recommendations[0].seconds,[0.04])
  assert.deepEqual(JSON.parse(JSON.stringify(quality)),quality)
  assert.equal(Object.hasOwn(legacy,'quality'),false)
})

test('Un taglio dichiarato conserva il riscontro visivo e separa le inquadrature',()=>{
  const data=samples([5,10,15],12)
  const {quality:q}=run(data)
  assert.deepEqual(q.cuts.candidates,[12])
  assert.deepEqual(codes(q),['candidateCut'])
  const planned=run({...data,intentionalCuts:[12]})
  assert.deepEqual(planned.cuts.map(e=>e.index),[12])
  assert.deepEqual(planned.quality.cuts,{declared:[12],matched:[12],candidates:[],unlocated:0})
  assert.deepEqual(codes(planned.quality),[])
  const invisible=run({...samples([5,10,15]),intentionalCuts:[12]}).quality
  assert.deepEqual(invisible.cuts.matched,[])
  assert.deepEqual(invisible.cadence.runs,[])
})

test('Tre ripetizioni isolate interrompono il moto ogni cinque campioni',()=>{
  const input=samples([5,10,15])
  const q=run(input).quality
  assert.deepEqual(codes(q),['repeatedStutter'])
  assert.deepEqual(q.cadence.runs,[{kind:'singleRepeat',indices:[5,10,15],periodFrames:5}])
  const r=q.recommendations[0]
  assert.deepEqual(r.seconds,[0.2,0.4,0.6])
  assert.equal(r.evidence.periodSeconds,0.2)
  assert.equal(r.priority,'high')
  assert.deepEqual(run({...input,detail:'full'}).quality,q)
  assert.deepEqual(run(samples([5,11,16])).quality.cadence.runs[0].indices,[5,11,16])
})

test('Fermo, rumore, evento singolo, passo doppio e pause irregolari',()=>{
  for (const list of [[],[5],[5,10],[4,8,17],[2,4,6,8,10,12,14,16],[3,4,5,6,7,8,9,10]]) {
    assert.deepEqual(codes(run(samples(list)).quality),[])
  }
  const staticFilm=run({...samples(),frames:Array(20).fill([55,55])})
  assert.ok(staticFilm.static)
  assert.deepEqual(codes(staticFilm.quality),[])
  const noise=run({...samples(),frames:samples([5,10,15]).frames.map(([x])=>[x,x])})
  assert.deepEqual(codes(noise.quality),[])
  const hold=run({...samples(),frames:[[50,75],...Array(15).fill([56,69]),[61,64]]})
  assert.deepEqual(codes(hold.quality),['freeze'])
  assert.equal(hold.quality.recommendations[0].evidence.longestFrames,15)
})

test('Accelerazioni misurate da traslazioni della stessa direzione',()=>{
  let seed=5
  const image=Array.from({length:64*16},()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>24))
  function pan(step) {
    let pos=0
    const frames=Array.from({length:19},(_,i)=>{
      if(i) pos+=i%5===0?step:1
      return Array.from({length:24*16},(_,j)=>image[64*Math.floor(j/24)+j%24+pos])
    })
    return run({width:24,height:16,frames,fps:25,quality:true}).quality
  }
  assert.deepEqual(pan(3).cadence.runs,[{kind:'translationSpike',indices:[5,10,15],periodFrames:5}])
  assert.deepEqual(pan(1).cadence.runs,[])
  assert.deepEqual(pan(-1).cadence.runs,[])
})

test('Ricevuta reale del ponte · i conteggi aggregati non dimostrano periodicità',async()=>{
  const review=receipt(samples([5,10,15]).frames)
  const copy=structuredClone(review)
  const {quality:q}=await toolkit({area:'continuity',input:{review}})
  assert.deepEqual(codes(q),['inspectCadence'])
  assert.deepEqual(q.recommendations[0].first,[])
  assert.deepEqual(q.cadence,{evaluated:false,runs:null})
  assert.deepEqual(review,copy)
  assert.deepEqual(run({review}).quality,q)
  assert.deepEqual(codes(run({review:receipt([[0,0]])}).quality),[])
})

test('Ricevuta con sei tagli e soli quattro indici · niente attribuzioni inventate',()=>{
  const a=[20,235],b=[235,20]
  const review=receipt([a,b,a,b,a,b,a])
  const {quality:q}=run({review,intentionalCuts:[1,3,5]})
  assert.deepEqual(q.cuts,{declared:[1,3,5],matched:[1,3],candidates:[2,4],unlocated:2})
  assert.deepEqual(codes(q),['candidateCut','inspectRemaining'])
  assert.deepEqual(q.recommendations[1].first,[])
  assert.equal(q.recommendations[1].count,2)
  assert.deepEqual(review.cuts,{count:6,first:[1,2,3,4]})
})

test('Salto uniforme su raccordo dichiarato e su cambio da verificare',()=>{
  const review=receipt([[10,10],[180,180],[240,240]])
  const q=run({review,intentionalCuts:[1]}).quality
  assert.deepEqual(codes(q),['exposureJump'])
  assert.deepEqual(q.recommendations[0].first,[2])
})

test('La misura sui pixel distingue bande del render da bordi della griglia ridotta',()=>{
  const probe=(w,step)=>{
    const row=Array.from({length:w},(_,x)=>Math.floor(x/step)%2?220:40)
    return run({review:receipt([row,row],w)}).quality
  }
  const full=probe(24,8)
  assert.deepEqual(codes(full),['pixelSeams'])
  assert.equal(full.recommendations[0].evidence.alsoOnGrid,2)
  const coarse=probe(90,30)
  assert.deepEqual(codes(coarse),['gridSeams'])
  assert.equal(coarse.recommendations[0].evidence.pixelCheck,'notConfirmed')
})

test('Rifiuto di indici ambigui e ricevute incoerenti senza eseguire getter',()=>{
  for(const intentionalCuts of [[0],[1,1],[9,4],[1.2],[21],['2'],null,Array(2)])
    assert.throws(()=>run({...samples(),intentionalCuts}),/intentionalCuts/)
  const review=receipt(samples([5,10,15]).frames)
  const invalid=[null,{},[],{...review,fps:0},{...review,duplicates:21},
    {...review,cuts:{count:5,first:[1,2]}},{...review,cuts:{count:2,first:[5,5]}},
    {...review,frames:Infinity},{...review,sampling:{frameStep:2}},
    {...review,pixelSeams:{...review.pixelSeams,gridOnly:{count:1,first:[5]}}}]
  let touched=false
  invalid.push({...review,get extra(){touched=true;return true}})
  for(const data of invalid) assert.throws(()=>run({review:data}),/continuity/)
  assert.equal(touched,false)
  assert.throws(()=>run({...samples(),review}),/continuity/)
  assert.throws(()=>run({...samples(),quality:'true'}),/quality/)
  assert.throws(()=>run({...info.example,intentionalCuts:[]}),/quality/)
})

test('Un evento irregolare iniziale non nasconde la serie successiva',()=>{
  const q=run(samples([2,6,12,18])).quality
  assert.deepEqual(q.cadence.runs.map(r=>r.indices),[[6,12,18]])
  const other=run({...samples([5,10,15]),intentionalCuts:[9]}).quality
  assert.deepEqual(other.cadence.runs,[])
})

test('Picco di bianco misurato su tutti i pixel, senza dedurre una sovraesposizione',async()=>{
  const {exposureMeter}=await import('../../engine/solids/exposure-meter.js')
  const meter=exposureMeter(10,1,25)
  const frames=[Array(10).fill(100),[255,...Array(9).fill(100)]]
  frames.forEach((f,i)=>meter.add(i,Uint8Array.from(f.flatMap(x=>[x,x,x,255]))))
  const review={...receipt(frames,10),endpoints:meter.finish()}
  const q=run({review}).quality
  assert.deepEqual(q.limits.includes('before-codec'),true)
  assert.deepEqual(codes(q),['whitePeak'])
  assert.equal(q.recommendations[0].priority,'info')
  assert.deepEqual(q.recommendations[0].first,[1])
  assert.deepEqual(q.recommendations[0].evidence,{whitePixels:1,fraction:0.1})
  review.endpoints.whitePixels.fraction=0.8
  assert.throws(()=>run({review}),/endpoints/)
})
