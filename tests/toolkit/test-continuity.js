import test from 'node:test'
import assert from 'node:assert/strict'
import {createReview} from '../../engine/solids/review.js'
import {run,info} from '../../engine/toolkit/continuity.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} ≠ ${y}`)
const grid=(width,height,f)=>Array.from({length:width*height},(_,i)=>f(i%width,Math.floor(i/width)))
const gray=(values,options={})=>run({width:1,height:1,fps:25,frames:values.map(x=>[x]),...options})
const flat=(v,n)=>Array(n).fill(v)
const random=seed=>()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>24)

test('Esempio JSON puro, ripetibile e indipendente dall’output precedente',()=>{
  const input=structuredClone(info.example), a=run(input)
  assert.deepEqual(input,info.example)
  assert.deepEqual(JSON.parse(JSON.stringify(a)),a)
  assert.equal(a.flashes.length,1)
  a.thresholds.flash=1
  assert.deepEqual(run(input),run(info.example))
  assert.equal(run(input).thresholds.flash,0.25)
})

test('Taglio a istogramma invariato · da divisione verticale a orizzontale',()=>{
  const a=grid(8,8,x=>x<4?255:0), b=grid(8,8,(_,y)=>y<4?255:0)
  const r=run({width:8,height:8,frames:[a,b],fps:24,detail:'full'})
  assert.deepEqual(r.cuts.map(c=>c.index),[1])
  near(r.transitions[0].mae,0.5)
  near(r.cuts[0].structure,0.5)
  assert.equal(r.exposureJumps.length,0)
  assert.equal(r.motion.meanActivity,null)
})

test('RGB · due colori quasi isoluminanti richiedono un confronto cromatico',()=>{
  const r=run({width:1,height:1,channels:3,frames:[[255,0,0],[0,76,0]],fps:25,detail:'full'})
  near(r.transitions[0].mae,331/765)
  assert.equal(r.cuts.length,1)
  assert.equal(r.exposureJumps.length,0)
  assert.equal(r.flashes.length,0)
})

test('Salto uniforme seguito da inversione del contrasto a media invariata',()=>{
  const r=run({width:2,height:1,fps:24,frames:[[20,100],[100,180],[180,100]]})
  assert.deepEqual(r.exposureJumps.map(e=>e.index),[1])
  assert.deepEqual(r.cuts.map(e=>e.index),[2])
  assert.equal(r.flashes.length,0)
})

test('Dissolvenza, salto persistente e segnali agli estremi',()=>{
  const ramp=gray(Array.from({length:21},(_,i)=>12*i),{detail:'full'})
  assert.equal(ramp.cuts.length+ramp.flashes.length+ramp.exposureJumps.length,0)
  ramp.transitions.forEach(p=>near(p.delta,12/255))
  const jump=gray([40,40,220,220,220])
  assert.equal(jump.exposureJumps.length,1)
  assert.equal(jump.flashes.length,0)
  const r=run({width:2,height:1,fps:25,frames:[[0,255],[1,254],[255,255]],detail:'full'})
  assert.deepEqual(r.frames,[{mean:0.5,black:0.5,white:0.5},{mean:0.5,black:0,white:0},{mean:1,black:0,white:1}])
})

test('Lampi · durata, polarità, ritorno e mancato doppio conteggio',()=>{
  const r=gray([...flat(40,5),...flat(220,3),...flat(40,5)])
  assert.equal(r.flashes.length,1)
  const f=r.flashes[0]
  assert.deepEqual([f.start,f.endExclusive,f.time,f.duration,f.polarity],[5,8,0.2,0.12,'bright'])
  assert.equal(r.exposureJumps.length+r.cuts.length,0)
  assert.equal(gray([0,230,255,230,0]).flashes.length,1)
  assert.equal(gray([0,230,150,230,0]).flashes.length,1)
  assert.equal(gray([0,230,0,230,0]).flashes.length,2)
  assert.equal(gray([255,0,255]).flashes[0].polarity,'dark')
  assert.equal(gray([0,255,255,255,255,255,0]).flashes.length,0)
})

