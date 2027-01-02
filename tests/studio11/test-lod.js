import test from 'node:test'
import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/lod.js'

const camera = {eye:[0,0,0],target:[0,0,-1],up:[0,1,0],fov:90}
const levels = [{minPixels:0,triangles:10},{minPixels:100,triangles:40},{minPixels:200,triangles:100}]
const base = {camera,size:[1000,1000],near:1,far:50,triangleBudget:1000,levels}
const sphere = (id,x,y,depth,radius=1) => ({id,center:[x,y,-depth],radius})
const select = (objects,patch={}) => run({...base,objects,...patch})
const one = (object,patch) => select([object],patch).objects[0]
const close = (x,y) => assert.ok(Math.abs(x-y)<1e-8, x+' vs '+y)

test('esempio, stato esplicito, serializzazione senza mutazioni', () => {
  const snapshot = structuredClone(example)
  const r = run(example)
  assert.deepEqual(r.levels,{body:2,ring:1,back:null})
  assert.equal(r.estimates.triangles,4500)
  assert.deepEqual(r,JSON.parse(JSON.stringify(r)))
  assert.deepEqual(run({...example,previous:r.levels}),r)
  assert.deepEqual(example,snapshot)
  assert.deepEqual(select([]).levels,{})
})

test('diametro prospettico in asse e fuori asse, FOV verticale e risoluzione', () => {
  const target = sphere('a',0,0,10)
  const a = one(target)
  close(a.diameterPx,1000/Math.sqrt(99))
  close(one(sphere('b',4,3,10)).diameterPx,1000*Math.sqrt(99+25)/99)
  close(one(target,{size:[2000,1000]}).diameterPx,a.diameterPx)
  close(one(target,{camera:{...camera,fov:60}}).diameterPx,a.diameterPx*Math.sqrt(3))
  assert.equal(one(target,{size:[500,500]}).level,0)
  assert.equal(one(target,{size:[2000,2000]}).level,2)
  const {size,...rest}=base
  assert.deepEqual(run({...rest,width:1000,height:1000,objects:[target]}).objects,[a])
})

test('piani laterali tangenti, rapporto di aspetto e camera orientata', () => {
  const edge = 10+Math.SQRT2
  for (const sign of [-1,1]) {
    assert.ok(one(sphere('a',sign*edge,0,10)).visible)
    assert.ok(one(sphere('a',0,sign*edge,10)).visible)
    assert.ok(!one(sphere('a',0,sign*(edge+.001),10)).visible)
    assert.ok(!one(sphere('a',sign*(edge+.001),0,10)).visible)
  }
  assert.ok(one(sphere('a',21,0,10),{size:[2000,1000]}).visible)
  assert.ok(!one(sphere('a',21,0,10),{size:[1000,2000]}).visible)
  const turned = {eye:[1,2,3],target:[6,2,3],up:[0,2,1],fov:90}
  close(one(sphere('a',11,2,-3),{camera:turned}).depth,10)
  assert.ok(!one(sphere('a',-3,2,-3),{camera:turned}).visible)
})

test('near conservativo, camera dentro la sfera e taglio lontano', () => {
  const r=select([
    sphere('near',0,0,.9,.1),sphere('inside',0,0,-.5,2),
    sphere('before',0,0,.89,.1),sphere('far',0,0,51),sphere('past',0,0,51.01)
  ])
  assert.deepEqual(r.levels,{near:2,inside:2,before:null,far:0,past:null})
  for (const row of r.objects.slice(0,2)) {
    assert.ok(row.nearIntersection)
    close(row.diameterPx,Math.SQRT2*1000)
  }
  const clipped = one(sphere('tiny',0,0,1,.00001),{size:[16,16]})
  assert.equal(clipped.desiredLevel,2)
  assert.equal(clipped.level,2)
  assert.deepEqual(JSON.parse(JSON.stringify(r)),r)
})

