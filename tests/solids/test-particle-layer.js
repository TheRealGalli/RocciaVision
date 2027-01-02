import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'particle-layer-')))
process.env.VISIONS_HOME=tmp
process.env.ROCCIA_AUTO_PREVIEW='0'
try {
  const {create,HOME}=await import('../../engine/project.js')
  assert.equal(HOME,tmp)
  const {particleLayer}=await import('../../engine/solids/particle-layer.js')
  const {normalizeScene}=await import('../../engine/solids/schema.js')
  const {sceneAt}=await import('../../engine/solids/motion.js')
  const {buildWorld}=await import('../../engine/solids/geometry.js')
  const {writeParticleRows}=await import('../../engine/particle-pack.js')
  const project='flecks',base=create(project)
  const scene=normalizeScene({duration:2,seed:77,objects:[{id:'floor',shape:'box',center:[0,-2,0]}],
    materials:{gold:{color:'#abcdef',metalness:.8}},tracks:[{path:'ambient',keys:[[0,1],[2,0]]}]})
  const original=structuredClone(scene)
  const rows=new Float32Array(9001*12)
  for(let i=0;i<9001;i++)
    rows.set([i%97,Math.floor(i/97),i/128,1,1,0,0,.75,1,128/255,0,i===9000?0xffffff:i%3],12*i)
  for(const storage of ['raw','exact','compact'])
    writeParticleRows(base,'assets/'+storage+'.rvp',rows,{storage})
  const file='assets/raw.rvp'
  const layer={file,part:0,count:81,seed:42,prefix:'amber',scale:.5,offset:[1,2,-3],radius:.05,
    drift:[0,.8,-1],spread:.25,start:.25,end:1.75}
  const call=(options={},s=scene)=>particleLayer(project,s,{...layer,...options})
  const first=await call()
  assert.deepEqual(first.report,{file,format:'rvp-1',part:0,total:9001,eligible:3000,
    added:81,animated:81,prefix:'amber',seed:42,materialsAdded:1})
  assert.deepEqual(first,await call())
  assert.deepEqual(first.scene,(await call({file:'assets/exact.rvp'})).scene)
  assert.deepEqual(scene,original)
  const ids=s=>s.objects.slice(1).map(o=>o.id)
  assert.equal(new Set(ids(first.scene)).size,81)
  assert.notDeepEqual(ids(first.scene),ids((await call({seed:43})).scene))
  assert.deepEqual(ids(first.scene),ids((await call({file:'assets/compact.rvp'})).scene))
  const larger=(await call({count:200})).scene
  assert.deepEqual(first.scene.objects,larger.objects.slice(0,82))
  assert.deepEqual(first.scene.tracks,larger.tracks.slice(0,82))
  assert.deepEqual(first.scene.materials,larger.materials)
  assert.ok(Object.isFrozen(first.scene))
  const start=sceneAt(first.scene,0),end=sceneAt(first.scene,2),mid=sceneAt(first.scene,1)
  assert.equal(end.ambient,0)
  for(const [i,o] of start.objects.entries()){
    if(!i)continue
    const index=Number(o.id.slice('amber-'.length))
    assert.equal(index%3,0)
    assert.equal(o.shape,'sphere')
    assert.deepEqual(o.center,layer.offset.map((v,k)=>v+.5*rows[index*12+k]))
    assert.deepEqual(o.size,[.1,.1,.1])
    assert.equal(first.scene.materials[o.material].color,'#ff8000')
    assert.equal(first.scene.materials[o.material].metalness,.75)
    const p=end.objects[i].center
    assert.ok(Math.hypot(...p.map((x,k)=>x-o.center[k]-layer.drift[k]))<=.250000001)
    for(let k=0;k<3;k++) assert.ok(Math.abs((p[k]+o.center[k])/2-mid.objects[i].center[k])<1e-10)
  }
  const sparse=await call({part:0xffffff,material:'gold',ease:'linear',spread:0})
  assert.equal(sparse.report.added,1)
  assert.equal(sparse.report.materialsAdded,0)
  assert.equal(sparse.scene.objects[1].id,'amber-9000')
  assert.equal(sparse.scene.objects[1].material,'gold')
  // An actual ray against the moving primitive, including a non-zero Z shift.
  const final=sceneAt(sparse.scene,2)
  const [x,y,z]=final.objects[1].center
  const hit=buildWorld(final.objects).hit([x,y,z+1],[0,0,-1],0,2)
  assert.equal(hit.index,1)
  assert.ok(Math.abs(hit.t-.95)<1e-9)
  const fixed=await particleLayer(project,scene,{file})
  assert.equal(fixed.report.seed,77)
  assert.equal(fixed.report.added,128)
  assert.equal(fixed.report.animated,0)
  assert.equal(fixed.report.eligible,9001)
  assert.equal(fixed.report.part,null)
  assert.deepEqual(fixed.scene.tracks,scene.tracks)
  const max=await call({count:511})
  assert.equal(max.scene.objects.length,512)
  await assert.rejects(call({},max.scene),/no room/)
  await assert.rejects(call({},first.scene),/already exists/)
  const full=normalizeScene({objects:[{}],materials:Object.fromEntries([
    ['default',{}],...Array.from({length:511},(_,i)=>['m'+i,{}])])})
  await assert.rejects(call({count:1},full),/too many materials/)
  assert.equal((await call({count:1,material:'default'},full)).report.added,1)
  const keys=Array.from({length:16384},(_,i)=>[i/16384,1])
  const busy=normalizeScene({objects:[{}],tracks:['ambient','exposure','camera.focus','lights.0.power'].map(path=>({path,keys}))})
  await assert.rejects(call({count:1},busy),/no room/)
  assert.equal((await particleLayer(project,busy,{file,count:1})).report.animated,0)
  for(const bad of [{file:'../raw.rvp'},{file:'assets/../assets/raw.rvp'},{file:'raw.rvp'},
    {file:'assets/not.json'},{file:path.join(base,file)},{file:'assets/no.rvp'},{file:null},
    {part:3},{part:1.5},{part:-1},{part:0x1000000},{radius:0},{seed:-1},{scale:0},
    {count:0},{count:512},{count:2.5},{spread:-1},{prefix:'a.b'},{ease:'hold'},
    {start:1,end:1},{end:3},{offset:[0,0]},{drift:[0,0,NaN]},{extra:1},
    {material:'missing'},{scale:1e6},{drift:[1e6,0,0]}]) await assert.rejects(call(bad))
  await assert.rejects(particleLayer('../flecks',scene,{file}))
  let touched=false
  await assert.rejects(particleLayer(project,scene,{get file(){ touched=true }}))
  assert.equal(touched,false)
  const alias=path.join(base,'assets/alias.rvp')
  fs.symlinkSync(path.join(base,file),alias)
  await assert.rejects(call({file:'assets/alias.rvp'}))
  fs.unlinkSync(alias)
  fs.linkSync(path.join(base,file),alias)
  await assert.rejects(call({file:'assets/alias.rvp'}))
  fs.unlinkSync(alias)
  const bytes=fs.readFileSync(path.join(base,file))
  bytes[bytes.length-8]^=1
  fs.writeFileSync(path.join(base,'assets/damaged.rvp'),bytes)
  await assert.rejects(call({file:'assets/damaged.rvp',count:1}),/damaged payload/)
  assert.deepEqual(scene,original)
  // Repeat the guide with the real orbit object list and an isolated store.
  const {solid}=await import('../../engine/solids/index.js')
  const {sampleSolids}=await import('../../engine/solids/cloud.js')
  const orbit=normalizeScene(JSON.parse(fs.readFileSync(new URL('../../examples/solid-orbit.json',import.meta.url))))
  assert.equal(orbit.objects[13].id,'meridian')
  const source='assets/orbita-v000001.rvp'
  writeParticleRows(base,source,sampleSolids(orbit,12000,orbit.seed),{storage:'exact'})
  const request={project,name:'scintille',example:'orbit',layer:{file:source,part:14,count:96,seed:42,
    radius:.023,material:'gold',drift:[0,.16,.3],spread:.55,start:.25,end:1.75}}
  const probe=await solid({op:'validate',...request})
  assert.equal(probe.layer.added,96)
  assert.equal(probe.objects,168)
  const saved=await solid({op:'save',...request})
  assert.deepEqual(saved.layer,probe.layer)
  fs.renameSync(path.join(base,source),path.join(base,'assets/moved.rvp'))
  const baked=await solid({op:'read',project,name:request.name,revision:saved.revision})
  assert.equal(baked.scene.objects.length,168)
  assert.equal(baked.scene.tracks.length,orbit.tracks.length+96)
  assert.ok(!JSON.stringify(baked.scene).includes(source))
  await assert.rejects(solid({op:'validate',project,name:request.name,edit:{revision:1,set:{ambient:.3}},layer}))
  console.log('Native RVP layers, 3 codecs, 9001 rows, 512 objects, motion, ray and budget checks OK')
} finally {
  fs.rmSync(tmp,{recursive:true,force:true})
}