test('Un lampo locale interessa il 16% dei pixel, lo stesso cambiamento persistente no',()=>{
  const a=flat(32,100),b=grid(10,10,(x,y)=>x<4&&y<4?224:32)
  const pulse=last=>run({width:10,height:10,fps:25,frames:[a,b,last]})
  near(pulse(a).flashes[0].area,0.16)
  near(pulse(a).flashes[0].amplitude,192/255)
  assert.equal(pulse(b).flashes.length,0)
  const elsewhere=grid(10,10,(x,y)=>x>=6&&y>=6?224:32)
  assert.equal(pulse(elsewhere).flashes.length,0)
})

test('Blocchi esatti · durata visualizzata, estremi esclusivi e fps frazionario',()=>{
  const repeated=n=>gray([25,...flat(32,n),40],{thresholds:{freezeSeconds:1}})
  assert.equal(repeated(24).freezes.length,0)
  const r=repeated(25)
  assert.equal(r.duplicates,24)
  assert.deepEqual(r.freezes,[{start:1,endExclusive:26,time:0.04,duration:1,wholeSequence:false}])
  const fps=30000/1001
  const fixed=gray(flat(20,30),{fps,thresholds:{freezeSeconds:1.001}})
  assert.ok(fixed.static && fixed.freezes[0].wholeSequence)
  near(fixed.duration,1.001)
  assert.equal(gray(flat(20,30),{fps,thresholds:{freezeSeconds:1.002}}).freezes.length,0)
})

test('Moto a destra e in alto con bordo entrante, poi taglio su trama indipendente',()=>{
  const rng=random(12),a=grid(32,24,rng)
  const b=grid(32,24,(x,y)=>x>=3&&y<23?a[(y+1)*32+x-3]:rng())
  const r=run({width:32,height:24,fps:25,frames:[a,b,grid(32,24,rng)]})
  assert.deepEqual(r.cuts.map(e=>e.index),[2])
  const shift=r.motion.shifts[0]
  assert.deepEqual([shift.dx,shift.dy,shift.residual],[3,-1,0])
})

test('Barre periodiche · direzione ambigua, nessuna traslazione inventata',()=>{
  const a=grid(16,16,x=>x%4<2?0:255)
  const r=run({width:16,height:16,fps:25,frames:[a,a.map(x=>255-x)]})
  assert.ok(r.motion.shifts[0].ambiguous)
  assert.equal(r.motion.shifts[0].dx,undefined)
  assert.equal(r.cuts.length,0)
})

test('Rumore di un livello e movimento debole non diventano duplicati o tagli',()=>{
  const rng=random(42)
  const frames=Array.from({length:20},()=>grid(16,16,()=>rng()<128?127:129))
  const r=run({width:16,height:16,fps:25,frames})
  assert.equal(r.duplicates+r.cuts.length+r.flashes.length+r.motion.shifts.length,0)
  const edge=run({width:256,height:1,fps:25,frames:[100,101].map(i=>grid(256,1,x=>x<i?255:0))})
  assert.ok(edge.motion.meanActivity>0)
  assert.equal(edge.duplicates,0)
})

test('Dimensioni, frequenza, valori, soglie e limiti di costo rigorosi',()=>{
  const input={width:1,height:1,fps:25,frames:[[0],[255]]}
  for(const patch of [{width:0},{height:1.1},{width:1e9},{fps:0},{fps:241},{fps:NaN},
    {channels:2},{channels:3},{detail:'all'},{radius:5},{url:'x'},{thresholds:{cut:0}},
    {thresholds:{flashSeconds:0.3}},{thresholds:{typo:1}},{frames:[[0]]},{frames:[[0],[1,2]]},
    {frames:Array(2049).fill([0])},{width:512,height:512,frames:Array(4).fill([])},
    ...[null,'42',-1,0.5,256,Infinity,NaN,undefined].map(v=>({frames:[[0],[v]]}))])
    assert.throws(()=>run({...input,...patch}),/continuity/)
  let touched=false
  const row=[0]
  Object.defineProperty(row,0,{get(){ touched=true; return 0 }})
  assert.throws(()=>run({...input,frames:[row,[0]]}),/frames/)
  assert.throws(()=>run({...input,get fps(){ touched=true;return 30 }}),/fps/)
  assert.equal(touched,false)
})

