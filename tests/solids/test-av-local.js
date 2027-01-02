import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'av-local-')))
process.env.VISIONS_HOME=tmp
process.env.ROCCIA_AUTO_PREVIEW='0'
try{
  const P=await import('../../engine/project.js')
  const {avScore}=await import('../../engine/av-score.js')
  const {info}=await import('../../engine/toolkit/sync.js')
  const {solid}=await import('../../engine/solids/index.js')
  assert.equal(P.HOME,tmp)
  const project='officina',name='ritmo',dir=P.create(project)
  const version='v7', actor={actor:'studio',role:'director'}
  const av=o=>avScore(dir,{name:'main',...o})
  const timing=JSON.stringify({...info.example.timing,source:{by:'synthetic',version}},null,2)+'\n'
  fs.writeFileSync(path.join(dir,'source.json'),timing)
  const original=await av({...actor,action:'init',expectedRevision:0,timing:'source.json',version,fps:24})
  const file=path.join(dir,original.file)
  const raw=JSON.stringify(JSON.parse(fs.readFileSync(file,'utf8')),null,2)+'\n'
  fs.writeFileSync(file,raw)
  const verification=await av({action:'verify',revision:1})
  assert(verification.ok)
  const sync={local:true,version,verification,bindings:[{target:'object.pin.center.y',signal:'travel',amp:.02}],grid:{cues:true}}
  const base={fps:24,objects:[{id:'pin'}]}
  const request={op:'save',project,name,build:{base,sync}}
  const frozen=structuredClone(request)
  const test=(changes={},args={})=>solid({...request,...args,build:{base,sync:{...sync,...changes}}})
  const stage=await test({},{op:'validate'})
  assert.equal(stage.av.timingSha256,original.timingSha256)
  assert.equal(stage.frames,24)
  await av({...actor,action:'publish',expectedRevision:1,events:[{id:'next',at:.25}]})
  const saved=await solid(request)
  assert.deepEqual(saved.av,stage.av)
  assert.equal(saved.av.revision,1)
  assert.equal(saved.av.version,version)
  assert.equal(saved.av.sha256,verification.sha256)
  assert.deepEqual(request,frozen)
  const {scene}=await solid({project,name,op:'read',revision:1})
  assert.equal(scene.tracks.length,1)
  assert.equal(scene.tracks[0].path,'objects.pin.center')
  assert(scene.tracks[0].keys.some(([t,p])=>t===.5 && p[1]===.02))
  assert(!JSON.stringify(scene).includes('timingSha256'))
  const inline={...sync,score:raw,timing}
  delete inline.local
  await solid({...request,name:'inline',build:{base,sync:inline}})
  assert.deepEqual((await solid({project,name:'inline',op:'read'})).scene,scene)
  for(const changes of [{version:'v3'},{local:false},{score:raw},{timing},{verification:null},
    ...[{name:'../main'},{name:'Main'},{ok:false},{revision:0},{revision:2},{issues:[{}]},
       {sha256:'0'.repeat(64)}].map(v=>({verification:{...verification,...v}}))])
    await assert.rejects(test(changes))
  await assert.rejects(test({},{project:undefined}))
  P.create('other')
  await assert.rejects(test({},{project:'other'}))
  const map=path.join(dir,original.music.timing)
  fs.appendFileSync(map,' ')
  await assert.rejects(test(),/timing SHA/)
  fs.writeFileSync(map,'\ufeff'+timing)
  await assert.rejects(test(),/timing/)
  fs.renameSync(map,map+'.bak')
  fs.symlinkSync(path.join(dir,'source.json'),map)
  await assert.rejects(test(),/link/)
  fs.unlinkSync(map)
  fs.linkSync(path.join(dir,'source.json'),map)
  await assert.rejects(test(),/link/)
  assert.equal((await solid({op:'list',project,name})).length,1)
  console.log('Pinned AV from disk matches inline input. Invalid, stale and linked inputs leave the scene history intact.')
}finally{
  fs.rmSync(tmp,{recursive:true,force:true})
}
