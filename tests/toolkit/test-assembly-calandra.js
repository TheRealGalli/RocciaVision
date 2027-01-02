import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { run } from '../../engine/toolkit/assembly.js'
import { build } from '../../engine/solids/build.js'
import { normalizeScene } from '../../engine/solids/schema.js'
import { buildWorld, prepare } from '../../engine/solids/geometry.js'
import { cameraBasis } from '../../engine/solids/cpu-camera.js'

const guide = await readFile(new URL('../../guides/toolkit-assembly-calandra.md', import.meta.url), 'utf8')
const spec = JSON.parse(guide.match(/\x60{3}json\n([\s\S]*?)\n\x60{3}/)[1])
const near = (a,b,tol=1e-10) => assert.ok(Math.abs(a-b) <= tol, a + ' invece di ' + b)
const xyz = (v,expected) => expected.forEach((n,i) => near(v[i], n))
const nominal = run(spec.assembly)
const model = (params,solids = true) => run({
  ...spec.assembly, params:{...spec.assembly.params,...params}, solids
})

test('Riva 96 · build della ricetta, scena serializzabile, ID e misure dei solidi', async () => {
  const snapshot = structuredClone(spec)
  const {scene,idMap} = await build(spec)
  assert.deepEqual(spec,snapshot)
  assert.equal(scene.schema,'roccia.solids/1')
  assert.deepEqual(normalizeScene(JSON.parse(JSON.stringify(scene))),scene)
  assert.equal(nominal.count,82)
  assert.equal(nominal.joints.length,4)
  assert.equal(nominal.checks.length,6)
  assert.ok(nominal.pass)
  xyz(nominal.bounds.min,[-73,0,-28])
  xyz(nominal.bounds.max,[110,123,28])
  assert.deepEqual(model({}).solids.scene.objects,scene.objects)
  const parts = new Map(scene.objects.map(o => [o.id,o]))
  assert.equal(parts.size,nominal.count)
  for (const o of nominal.objects) {
    const solid = parts.get(idMap[o.id])
    assert.equal(solid.shape,o.shape)
    xyz(solid.center,o.center.map(x=>x/1000))
    xyz(solid.size,o.size.map(x=>x/1000))
    xyz(solid.rotation,o.rotation)
  }
  // The actual shape bounds include the native numerical padding.
  const boxes = scene.objects.map(prepare)
  const {forward,right,up,step} = cameraBasis(scene.camera,...scene.size)
  const [width,height] = scene.size
  for (let k=0;k<3;k++) {
    near(Math.min(...boxes.map(b=>b.lo[k])),nominal.bounds.min[k]/1000,1e-13)
    near(Math.max(...boxes.map(b=>b.hi[k])),nominal.bounds.max[k]/1000,1e-13)
  }
  for (const {lo,hi} of boxes) for (let i=0;i<8;i++) {
    const p = lo.map((v,k)=>((i & (1<<k)) ? hi[k] : v) - scene.camera.eye[k])
    const dot = axis => axis.reduce((s,n,k)=>s+n*p[k],0)
    const depth = dot(forward)
    assert.ok(depth > 0)
    assert.ok(Math.abs(dot(right)) < .48*width*step*depth)
    assert.ok(Math.abs(dot(up)) < .48*height*step*depth)
  }
})

test('Riva 96 · posizioni limite, assi, manovella, puntali e luce misurata sui rulli', () => {
  const reference = model({}).solids.idMap
  for (const [gap,phase] of [[0,0],[.5,90],[3,-38],[8,-90],[8,180],[3,360],[3,-38]]) {
    const {joints,checks,pass,solids:{scene,idMap},bounds} = model({gap,phase})
    assert.ok(pass)
    assert.deepEqual(idMap,reference)
    const get = id => scene.objects.find(o=>o.id===idMap[id])
    for (const check of checks.slice(0,4)) {
      near(check.value,.1)
      near(check.overlap,14)
    }
    const [left,right,drive,slide] = joints
    near(left.value,-180*gap)
    near(right.value,left.value)
    xyz(drive.axis,[1,0,0])
    xyz(drive.pivot,[0,45,0])
    xyz(slide.axis,[0,1,0])
    near(slide.value,gap)
    const angle = phase*Math.PI/180
    xyz(get('drive/handle').center,[.093,.045-.026*Math.cos(angle),-.026*Math.sin(angle)])
    for (const index of [0,1]) {
      const stem = get('slide/pusher['+index+']')
      near(stem.center[1]-stem.size[1]/2,.085+gap/1000)
      near(stem.center[1]+stem.size[1]/2,.104)
    }
    const lower = get('drive/roller/drum'), upper = get('slide/roller/drum')
    const lowHit = buildWorld([lower]).hit(lower.center,[0,1,0])
    const highHit = buildWorld([upper]).hit(upper.center,[0,-1,0])
    near(lowHit.point[1],.059)
    near(highHit.point[1]-lowHit.point[1],gap/1000,1e-13)
    // The arm sweeps beyond the bed in Z near +/-90 degrees.
    if (Math.abs(phase) === 90) near(bounds.size[2],59)
  }
})

test('Riva 96 · rifiuto delle pose fuori corsa e delle interferenze in fase di costruzione', async () => {
  for (const params of [{gap:-.01},{gap:8.01},{phase:361},{phase:-361}])
    assert.throws(()=>model(params),/fuori corsa/)
  const bad = structuredClone(spec)
  bad.assembly.params.bore = 3.95
  const report = run(bad.assembly)
  assert.equal(report.pass,false)
  assert.ok(report.checks.slice(0,4).every(row=>row.status==='interference'))
  await assert.rejects(build(bad),/assembly checks failed/)
})

test('boccola · soglia dei solidi in tre unità anche dopo sottrazione di raggi', () => {
  for (const [unit,k] of [['mm',1],['cm',.1],['m',.001]]) {
    const sleeve = width => run({unit,solids:true,objects:[{
      id:'hub',shape:'sleeve',innerRadius:10*k,outerRadius:(10+width)/Math.cos(Math.PI/12)*k,
      height:8*k,segments:12
    }]})
    const converted = sleeve(.1)
    for (const o of converted.solids.scene.objects) near(o.size[0],.0001,1e-17)
    assert.throws(()=>sleeve(.09999),/0.1 mm/)
    near(sleeve(.10001).solids.scene.objects[0].size[0],.00010001,1e-17)
    const thin = .1*k*(1-16*Number.EPSILON)
    assert.throws(()=>run({unit,solids:true,objects:[{id:'shim',shape:'box',size:[thin,1,1]}]}),/0.1 mm/)
  }
})
