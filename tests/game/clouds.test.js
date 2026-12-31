import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {loadClouds,fitParts} from '../../engine/game/clouds.js'
import {writeParticleRows, readParticles} from '../../engine/particle-pack.js'
import {strokeCloud} from '../../engine/stroke-cloud.js'
import {parametricCloud} from '../../engine/parametric-cloud.js'

const strokes = [{part:7, points:[[0,1,2],[3,4,5]]}, {part:33, points:[[1,0],[4,2]]}]
const surface = {grid:8, parametric:[{part:99, position:['u','v','u*v']}]}
function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vision-game-test-'))
  t.after(() => fs.rmSync(root,{recursive:true,force:true}))
  fs.mkdirSync(path.join(root,'assets'))
  return root
}

test('inline native rows, stable LODs, aliases, no disk writes', async t => {
  const base = fixture(t)
  const map = await loadClouds(base, {
    low:{source:{strokes,coverParts:true},count:100},
    high:{source:{coverParts:true,strokes},count:300},
    copy:{source:{strokes,coverParts:true},count:100},
    patch:{source:surface,count:200},
    small:{source:surface,count:101}
  },{maxBytes:48*500})
  assert.deepEqual([...map.keys()], ['low','high','copy','patch','small'])
  assert.equal(map.get('low'), map.get('copy'))
  assert.equal(map.get('high').buffer, map.get('low').buffer)
  assert.deepEqual(map.get('low'),strokeCloud({strokes,coverParts:true},100))
  assert.deepEqual(map.get('small'),parametricCloud(surface,101))
  assert.equal(map.get('small').buffer,map.get('patch').buffer)
  assert.deepEqual(fs.readdirSync(base),['assets'])
  assert.deepEqual(fs.readdirSync(path.join(base,'assets')),[])
})

for (const storage of ['raw','exact','compact']) test('native '+storage+' verifies all blocks even for a prefix', async t => {
  const base = fixture(t), source = 'assets/check.rvp', file = path.join(base,source)
  const rows = strokeCloud({strokes},5000)
  writeParticleRows(base,source,rows,{storage})
  const map = await loadClouds(base, {
    first:{source,count:128}, all:{source}, capped:{source,count:7000}
  }, {maxBytes:48*5000})
  assert.equal(map.get('all'),map.get('capped'))
  assert.equal(map.get('first').buffer,map.get('all').buffer)
  assert.deepEqual(map.get('all'),readParticles(file))
  assert.deepEqual(map.get('first'),readParticles(file,128))
  assert.equal(map.get('first')[11],7)
  const data = fs.readFileSync(file)
  data[data.length-1] ^= 1
  fs.writeFileSync(file,data)
  await assert.rejects(loadClouds(base,{prefix:{source,count:100}}),/damaged payload/)
})

test('asset scope and regular file requirement', async t => {
  const base = fixture(t), source = 'file.rvp'
  writeParticleRows(base,source,strokeCloud({strokes},100))
  const link = path.join(base,'assets','link.rvp')
  fs.symlinkSync(path.join(base,source),link)
  fs.symlinkSync(base,path.join(base,'assets','nested'),'dir')
  for (const s of [source,'assets/../file.rvp','assets/..\\file.rvp','assets/link.rvp',
    'assets/nested/file.rvp','assets/xyz.obj',path.join(base,source)]) {
    await assert.rejects(loadClouds(base,{entry:{source:s}}), /assets/)
  }
})

test('preflight size, counts and source schema', async () => {
  const entry = {source:{strokes},count:100}
  await assert.rejects(loadClouds('.', {
    invalidGeometry:{source:{strokes:[]},count:100}, entry
  },{maxBytes:48*200-1}), /maxBytes/)
  for (const count of [NaN,Infinity,-5,0,1,99,100.1,2000001,null,'100'])
    await assert.rejects(loadClouds('.',{entry:{...entry,count}}),/count/)
  for (const source of [null,[],{objects:[]},{strokes,parametric:[]},{strokes,extra:1},
    {strokes:[{points:[[0,0],[2,NaN]]}]},{parametric:[{position:['u','v','unknown']}] }])
    await assert.rejects(loadClouds('.',{entry:{source,count:100}}))
  assert.equal((await loadClouds('.',{item:{source:{strokes}}})).get('item').length,32768*12)
  await assert.rejects(loadClouds('.',{item:{source:{strokes},count:1048577}}),/maxBytes/)
})

test('fitParts subdivides a ring while preserving its hole, part identity and shared LOD rows',()=>{
  const rows=strokeCloud({strokes:[
    {part:7,ellipse:{center:[30,20,-5],radii:[100,100]},width:0},
    {part:8,points:[[-400,-30,4],[-400,30,4]],width:0}
  ]},8192)
  const original=rows.slice()
  const specs=[{id:7,health:25,sphereCount:16},{id:8,sphereCount:4}]
  const [ring,bar]=fitParts(rows,specs)
  assert.deepEqual(fitParts(rows,specs),[ring,bar])
  assert.deepEqual(rows,original)
  assert.deepEqual(specs,[{id:7,health:25,sphereCount:16},{id:8,sphereCount:4}])
  const {spheres,...main}=ring
  assert.deepEqual(main,fitParts(rows,[{id:7,health:25}])[0])
  assert.equal(spheres.length,16)
  assert.equal(bar.spheres.length,4)
  for(const {anchor:[x,y],radius} of spheres)assert.ok(Math.hypot(x-30,y-20)>radius+50)
  for(const {anchor} of bar.spheres)assert.equal(anchor[0],-400)
  for(let i=0;i<rows.length;i+=12){
    const hits=rows[i+11]===7?spheres:bar.spheres
    assert.ok(hits.some(({anchor:a,radius})=>Math.hypot(rows[i]-a[0],rows[i+1]-a[1],rows[i+2]-a[2])<=radius+1e-10))
  }
})

test('coincident and isolated points yield only nonempty groups, with stable author overrides',()=>{
  const rows=new Float32Array(12*64)
  rows[2]=30
  const spec={id:0,anchor:[3,2,1],radius:200,multiplier:3}
  const [part]=fitParts(rows,[{...spec,sphereCount:64}])
  assert.deepEqual(part,{...spec,spheres:[
    {anchor:[0,0,0],radius:.001},
    {anchor:[0,0,30],radius:.001}
  ]})
  assert.deepEqual(fitParts(rows,[{...spec,sphereCount:1}]),[spec])
  const explicit={...spec,spheres:[{anchor:[5,0,0],radius:7}]}
  assert.deepEqual(fitParts(rows,[explicit]),[explicit])
  rows[2]=0
  assert.deepEqual(fitParts(rows,[{id:0,sphereCount:2}])[0].spheres,[{anchor:[0,0,0],radius:.001}])
})

test('fitParts rejects invalid subdivision counts, ambiguous spheres and nonfinite positions',()=>{
  const rows=new Float32Array(12)
  for(const sphereCount of [null,NaN,Infinity,-5,0,1.5,65,'2'])
    assert.throws(()=>fitParts(rows,[{id:0,sphereCount}]),/sphereCount/)
  for(const sphereCount of [1,2])
    assert.throws(()=>fitParts(rows,[{id:0,sphereCount,spheres:[]}]),/sphereCount/)
  rows[1]=Infinity
  assert.throws(()=>fitParts(rows,[{id:0,sphereCount:8}]),/invalid point/)
})
