import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createHash} from 'node:crypto'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'solids-inventory-'))
process.env.VISIONS_HOME=home
try{
  const {create}=await import('../../engine/project.js')
  const {openStore}=await import('../../engine/solids/storage.js')
  const {inventory}=await import('../../engine/solids/inventory.js')
  const {normalizeScene}=await import('../../engine/solids/schema.js')
  const {validatePhoto}=await import('../../engine/solids/photo.js')
  const root=create('demo')
  const run=()=>inventory('demo')
  for(const name of ['../demo','Demo','absent',null,['demo']])await assert.rejects(inventory(name))
  assert.deepEqual((await run()).counts,{scenes:0,revisions:0,exports:0,alerts:0})
  assert.equal(fs.existsSync(path.join(root,'Solidi')),false)
  const store=openStore('demo','orbita')
  const scene=normalizeScene({objects:[{id:'palla'}]})
  const sceneSha256=createHash('sha256').update(JSON.stringify(scene)).digest('hex')
  await store.save(scene)
  await store.save({...scene,seed:55})
  await store.save(scene)
  await openStore('demo','alba').save(scene)
  const grade=validatePhoto({contrast:0.1})
  const settings={model:{seconds:0,points:2000},photo:{grade,seconds:0.4,temporal:2,shutter:0.5},film:{grade,temporal:3,shutter:0}}
  // Exercise the real append-only publisher, using stand-ins instead of rendering.
  const files={}
  for(const op of ['model','photo','film']){
    const tmp=await store.reserve(op)
    fs.writeFileSync(tmp.file,'dummy')
    const file=files[op]=await tmp.publish()
    const result={op,revision:1,file,...(op!=='model'?{backend:'cpu'}:{})}
    await store.receipt({op,name:'orbita',revision:1,sceneSha256,renderSettings:settings[op],result})
  }
  const clean=await run()
  assert.equal(clean.complete,true)
  assert.deepEqual(clean.counts,{scenes:2,revisions:4,exports:3,alerts:0})
  assert.deepEqual(clean.scenes.map(s=>s.name),['alba','orbita'])
  const orbit=clean.scenes[1]
  assert.deepEqual(orbit.revisions.map(r=>r.revision),[3,2,1])
  assert.deepEqual(orbit.exports.map(r=>r.exportNumber),[3,2,1])
  for(const row of orbit.exports){
    const {op}=row
    assert.equal(row.available,true)
    assert.equal(row.sceneSha256,sceneSha256)
    assert.deepEqual(row.replay,{project:'demo',name:'orbita',op,revision:1,...settings[op],...(op!=='model'?{backend:'cpu'}:{})})
  }
  assert.deepEqual(await run(),clean)
  fs.unlinkSync(path.join(root,files.photo))
  const lost=await run()
  assert.deepEqual(lost.alerts,[{code:'missing_output',name:'orbita',exportNumber:2,file:files.photo}])
  assert.equal(lost.scenes[1].exports[1].available,false)
  assert.deepEqual(lost.scenes[1].exports[1].replay,orbit.exports[1].replay)

  const dir=path.join(root,'Solidi','orbita')
  const file=path.join(dir,'v000001.json')
  fs.writeFileSync(file,JSON.stringify({...scene,seed:1234}))
  const changed=await run()
  assert.equal(changed.alerts.filter(a=>a.code==='revision_mismatch').length,3)
  assert.ok(changed.scenes[1].exports.every(r=>r.replay===null))
  fs.unlinkSync(file)
  const missing=await run()
  assert.equal(missing.alerts.filter(a=>a.code==='missing_revision').length,3)
  assert.ok(missing.scenes[1].exports.every(r=>r.replay===null))

  fs.writeFileSync(file,JSON.stringify(scene))
  const forge=(n,record)=>fs.writeFileSync(path.join(dir,'exports','v00000'+n+'.json'),JSON.stringify(record))
  const photo=await store.exportRecord(2)
  forge(2,{...photo,result:{...photo.result,file:'../never-read.mp4'}})
  forge(3,{...photo,renderSettings:{...settings.photo,op:'save'}})
  fs.symlinkSync(file,path.join(dir,'v000004.json'))
  fs.symlinkSync(dir,path.join(root,'Solidi','redirect'))
  fs.unlinkSync(path.join(root,files.model))
  fs.symlinkSync(file,path.join(root,files.model))
  const bad=await run()
  assert.equal(bad.complete,false)
  assert.equal(JSON.stringify(bad).includes('never-read'),false)
  for(const code of ['invalid_receipt','invalid_settings','invalid_revision','invalid_scene_directory','unsafe_output']){
    assert.ok(bad.alerts.some(a=>a.code===code),code)
  }
  assert.equal(bad.scenes[1].exports.find(e=>e.exportNumber===3).replay,null)
  assert.equal(bad.scenes[1].exports.find(e=>e.exportNumber===1).available,false)
  const many=create('many')
  for(let i=0;i<129;i++)fs.mkdirSync(path.join(many,'Solidi','scene'+i),{recursive:true})
  const partial=await inventory('many')
  assert.equal(partial.complete,false)
  assert.equal(partial.alerts.at(-1).code,'scan_limit')
  console.log('Solids inventory OK')
}finally{
  fs.rmSync(home,{recursive:true,force:true})
}
