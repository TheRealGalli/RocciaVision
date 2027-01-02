import test from 'node:test'
import assert from 'node:assert/strict'
import {compileHabitat, instantiateHabitat} from '../../engine/machine/habitat.js'

const spec = {seed:0,count:320,bounds:[-24,-20,24,20],path:[[-14,-8],[3,-8],[3,12]],clearance:2,spacing:1.5}
const clamp = (x,a,b) => Math.min(b, Math.max(a,x))
const model = new Float32Array([
  1,2,0,.75, 1,0,0,.5, 1,0,.25,0,
  0,1,1,.25, 0,0,1,1, 0,1,.5,3
])
const inst = {id:'a',position:[0,0,0],yaw:0,scale:1}
const other = {id:'b',position:[2,3,4],yaw:Math.PI/2,scale:2}

test('riproducibilità, prefisso, rilievo e limiti delle trasformazioni', () => {
  const saved = structuredClone(spec)
  const a = compileHabitat(spec)
  assert.deepEqual(a,compileHabitat(structuredClone(spec)))
  assert.deepEqual(a.slice(0,40),compileHabitat({...spec,count:40}))
  assert.notDeepEqual(a,compileHabitat({...spec,seed:'bosco'}))
  assert.deepEqual(saved,spec)
  assert.equal(new Set(a.map(i => i.id)).size,spec.count)
  assert.ok(new Set(a.map(i => i.position[1])).size > 1)
  for (const {position:[x,y,z],yaw,scale} of a) {
    assert.ok(x >= -24 && x <= 24 && z >= -20 && z <= 20 && Math.abs(y) <= 1.65)
    assert.ok(yaw >= 0 && yaw < 2*Math.PI && scale >= .8 && scale <= 1.2)
  }
  assert.deepEqual(compileHabitat({...spec,count:0}),[])
  assert.equal(instantiateHabitat(model,a).length,model.length*spec.count)
})

test('fascia di rispetto lungo i segmenti e alle estremità, controllo indipendente di ogni coppia', () => {
  const a = compileHabitat(spec)
  for (let i=0; i<a.length; i++) {
    const [x,,z] = a[i].position
    assert.ok(Math.hypot(x-clamp(x,-14,3),z+8) >= spec.clearance)
    assert.ok(Math.hypot(x-3,z-clamp(z,-8,12)) >= spec.clearance)
    for (let j=0; j<i; j++) {
      const [u,,v] = a[j].position
      assert.ok(Math.hypot(x-u,z-v) >= spec.spacing)
    }
  }
})

test('sentiero obliquo, vertice ripetuto e aree sature', () => {
  const path = [[-30,-30],[0,0],[0,0],[30,30]]
  for (const {position:[x,,z]} of compileHabitat({...spec,path}))
    assert.ok(Math.abs(z-x)/Math.SQRT2 >= spec.clearance)
  assert.throws(() => compileHabitat({...spec,bounds:[0,0,1,1],path:[],count:2}), /placed 1\/2/)
  assert.throws(() => compileHabitat({...spec,clearance:100,count:1}), /placed 0\/1/)
})

test('rotazione +Y, scala uniforme, normali, materiali e ID distinti', () => {
  const copy = model.slice()
  const out = instantiateHabitat(model,[inst,other],{maxPoints:4})
  assert.ok(out instanceof Float32Array)
  assert.deepEqual(out.slice(0,24),model)
  assert.deepEqual([...out.slice(24,28)],[2,7,2,.75])
  assert.deepEqual([...out.slice(36,40)],[4,5,4,.25])
  assert.ok(Math.abs(out[28]) < 1e-7 && out[29] === 0 && out[30] === -1)
  assert.ok(out[40] === 1 && out[41] === 0 && Math.abs(out[42]) < 1e-7)
  assert.deepEqual([...out.slice(31,36)],[.5,1,0,.25,4])
  assert.deepEqual([...out.slice(43,48)],[1,0,1,.5,7])
  assert.deepEqual(model,copy)
  assert.equal(instantiateHabitat(model,[]).length,0)
})

test('budget vincolante, coordinate e parti compatibili con Vision', () => {
  for (const maxPoints of [0,1.5,NaN,Infinity,1_000_001,3])
    assert.throws(() => instantiateHabitat(model,[inst,other],{maxPoints}), /maxPoints/)
  assert.throws(() => instantiateHabitat(model,[inst,inst]), /unique/)
  assert.throws(() => instantiateHabitat(model,[{...inst,position:[900,0,0]}]), /900/)
  assert.throws(() => instantiateHabitat(model,[{...inst,scale:-1}]), /scale/)
  assert.throws(() => instantiateHabitat(model.slice(1),[inst]), /12/)
  for (const [k,v] of [[0,Infinity],[3,NaN],[4,0],[7,2],[9,-1],[11,1.5],[11,0xffffff]]) {
    const broken = model.slice()
    broken[k] = v
    assert.throws(() => instantiateHabitat(broken,[inst,other]), /habitat/)
  }
})

test('input JSON rigorosi, senza conversioni implicite né esecuzione di getter', () => {
  for (const patch of [{count:10001},{count:-1},{seed:2.5},{seed:''},{bounds:[0,0,0,1]},
    {path:[[0,1]]},{path:[[0,1],[2,Infinity]]},{path:[,]},{spacing:'1'},{spacing:0},
    {clearance:-1},{clearance:NaN},{other:true}])
    assert.throws(() => compileHabitat({...spec,...patch}), /habitat/)
  assert.throws(() => compileHabitat({...spec,get count(){assert.fail('getter')}}), /accessor/)
  const bounds = Object.defineProperty([...spec.bounds],0,{get(){assert.fail('getter')}})
  assert.throws(() => compileHabitat({...spec,bounds}), /dense/)
})