test('isteresi simmetrica con soglie 90 e 110 pixel, senza memoria implicita', () => {
  const at = (px,previous={}) => select([sphere('a',0,0,Math.hypot(1000/px,1))],{previous})
  let p = at(95)
  assert.equal(p.levels.a,0)
  for (const [px,want] of [[105,0],[109,0],[111,1],[95,1],[91,1],[89,0]]) {
    p=at(px,p.levels)
    assert.equal(p.levels.a,want)
  }
  assert.equal(at(105).levels.a,1)
  assert.equal(at(95).levels.a,0)
  assert.equal(at(105,{a:null,old:1}).levels.a,1)
  assert.equal(select([sphere('a',0,0,10)],{previous:{a:0},hysteresis:0}).levels.a,1)
})

test('prima le basi, poi gli aumenti di dettaglio e la priorità vicino alla camera', () => {
  const objects=[sphere('a',0,0,3),sphere('b',0,0,7),sphere('z',0,0,1,.01)]
  const at = triangleBudget => select(objects,{triangleBudget})
  assert.deepEqual(at(10).levels,{a:null,b:null,z:0})
  assert.deepEqual(at(30).levels,{a:0,b:0,z:0})
  assert.deepEqual(at(60).levels,{a:0,b:0,z:1})
  assert.equal(at(60).estimates.reduced,3)
  assert.equal(at(60).estimates.minimumTriangles,30)
  assert.equal(at(60).estimates.requestedTriangles,240)
  assert.equal(at(0).estimates.skipped,3)
  assert.equal(at(0).estimates.culled,0)
  assert.equal(at(0).objects[0].visible,true)
  const same = [sphere('b',0,0,8),sphere('a',0,0,8)]
  assert.deepEqual(select(same,{triangleBudget:50}).levels,{a:1,b:0})
  assert.deepEqual(select(same,{triangleBudget:50,previous:{b:1,a:0}}).levels,{a:0,b:1})
})

test('tabelle locali, priorità deterministica e tetto rigido anche con budget minimo', () => {
  const objects = Array.from({length:64},(_,i)=>sphere('s'+i,i%5,i%7,2+i%20))
  objects[0].levels=[{minPixels:0,triangles:1},{minPixels:12,triangles:1000}]
  for (const triangleBudget of [0,1,9,10,20,639,1000,2571,5000,100000]) {
    const r=select(objects,{triangleBudget})
    assert.deepEqual(r.levels,select(objects.slice().reverse(),{triangleBudget}).levels)
    const sum = r.objects.reduce((acc,p)=>acc+p.triangles,0)
    assert.equal(r.estimates.triangles,sum)
    assert.ok(sum<=triangleBudget)
    assert.equal(r.estimates.remainingTriangles,triangleBudget-sum)
    assert.equal(r.estimates.drawn+r.estimates.skipped+r.estimates.culled,objects.length)
    for (const p of r.objects) if (p.level!==null) assert.ok(p.level<=p.desiredLevel)
  }
})

test('rifiuta JSON ambiguo, camera degenere, soglie incoerenti e dati fuori limite', () => {
  const a = sphere('a',0,0,10)
  for (const patch of [
    {unknown:true},{width:1},{size:[0,5]},{size:[1,,2]},{near:0},{near:50},
    {far:Infinity},{triangleBudget:1.2},{triangleBudget:-1},{hysteresis:.6},
    {camera:{...camera,up:[0,0,1]}},{camera:{...camera,target:[0,0,0]}},
    {camera:{...camera,fov:180}},{objects:[a,a]},{objects:[{...a,radius:0}]},
    {objects:[{...a,center:[0,0,NaN]}]},{objects:[{...a,center:[0,,0]}]},
    {objects:new Array(4097).fill(a)},{objects:[{...a,id:'__proto__'}]},
    {levels:[]},{levels:levels.slice(1)},{levels:[levels[0],levels[0]]},
    {levels:[levels[0],{minPixels:3,triangles:1}]},{previous:{a:3}},
    {previous:{a:'1'}},{previous:{get a(){assert.fail('getter')}}},
    {objects:[{...a,get center(){assert.fail('getter')}}]}
  ]) assert.throws(()=>select([a],patch),/lod:/)
})
