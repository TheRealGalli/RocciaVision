import assert from 'node:assert/strict'
import {GestureSignals} from '../../engine/realtime/signals.js'
const p=(x,id='cursor-1')=>({id,x,y:.25})
const b={point:'wrist',name:'turn',property:'x',range:[1,0],smoothing:.1}
function trace(fps){
 const s=new GestureSignals([b])
 s.update(0,[p(1,'wrist')])
 let value
 for(let i=1;i<=fps;i++)value=s.update(i/fps,[p(0,'wrist')])
 assert.ok(Math.abs(value.turn-(1-Math.exp(-10)))<1e-12)
 value.turn=99
 assert.ok(s.update(1.1,[]).turn<.69)
 assert.throws(()=>s.update(1,[]))
 s.reset()
 assert.equal(s.update(0,[p(.75,'wrist')]).turn,.25)
}
trace(24)
trace(60)
const s=new GestureSignals()
assert.deepEqual(s.update(0,[]),{turn:.5,tilt:.5,shape:.5,size:.65,energy:0})
s.reset()
const a=s.update(0,[p(1),p(.1,'left-index'),p(.9,'right-index')])
assert.equal(a.size,1)
assert.equal(a.turn,.1)
assert.ok(a.shape>.8)
s.reset()
s.update(0,[p(.8,'right-index')])
assert.equal(s.update(.1,[p(.1,'left-index'),p(.8,'right-index')]).turn,.8)
const fast=new GestureSignals([{...b,property:'speed',smoothing:0,rest:0,range:[0,2]}])
assert.equal(fast.update(0,[p(0,'wrist')]).turn,0)
assert.equal(fast.update(.1,[p(.1,'wrist')]).turn,.5)
assert.equal(fast.update(.4,[p(1,'wrist')]).turn,0)
fast.update(.45,[])
assert.equal(fast.update(.5,[p(0,'wrist')]).turn,0)
for(const invalid of [[],[b,b],Array(33),[null],...[{range:[0,0]},{property:'distance'},{rest:2},{smoothing:-.1},{name:'__proto__'},{other:'x'}].map(d=>[{...b,...d}])])
 assert.throws(()=>new GestureSignals(invalid))
console.log('Gesture signals OK · 24/60 Hz, hand priority, loss and reacquisition')