test('Bordi di blocchi · servono più discontinuità sulla stessa griglia',()=>{
  const stripe=i=>Math.floor(i/8)%2?200:20
  const frames=[grid(24,24,stripe),grid(24,24,x=>x>=8?200:20),
    grid(24,24,(_,y)=>stripe(y)),grid(24,24,x=>10*x)]
  const r=run({width:24,height:24,fps:24,frames,detail:'full'})
  assert.deepEqual(r.blocking,{blockSize:8,measurable:true,indices:[0,2]})
  near(r.seams[0].vertical.excess,180/255)
  assert.equal(r.seams[0].vertical.support,2)
  assert.equal(r.seams[1].vertical.support,1)
  assert.equal(r.seams[2].horizontal.support,2)
  assert.equal(gray([0,255]).blocking.measurable,false)
  for(const blockSize of [0,1,2.1,65,null])
    assert.throws(()=>gray([0,255],{blockSize}),/blockSize/)
  const narrow=run({width:9,height:1,fps:24,blockSize:4,detail:'full',frames:[grid(9,1,x=>stripe(x*2)),flat(0,9)]})
  assert.equal(narrow.seams[0].horizontal,null)
  assert.deepEqual(narrow.blocking.indices,[0])
})

test('Ambiguità documentate · inserti intenzionali, soglia di area e bassa cadenza',()=>{
  const a=flat(0,100),b=a.map((_,i)=>i<9?255:0)
  const input={width:10,height:10,fps:25,frames:[a,b,a]}
  assert.equal(run(input).flashes.length,0)
  assert.equal(run({...input,thresholds:{flashArea:0.09}}).flashes.length,1)
  assert.equal(gray([0,255,0]).flashes.length,1)
  assert.equal(gray([0,255,0],{fps:5}).flashes.length,0)
  assert.equal(gray([0,255]).cuts.length,0)
  assert.equal(gray([0,255]).exposureJumps.length,1)
})

test('Soglie inclusive · salti identici traslati lungo la scala dei grigi',()=>{
  for (const base of Array.from({length:192},(_,i)=>i)) {
    const thresholds={flash:64/255,exposure:64/255}
    assert.equal(gray([base,base+64,base],{thresholds}).flashes.length,1)
    assert.equal(gray([base,base+64],{thresholds}).exposureJumps.length,1)
    assert.equal(gray([base,base+63,base],{thresholds}).flashes.length,0)
  }
})

test('Stress leggero · 2048 campioni alternati, estremi e stato serializzabile',()=>{
  const r=gray(Array.from({length:2048},(_,i)=>(i%2)*255),{fps:240})
  assert.equal(r.flashes.length,1023)
  assert.equal(r.flashes.at(-1).endExclusive,2046)
  assert.deepEqual(r.exposureJumps.map(e=>e.index),[2047])
  assert.equal(r.cuts.length+r.duplicates,0)
  assert.equal(JSON.parse(JSON.stringify(r)).count,2048)
})

test('Stress leggero · sessanta spostamenti con ricerca a passo diradato',()=>{
  const rng=random(90), panorama=grid(152,20,rng)
  const frames=Array.from({length:61},(_,i)=>grid(32,20,(x,y)=>panorama[y*152+x+2*i]))
  const r=run({width:32,height:20,fps:30,frames,radius:4})
  assert.ok(r.motion.stride>1)
  assert.equal(r.cuts.length+r.flashes.length+r.duplicates,0)
  assert.equal(r.motion.shifts.length,60)
  for (const p of r.motion.shifts) assert.deepEqual([p.dx,p.dy,p.residual],[-2,0,0])
})

