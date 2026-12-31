// Timeline tests use no files, audio, clock, network or GPU.
import assert from 'node:assert/strict'
import {compileFace,sampleFace} from '../../engine/core/face.js'

const neutral={MBP:0,A:0,EI:0,OU:0,FV:0,blink:0,brow:0,smile:0}
const word=(text,from=0,to=1)=>({text,from,to})
const pose=(shape,from=0,to=1)=>({shape,from,to})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+' != '+b)
const shapeOf=text=>compileFace({words:[word(text)]}).poses.map(p=>p.shape)

assert.deepEqual(sampleFace(compileFace({}),.3),neutral)
for(const shape of ['MBP','A','EI','OU','FV']){
  const track=compileFace({poses:[pose(shape,.1,.3)]})
  assert.deepEqual(sampleFace(track,.2),{...neutral,[shape]:1})
  for(const t of [-1,.1,.3,1]) assert.deepEqual(sampleFace(track,t),neutral)
  for(const t of [.12,.28]) assert.ok(sampleFace(track,t)[shape]>0 && sampleFace(track,t)[shape]<1)
}

assert.deepEqual(shapeOf('Màmma!'),['MBP','A','MBP','A'])
assert.deepEqual(shapeOf('FÈVE'),['FV','EI','FV','EI'])
assert.deepEqual(shapeOf('Buio'),['MBP','OU','EI','OU'])
assert.deepEqual(shapeOf('Ciao'),['A','OU'])
assert.deepEqual(shapeOf('Figlio'),['FV','EI','OU'])
assert.deepEqual(shapeOf('chi'),['EI'])
assert.deepEqual(shapeOf('pò'),['MBP','OU'])
assert.deepEqual(shapeOf('...'),[])
const casa=compileFace({words:[word('casa')]})
const dip=sampleFace(casa,casa.poses[0].to).A
assert.ok(dip>0 && dip<1)
const held=compileFace({words:[word('ma',1,5)]})
assert.ok(held.poses[0].to-1<.2)
assert.equal(sampleFace(held,4.9).A,1)
const fast=compileFace({words:[word('mamma',0,.32),word('vola',.6,1.3)]})
assert.equal(sampleFace(fast,.2).MBP,1)
assert.ok(fast.poses[2].to-fast.poses[2].from>fast.poses[0].to)
for(const t of [.32,.33,.41,.58,.6]) assert.deepEqual(sampleFace(fast,t),neutral)

// One sentence in the native format, Music's timed transcript and the live voice format.
const music={words:[{text:' Mè',start_s:5,end_s:5.5,probability:.92,bar:2}],offset:-5}
const live={words:[{w:'Mè',t0:0,t1:.5}]}
assert.deepEqual(compileFace(music),compileFace(live))
assert.deepEqual(compileFace(live),compileFace({words:[word('Me',0,.5)]}))
assert.equal(sampleFace(compileFace({...music,offset:-5.2}),0).EI,1)
assert.equal(sampleFace(compileFace({poses:[pose('FV')],offset:.4}),.2).FV,0)

// Estimated timing is clipped around manual overrides, even over multiple words.
const data={words:[word('o',1,2),word('a',0,1)],poses:[pose('EI',.2,.3),pose('REST',.5,1.5)]}
const before=structuredClone(data)
const fixed=compileFace(data)
assert.deepEqual(data,before)
assert.deepEqual(fixed.poses,[pose('A',0,.2),pose('EI',.2,.3),pose('A',.3,.5),pose('REST',.5,1.5),pose('OU',1.5,2)])
for(const t of [.2,.25,.3]) assert.equal(sampleFace(fixed,t).EI,1)
for(const t of [.5,.9,1,1.45,1.5]) assert.deepEqual(sampleFace(fixed,t),neutral)
assert.equal(sampleFace(fixed,1.6).OU,1)
const heldA=compileFace({poses:[pose('A',0,.5),pose('A',.5,1)]})
assert.equal(sampleFace(heldA,.5).A,1)
const overlap=compileFace({poses:[pose('A',0,.1+.2),pose('MBP',.3,.4),pose('OU',.4,.9)]})
assert.equal(sampleFace(overlap,.32).MBP,1)
assert.equal(sampleFace(overlap,.39999).MBP,1)

// Independent expression channels, constant outside the first/last key, sparse keyframes.
const eyes=compileFace({offset:1,expressions:[
  {t:1,brow:1},{t:0,smile:-.5,brow:-1},{t:.6,blink:0},{t:.4,blink:0},{t:.5,blink:1},{t:.5,smile:.5}
]})
near(sampleFace(eyes,1.45).blink,.5)
assert.deepEqual(sampleFace(eyes,1.5),{...neutral,blink:1,smile:.5})
assert.deepEqual(sampleFace(eyes,0),{...neutral,brow:-1,smile:-.5})
assert.deepEqual(sampleFace(eyes,3),{...neutral,brow:1,smile:.5})

// Random seeks and smooth, bounded weights, including sub-frame corrections.
const performance=compileFace({words:[word('Vola',0,.56),word('via',.56,1)],
  poses:[pose('MBP',.35,.37),pose('A',.37,.371),pose('OU',.371,.43)],
  expressions:[{t:0,blink:0,brow:-1,smile:1},{t:.8,blink:1,brow:1,smile:-1}]})
const snapshots=Array.from({length:1001},(_,i)=>sampleFace(performance,i/1000))
for(let i=1000;i>=0;i--){
  const s=sampleFace(performance,i/1000)
  assert.deepEqual(s,snapshots[i])
  assert.ok(s.MBP+s.A+s.EI+s.OU+s.FV<=1+1e-9)
  for(const [key,v] of Object.entries(s)) assert.ok(v<=1 && v>=(['smile','brow'].includes(key)?-1:0))
}
for(const {t} of performance.mouth){
  const a=sampleFace(performance,t-1e-8),b=sampleFace(performance,t+1e-8)
  for(const k of ["MBP","A","EI","OU","FV"]) near(a[k],b[k])
}

for(const bad of [
  false,null,[],{word:[]},{words:'text'},{words:[null]},{words:[word('')]},
  {words:[word('c',1,0)]},{words:[word('a'),word('b',.5,1.5)]},
  {poses:[pose('X')]},{poses:[pose('A',0,NaN)]},{poses:[pose('MBP',1,1)]},
  {poses:[pose('A'),pose('FV',.5,1.5)]},{offset:Infinity},{offset:'0'},
  {expressions:[{t:1}]},{expressions:[{t:0,blink:-1}]},{expressions:[{t:0,brow:1.1}]},
  {expressions:[{t:NaN,brow:1}]},{expressions:[{t:0,smile:0},{t:0,smile:1}]}
]) assert.throws(()=>compileFace(bad),/face/)
assert.throws(()=>sampleFace(eyes,NaN),/face time/)
console.log('✓ Face timing, Italian visemes, local corrections, expressions, validation and random seeks')
