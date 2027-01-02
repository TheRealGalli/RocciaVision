import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sweepContacts} from '../../engine/solids/sweep.js'

const ball={id:'a'}, other={id:'b'}
const line=(id,keys,ease='linear')=>({path:'objects.'+id+'.center',keys,ease})
const scene=(objects,tracks=[])=>normalizeScene({duration:1,fps:2,objects,tracks})
const sweep=(objects,tracks)=>sweepContacts(scene(objects,tracks))
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-12,x+' != '+y)

// Both exposed frames miss the entire crossing. The first and last values
// of the track override the base position throughout the rest of the film.
const moving=y=>line('b',[[.125,[-4,y,0]],[.375,[4,y,0]]])
const source=scene([ball,other],[moving(0)])
const before=JSON.stringify(source)
const hit=sweepContacts(source)
assert.equal(hit.contactPairs,1)
assert.equal(hit.totalPairs,3)
assert.equal(hit.checkedPairs,3)
assert.equal(hit.segments,7)
assert.equal(hit.truncated,false)
assert.deepEqual(hit.contacts,[{pair:['a','b'],entrySeconds:.21875,closestSeconds:.25,gap:-1}])
assert.equal(JSON.stringify(source),before)
assert.deepEqual(hit,sweepContacts(source))
assert.deepEqual(JSON.parse(JSON.stringify(hit)),hit)
const tangent=sweep([ball,other],[moving(1)]).contacts[0]
assert.equal(tangent.entrySeconds,.25)
assert.equal(tangent.gap,0)
assert.equal(sweep([ball,other],[moving(1.00000001)]).contactPairs,0)
assert.equal(sweep([ball,{...other,center:[1,0,0]}]).contacts[0].entrySeconds,0)
assert.equal(sweep([ball,other]).contacts[0].closestSeconds,0)
assert.equal(sweep([ball,other],[line('a',[[.4,[3,0,0]]])]).contactPairs,0)
const slow=sweep([ball,other],[line('a',[[0,[1.00000000003,0,0]],[1,[.99999999993,0,0]]])])
near(slow.contacts[0].entrySeconds,.3)
const end=sweep([ball,other],[line('a',[[0,[3,0,0]],[1,[1,0,0]]])]).contacts[0]
assert.equal(end.entrySeconds,1)
assert.equal(end.closestSeconds,1)

// The first contact occurs on the first pass, the minimum on the second.
// Only the union of both tracks' key times decomposes this motion correctly.
const turns=sweep([ball,other],[
  line('a',[[0,[0,0,0]],[.5,[1,0,0]],[1,[2,0,0]]]),
  line('b',[[0,[2,0,0]],[.25,[1.25,0,0]],[.5,[3,0,0]],[1,[1,0,0]]])
])
assert.equal(turns.contactPairs,1)
near(turns.contacts[0].entrySeconds,.2)
near(turns.contacts[0].closestSeconds,5/6)
near(turns.contacts[0].gap,-1)

const camera=sweep([ball],[{path:'camera.eye',keys:[[0,[0,0,2]],[1,[0,0,-2]]]}])
assert.deepEqual(camera.contacts,[{pair:['camera.eye','a'],entrySeconds:.375,closestSeconds:.5,gap:-.5}])
const tiny={size:[.0001,.0001,.0001]}
const far=sweep([{...ball,...tiny},{...other,...tiny}],[
  line('a',[[0,[-1e6,0,0]],[1,[1e6,0,0]]])])
near(far.contacts[0].entrySeconds,.5-.0001/2e6)
assert.equal(far.contacts[0].gap,-.0001)

const skipped=sweep([ball,other,{id:'c',shape:'box'},{id:'d',size:[1,2,1]},{id:'e'}],[
  line('a',[[0,[1,0,1]]],'hold'),line('b',[[0,[0,0,0]]],'smooth'),
  {path:'objects.e.size',keys:[[0,[1,1,1]]]},
  {path:'camera.eye',keys:[[0,[0,0,5]]],ease:'hold'}])
assert.equal(skipped.spheres,0)
assert.equal(skipped.camera,false)
assert.equal(skipped.totalPairs,0)
assert.equal(skipped.excluded.count,6)
assert.deepEqual(skipped.excluded.byReason,{shape:1,ellipsoid:1,'size-track':1,hold:2,smooth:1})
assert.deepEqual(skipped,JSON.parse(JSON.stringify(skipped)))

// Count every eligible pair while only retaining the earliest eight.
const objects=Array.from({length:512},(_,i)=>({id:'s'+i}))
const dense=sweep(objects)
assert.equal(dense.contactPairs,512*511/2)
assert.equal(dense.checkedPairs,dense.totalPairs)
assert.equal(dense.contacts.length,8)
assert.equal(dense.truncated,false)
const blocked=sweep(objects.map(o=>({...o,shape:'box'})))
assert.equal(blocked.excluded.count,512)
assert.equal(blocked.excluded.examples.length,8)
const ordered=sweep(objects.slice(0,12).map((o,i)=>({...o,center:[i*2,0,0]})),[
  line('s0',[[0,[24,0,0]],[1,[0,0,0]]])])
assert.equal(ordered.contactPairs,11)
assert.deepEqual(ordered.contacts.map(c=>c.pair[1]),['s11','s10','s9','s8','s7','s6','s5','s4'])
const busy=sweep(objects,[line('s0',Array.from({length:1025},(_,i)=>[i/1024,[0,0,0]]))])
assert.equal(busy.truncated,true)
assert.equal(busy.segments,busy.segmentLimit)
assert.ok(busy.checkedPairs<busy.totalPairs)
assert.equal(busy.contactPairs,busy.checkedPairs-512)
assert.ok(JSON.stringify(busy).length<1600)
