import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'edit-')))
process.env.VISIONS_HOME=tmp
process.env.ROCCIA_AUTO_PREVIEW='0'
try{
  const {create,HOME}=await import('../../engine/project.js')
  assert.equal(HOME,tmp)
  const {solid}=await import('../../engine/solids/index.js')
  const project='edit',name='flash'
  create(project)
  const call=(op,args={})=>solid({op,name,project,...args})
  const flash=n=>({path:'exposure',ease:'hold',keys:[[0,-5],[.23,n],[.24,-5]]})
  const scene={size:[32,24],objects:[{id:'bead'}],fps:25,duration:.26,samples:1,tracks:[flash(-4)]}
  await call('save',{scene})
  const base=(await call('read')).scene
  const {applyEdit,editImpact}=await import('../../engine/solids/edit.js')
  const store={load:async()=>base}
  const keysOnly={path:'exposure',keys:flash(-4).keys}
  assert.equal((await applyEdit(store,{revision:1,tracks:[keysOnly]})).unchanged,true)
  const moving={revision:1,set:{ambient:.3,size:[80,64]},tracks:[{path:'exposure',keys:flash(3).keys}]}
  const pending=applyEdit(store,moving)
  moving.set.ambient=.8
  moving.set.size[1]=80
  moving.tracks[0].keys[1][1]=1
  const captured=await pending
  assert.equal(captured.scene.ambient,.3)
  assert.deepEqual(captured.scene.size,[80,64])
  assert.equal(captured.scene.tracks[0].ease,'hold')
  assert.equal(captured.scene.tracks[0].keys[1][1],3)
  const linear=await applyEdit(store,{revision:1,tracks:[{...keysOnly,ease:'linear'}]})
  assert.equal(linear.scene.tracks[0].ease,'linear')
  let reads=0
  const keys=new Proxy(keysOnly.keys,{get(){reads++}})
  await assert.rejects(applyEdit(store,{revision:1,tracks:[{...keysOnly,keys}]}))
  assert.equal(reads,0)
  assert.throws(()=>editImpact(captured,{temporal:9}),/temporal/)
  assert.throws(()=>editImpact(captured,{shutter:-1}),/shutter/)
  const edit={revision:1,tracks:[flash(5)]},copy=structuredClone(edit)
  const {impact,basedOn}=await call('validate',{edit,seconds:.24,temporal:2,shutter:1})
  assert.equal(basedOn,1)
  assert.equal(impact.frames,7)
  assert.equal(impact.model,'reuse')
  assert.equal(impact.photo,'regenerate')
  assert.equal(impact.changedGeometry,0)
  assert.equal(impact.truncated,false)
  assert.deepEqual(impact.regenerate,[[6,7]])
  assert.equal((await call('inspect',{edit})).basedOn,1)
  assert.equal((await call('detail',{edit,backend:'cpu'})).basedOn,1)
  assert.deepEqual(edit,copy)
  const set={samples:4}
  for(const bad of [null,{},[],{set},{revision:1},{...edit,revision:0},{...edit,revision:1.5},
    {...edit,revision:2},{...edit,unknown:1},{...edit,set:{}},{...edit,set:{exposure:2}},
    {...edit,tracks:[]},{...edit,tracks:Array(65).fill(flash(2))},{...edit,tracks:[flash(2),flash(2)]},
    {...edit,removeTracks:['exposure']},{...edit,removeTracks:['ambient']},
    {revision:1,removeTracks:['exposure','exposure']},{revision:1,set:{duration:.1}},
    {...edit,tracks:[{path:'camera.eye'}]},{...edit,tracks:[{path:'camera.eye',keys:[[0,[1,1,1]]]}],set:{'camera.eye.x':2}},
    {...edit,set:JSON.parse('{"__proto__":123}')}])await assert.rejects(call('save',{edit:bad}))
  let invoked=false
  await assert.rejects(call('save',{edit:{revision:1,tracks:[{get path(){invoked=true}}]}}))
  assert.equal(invoked,false)
  for(const args of [{revision:1},{example:'orbit'},{scene},{name:undefined},{project:undefined}])
    await assert.rejects(call('validate',{edit,...args}))
  for(const op of ['read','model','photo','film'])await assert.rejects(call(op,{edit}))
  await assert.rejects(call('validate',{edit,seconds:.27}))
  assert.equal((await call('save',{edit:{revision:1,set:{samples:1}}})).unchanged,true)
  assert.equal((await call('list')).length,1)
  assert.equal((await call('save',{edit})).revision,2)
  const branch=await call('save',{edit:{revision:1,set}})
  assert.equal(branch.revision,3)
  assert.equal(branch.basedOn,1)
  assert.equal((await call('read')).scene.tracks[0].keys[1][1],-4)
  assert.equal((await call('read',{revision:2})).scene.tracks[0].keys[1][1],5)
  const freeze={revision:1,removeTracks:['exposure'],set:{exposure:-2,duration:.1}}
  assert.equal((await call('save',{edit:freeze})).revision,4)
  const still=(await call('read')).scene
  assert.equal(still.tracks.length,0)
  assert.equal(still.exposure,-2)
  const extend={revision:1,set:{duration:2},tracks:[
    {path:'exposure',keys:[[0,2],[2,4]]},{path:'camera.fov',keys:[[0,45],[2,60]]}]}
  const tail=await call('validate',{edit:extend,seconds:1.75})
  assert.equal(tail.impact.newTime,true)
  assert.equal(tail.impact.photo,'regenerate')
  assert.equal(tail.impact.frames,50)
  assert.equal((await call('save',{edit:extend})).revision,5)
  assert.equal((await call('read')).scene.tracks.length,2)
  assert.deepEqual((await call('read',{revision:1})).scene,base)
  const badCamera={path:'camera.eye',keys:[[0,[0,0,1]],[1,[0,0,-1]]]}
  const fix={name:'camera',seconds:.5}
  await call('save',{name:fix.name,scene:{fps:3,duration:1,objects:[{}],tracks:[badCamera]}})
  const repaired=await call('validate',{...fix,edit:{revision:1,removeTracks:['camera.eye']}})
  assert.equal(repaired.impact.unavailable,true)
  await assert.rejects(call('validate',{...fix,edit:{revision:1,set:{ambient:.3}}}),/camera @/)
  // A camera singular only at the centre does not affect a model or a
  // two-sample shutter. It must still be rejected by the single-sample photo.
  const swept=await call('validate',{...fix,temporal:2,shutter:1,edit:{revision:1,set:{ambient:.3,fps:4}}})
  assert.equal(swept.impact.model,'reuse')
  assert.equal(swept.impact.photo,'regenerate')
  const {runSolidJob}=await import('../../engine/solids/index.js')
  const cloud=await runSolidJob(project,fix.name,{revision:1,op:'model',seconds:.5,points:100})
  assert.equal(cloud.file,'assets/camera-v000001.rvp')
  console.log('Solid edits, revision isolation and exposure impact OK')
}finally{
  fs.rmSync(tmp,{recursive:true,force:true})
}
