import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {acquireSaveLock} from '../../engine/solids/save-lock.js'
import {saveTemplate,catalogExtensions,expandExtension} from '../../engine/solids/extensions.js'
import {normalizeScene} from '../../engine/solids/schema.js'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-template-')))
const project='test-template'
const before=process.env.VISIONS_HOME
process.env.VISIONS_HOME=tmp
try {
  const {create}=await import('../../engine/project.js')
  const {openStore}=await import('../../engine/solids/storage.js')
  const root=create(project)
  const store=openStore(project,'study')
  const scene=normalizeScene({objects:[{id:'ring',shape:'torus'}]})
  const template={id:'orbita',title:'Orbita',bindings:{
    diameter:{paths:['objects.ring.size.x','objects.ring.size.z'],min:.6,max:3},
    tint:{path:'materials.default.color'}
  }}
  const save=(opts=template)=>saveTemplate(store,scene,opts)
  const target=path.join(root,'extensions')
  const file=path.join(target,'orbita.json')
  let touched=false
  for (const bad of [null,{}, {...template,id:'../recipe'}, {...template,title:'\0'}, {...template,code:'void 0'},
    {...template,bindings:{size:{path:'objects.ring.size.x',max:.3}}},
    Object.defineProperty({...template},'title',{enumerable:true,get(){touched=true}})]) assert.throws(()=>save(bad))
  assert.equal(touched,false)
  const big=normalizeScene({objects:[{id:'ring',shape:'torus'}],
    tracks:[{path:'camera.target',keys:Array.from({length:16000},(_,i)=>[i/8000,[Math.PI,0,Math.E]])}]})
  assert.throws(()=>saveTemplate(store,big,template),/512 KiB/)
  assert(!fs.existsSync(target))
  const unlock=acquireSaveLock(path.join(root,'.rv-extensions.lock'))
  try{ assert.throws(()=>save(),{code:'EEXIST'}) }finally{unlock()}
  assert(!fs.existsSync(target))
  const outside=fs.mkdtempSync(path.join(tmp,'elsewhere-'))
  fs.symlinkSync(outside,target)
  assert.throws(()=>save())
  assert.deepEqual(fs.readdirSync(outside),[])
  fs.unlinkSync(target)
  const result=save()
  assert.equal(result.bytes,fs.statSync(file).size)
  assert.deepEqual(expandExtension(root,'orbita'),scene)
  assert.deepEqual(expandExtension(root,'orbita',{diameter:2}).objects[0].size,[2,.25,2])
  const text=fs.readFileSync(file,'utf8')
  assert.throws(()=>save(),/already exists/)
  assert.equal(fs.readFileSync(file,'utf8'),text)
  assert.throws(()=>catalogExtensions(root,{compact:'yes'}),/boolean/)
  assert.throws(()=>catalogExtensions(root,{extension:'../other'}),/Invalid/)
  assert.equal(catalogExtensions(root,{extension:'orbita'})[0].title,'Orbita')
  // An existing name added outside the protocol during publication must win.
  const link=fs.linkSync
  const winner=path.join(target,'race.json')
  try {
    fs.linkSync=(a,b)=>{fs.writeFileSync(b,'other',{flag:'wx'}); return link(a,b)}
    assert.throws(()=>save({...template,id:'race'}),{code:'EEXIST'})
  } finally {fs.linkSync=link}
  assert.equal(fs.readFileSync(winner,'utf8'),'other')
  assert(!fs.readdirSync(root).some(n=>n.startsWith('.rv-')))
  fs.unlinkSync(winner)
  const add=id=>save({...template,id})
  for (let i=0;i<8;i++) fs.writeFileSync(path.join(target,'p'+i+'.json'),text.padEnd(512*1024))
  assert.throws(()=>add('first'),/4 MiB/)
  for (let i=0;i<62;i++) fs.writeFileSync(path.join(target,'p'+i+'.json'),text)
  add('last')
  assert.throws(()=>add('overflow'),/64 local/)
  assert.equal(catalogExtensions(root,{compact:true}).length,64)
  assert(!fs.existsSync(path.join(target,'overflow.json')))
  assert.deepEqual(await store.list(),[])
  // Execute the local guide as written, using only the disposable project.
  const {solid}=await import('../../engine/solids/index.js')
  const guide=fs.readFileSync(new URL('../../guides/solids-extensions.md',import.meta.url),'utf8')
  const steps=guide.split('<!-- template-workflow -->')[1].split('<!-- /template-workflow -->')[0]
    .split('\n').filter(line=>line.startsWith('{"op":')).map(line=>JSON.parse(line))
  assert.equal(steps.length,6)
  create('atelier')
  for(const step of steps) {
    assert.equal(step.project,'atelier')
    if(step.op==='preview')step.backend='cpu'
    const result=await solid(step)
    if(step.op==='preview')assert.equal(result.width,320)
    if(step.compact)assert.equal(result[0].parameters,3)
  }
  const read=name=>solid({op:'read',project:'atelier',name,revision:1})
  const base=(await read('studio')).scene
  const alt=(await read('ghiaccio')).scene
  assert.deepEqual(alt.tracks,base.tracks)
  assert.deepEqual(alt.camera,base.camera)
  assert.equal(alt.materials.gold.color,'#acd1ed')
  assert.deepEqual(alt.objects[0].size,[2.4,.17,2.4])
  assert.deepEqual(base.objects[0].size,[2,.17,2])
  console.log('Local templates · frozen source, quotas, exclusive names, locks, paths and expansion OK')
} finally {
  if (before===undefined) delete process.env.VISIONS_HOME
  else process.env.VISIONS_HOME=before
  fs.rmSync(tmp,{recursive:true,force:true})
}