test('Falso taglio da panoramica fuori raggio · il raggio maggiore la recupera',()=>{
  const rng=random(220),a=grid(32,24,rng)
  const b=grid(32,24,(x,y)=>x>=4?a[y*32+x-4]:rng())
  const input={width:32,height:24,fps:25,frames:[a,b]}
  assert.equal(run(input).cuts.length,1)
  const corrected=run({...input,radius:4})
  assert.equal(corrected.cuts.length,0)
  assert.equal(corrected.motion.shifts[0].dx,4)
})

test('Un fermo immagine con un solo byte diverso sfugge alla regola esatta',()=>{
  const a=flat(96,48),b=[...a]
  b[0]++
  const input={width:4,height:4,channels:3,fps:20}
  assert.equal(run({...input,frames:Array(10).fill(a)}).freezes.length,1)
  const noisy=run({...input,frames:Array.from({length:10},(_,i)=>i%2?a:b)})
  assert.equal(noisy.freezes.length+noisy.duplicates,0)
  assert.equal(noisy.static,false)
})

test('Quattro quinti dei pixel iniziali ripristinati e tolleranza globale',()=>{
  const a=flat(0,100),b=a.map((_,i)=>i<20?255:0)
  const restore=count=>run({width:10,height:10,fps:25,frames:[a,b,b.map((v,i)=>i<count?0:v)]})
  near(restore(16).flashes[0].area,0.16)
  assert.equal(restore(15).flashes.length,0)
  const end=a.map((_,i)=>i>=20?32:0)
  assert.equal(run({width:10,height:10,fps:25,frames:[a,b,end]}).flashes.length,0)
})

// Second cycle. The production bridge is exercised in memory, before encoding.

const inspectGrid=(frames,width=24,height=14,options={})=>
  run({width,height,frames,fps:25,detail:'full',...options})
const band=(x,y)=>x>=8&&x<16?220:40
const sparse=(x,y)=>(x===8&&y===2)||(x===16&&y===11)?255:0
const wires=x=>x===8||x===16?255:0

test('Griglia 24×14 · punti, fili, forma locale, bordo singolo e bande estese',()=>{
  const patterns=[sparse,wires,(x,y)=>y>=3&&y<11?band(x,y):40,
    x=>x<8?0:255,band,x=>x===7||x===15?255:0]
  const r=inspectGrid(patterns.map(f=>grid(24,14,f)))
  assert.deepEqual(r.blocking.indices,[4])
  assert.equal(r.seams[0].vertical.support,2)
  near(r.seams[0].vertical.boundary,1/14)
  assert.equal(r.seams[4].vertical.support,2)
  assert.equal(r.seams[4].horizontal,null)
})

test('Un lampo sul rettangolo centrale resta un lampo senza bordi di blocco',()=>{
  const a=flat(40,336), b=grid(24,14,(x,y)=>y>=4&&y<10?band(x,y):40)
  const r=inspectGrid([a,a,a,a,a,b,b,a,a,a,a,a])
  assert.deepEqual(r.blocking.indices,[])
  assert.equal(r.flashes.length,1)
  near(r.flashes[0].area,1/7)
  near(r.flashes[0].duration,0.08)
})

test('Griglia trasposta, rampa con salti ed estremi del segnale',()=>{
  const patterns=[x=>8*x,x=>8*x+32*Math.floor(x/8),x=>band(x+1),sparse,wires,
    x=>124+4*(Math.floor(x/8)%2),x=>124+11*(Math.floor(x/8)%2)]
  const a=inspectGrid(patterns.map(f=>grid(24,14,f)))
  const b=inspectGrid(patterns.map(f=>grid(14,24,(x,y)=>f(y,x))),14,24)
  assert.deepEqual(a.blocking.indices,[1,6])
  assert.deepEqual(a.blocking.indices,b.blocking.indices)
  for(let i=0;i<patterns.length;i++) assert.deepEqual(a.seams[i].vertical,b.seams[i].horizontal)
  near(a.seams[1].vertical.excess,32/255)
  near(a.seams[5].vertical.excess,4/255)
})

