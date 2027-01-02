import assert from 'node:assert/strict'
import {handoff,suggestions} from '../../live/monitor/discover.js'

const data=text=>JSON.parse(text.split('\n').at(-1))
const base={kind:'work',project:'studio',draft:'bozza',revision:4,work:'presa',version:2,
 frame:0,sourceFrame:125,fps:25,shot:{id:'s3',first:125,frames:40,off:false},
 audio:{project:'ritmo',version:'v2',from:0,bpm:96}}
const cloud={kind:'cloud',file:'assets/oggetto.rvp',part:0,project:'studio',point:{index:0,part:0,position:[0,-2,3]}}
const demo={kind:'demo',view:{turn:20,tilt:0,size:75,open:0}}
const stroke=Array.from({length:1200},(_,i)=>({x:i/1200,y:0,pressure:.5,tiltX:0,tiltY:4}))
const drawing={kind:'drawing',stroke}
const off={...base,shot:{...base.shot,off:true}}
for(const c of [base,cloud,demo,drawing,off,{kind:'drawing'},{kind:'cloud'},{}]){
 const before=structuredClone(c)
 const choices=suggestions(c)
 assert.ok(choices.length>0&&choices.length<=3)
 assert.equal(new Set(choices.map(x=>x.label)).size,choices.length)
 for(const {label,prompt} of choices){
  assert.ok(label&&prompt)
  const text=handoff(c,prompt)
  assert.ok(text.includes(prompt))
  assert.match(text,prompt.startsWith('Su una copia,')?/Conserva gli originali/:/sola lettura|Solo lettura/i)
  assert.ok(text.length<950)
 }
 assert.deepEqual(c,before)
}
assert.deepEqual(data(handoff(base)),base)
assert.deepEqual(data(handoff(cloud)),cloud)
assert.match(handoff(cloud),/particle_catalog/)
assert.match(handoff(off),/esclusa/)
assert.match(handoff({...base,revision:0}),/non salvata/)
const stale=handoff({...base,...demo,file:cloud.file,point:cloud.point,stroke},'Cambia forma')
assert.deepEqual(data(stale),demo)
assert.match(stale,/demo, senza progetto reale/)
const gesture=handoff(drawing)
assert.match(gesture,/browser/)
assert.equal(data(gesture).stroke.count,1200)
assert.deepEqual(data(gesture).stroke.samples.at(-1),stroke.at(-1))
assert.deepEqual(data(handoff({...drawing,stroke:[stroke[0]]})).stroke.samples,[stroke[0]])
const custom=handoff({...base,url:'private',audio:{...base.audio,path:'private'},project:'note\n"test"'},'Sposta solo la lampada')
assert.match(custom,/Sposta solo la lampada/)
assert.match(custom,/nuova copia/)
assert.doesNotMatch(custom,/private/)
assert.equal(data(custom).project,'note\n"test"')
console.log('Monitor discovery OK · contextual prompts, bounded samples, original references, demo isolation')