test('Una sola fascia su 24 blocchi e una scacchiera con rumore limitato',()=>{
  const rng=random(42), noise=grid(192,112,()=>rng()%5-2)
  const mask=grid(192,112,(x,y)=>(Math.floor(x/8)+Math.floor(y/8))%2)
  const frames=[grid(192,112,band),noise.map(n=>128+n),
    noise.map((n,i)=>120+16*mask[i]+n)]
  const r=inspectGrid(frames,192,112)
  assert.deepEqual(r.blocking.indices,[2])
  assert.equal(r.seams[2].vertical.support,23)
  assert.equal(r.seams[2].horizontal.support,13)
})

test('Griglia RGB · bande quasi isoluminanti e ripetizioni esatte',()=>{
  const rgb=grid(24,14,x=>band(x)===220?[255,0,0]:[0,76,0]).flat()
  const color=inspectGrid([rgb,rgb],24,14,{channels:3})
  assert.deepEqual(color.blocking.indices,[])
  near(color.seams[0].vertical.excess,0.1422/255)
  for(const [f,n] of [[band,25],[sparse,0],[x=>band(x+1),0]]){
    const fixed=inspectGrid(Array(25).fill(grid(24,14,f)))
    assert.equal(fixed.blocking.indices.length,n)
    assert.equal(fixed.duplicates,24)
    assert.equal(fixed.motion.peakActivity,0)
    assert.equal(fixed.freezes[0].duration,1)
    assert.equal(fixed.cuts.length+fixed.flashes.length,0)
  }
})

test('Ponte review · griglia 24×14 prima del codec, finestre di 32 e indice condiviso',()=>{
  const review=createReview(96,56,25,70)
  const rgba=f=>Uint8Array.from(grid(96,56,(x,y)=>{
    const v=f(Math.floor(x/4),Math.floor(y/4))
    return [v,v,v,255]
  }).flat())
  const points=rgba(sparse),blocks=rgba(band)
  const marked=[0,31,32,33,64,69]
  for(let i=0;i<70;i++) review.add(i,marked.includes(i)?blocks:points)
  const summary=review.finish()
  assert.deepEqual(summary.sampling.grid,[24,14])
  assert.equal(summary.sampling.taps,4)
  assert.deepEqual(summary.gridSeams,{measurable:true,count:marked.length,first:marked.slice(0,4)})
})

test('Due terzi inclusi per singolo bordo, ultimo blocco parziale e passi da 2 a 64',()=>{
  for (const size of [2,3,4,8,16,32,64]){
    const w=2*size+1,h=12
    const bands=rows=>grid(w,h,(x,y)=>y<rows&&Math.floor(x/size)%2?150:30)
    const r=inspectGrid([bands(7),bands(8),bands(12)],w,h,{blockSize:size})
    assert.deepEqual(r.blocking.indices,[1,2])
    assert.deepEqual(r.seams.map(f=>f.vertical.sustained),[0,2,2])
    assert.ok(r.seams.every(f=>f.vertical.required===2))
    const short=flat(0,(w-1)*h)
    const below=inspectGrid([short,short],w-1,h,{blockSize:size})
    assert.equal(below.blocking.measurable,h>2*size)
    if (below.blocking.measurable) assert.equal(below.seams[0].vertical,null)
    else assert.deepEqual(below.seams,[])
  }
})

test('Punti mobili allineati per un solo campione · nessun bordo di blocco',()=>{
  const frames=[0,2,4,6].map(dx=>grid(24,14,(x,y)=>
    (x===6+dx&&(y===2||y===9))||(x===14+dx&&(y===5||y===11))?255:0))
  const r=inspectGrid(frames)
  assert.equal(r.seams[1].vertical.support,2)
  assert.equal(r.seams[1].vertical.sustained,0)
  assert.deepEqual(r.blocking.indices,[])
  assert.equal(r.cuts.length+r.flashes.length,0)
})

test('Ponte review · fotogramma singolo e lato di 16 campioni non misurabili',()=>{
  for(const [w,h,n] of [[24,14,1],[16,16,2]]){
    const review=createReview(w,h,25,n)
    for(let i=0;i<n;i++) review.add(i,new Uint8Array(w*h*4).fill(255))
    assert.deepEqual(review.finish().gridSeams,{measurable:false,count:0,first:[]})
  }
})
