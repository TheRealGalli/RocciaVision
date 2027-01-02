import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const tmp=fs.mkdtempSync(fileURLToPath(new URL('./library-',import.meta.url)))
const previous=process.env.VISIONS_HOME
process.env.VISIONS_HOME=path.join(tmp,'projects')
try {
  const {library}=await import('../../engine/solids/library.js')
  const {HOME,list}=await import('../../engine/project.js')
  const {expandExtension}=await import('../../engine/solids/extensions.js')
  const {acquireSaveLock}=await import('../../engine/solids/save-lock.js')
  assert.equal(HOME,process.env.VISIONS_HOME)
  const shelf=path.join(HOME,'.vision-library')
  const origin=path.join(HOME,'atelier')
  const target=path.join(HOME,'catalogo')
  const folder=dir=>path.join(dir,'extensions')
  const file=(dir,id='anello')=>path.join(folder(dir),id+'.json')
  const write=(dir,doc,id)=>fs.writeFileSync(file(dir,id),JSON.stringify(doc))
  const share=(extension='anello',project='atelier')=>library({action:'share',extension,project})
  const take=(extension='anello',project='catalogo')=>library({action:'import',extension,project})
  const catalog=()=>library({action:'list'})
  const doc={
    schema:'roccia.solids.extension/1',title:'Anello',
    params:{tinta:{type:'color',default:'#deb821'}},
    scene:{schema:'roccia.solids/1',materials:{gold:{color:{$param:'tinta'}}},
      objects:[{id:'ring',shape:'torus',material:'gold',size:[1,0.08,1]}]}
  }
  assert.deepEqual(await catalog(),{action:'list',extensions:[]})
  assert.ok(!fs.existsSync(HOME))
  fs.mkdirSync(folder(origin),{recursive:true})
  fs.mkdirSync(target)
  for (const action of ['delete','',undefined]) await assert.rejects(library({action}))
  await assert.rejects(library({action:'list',project:'atelier'}))
  await assert.rejects(library({action:'share',project:'atelier'}))
  await assert.rejects(take(),/Empty local library/)
  for (const name of ['../other','A/B','a.json','.vision-library',null,{},'a'.repeat(62)]) {
    await assert.rejects(share(name))
    await assert.rejects(share('anello',name))
  }
  assert.ok(!fs.existsSync(shelf))
  for (const bad of [{...doc,schema:'future'},{...doc,script:'process.exit(1)'},{...doc,scene:{...doc.scene,file:'../x'}}]) {
    write(origin,bad)
    await assert.rejects(share())
  }
  fs.writeFileSync(file(origin),' '.repeat(524289))
  await assert.rejects(share(),/512 KiB/)
  assert.ok(!fs.existsSync(shelf))
  write(origin,doc)
  fs.linkSync(file(origin),path.join(tmp,'other'))
  await assert.rejects(share(),/links/)
  fs.unlinkSync(path.join(tmp,'other'))
  fs.symlinkSync(target,shelf,'dir')
  await assert.rejects(catalog(),/symlinks/)
  await assert.rejects(share(),/symlinks/)
  fs.unlinkSync(shelf)
  assert.deepEqual(fs.readdirSync(target),[])
  const saved=await share()
  assert.equal(saved.file,'.vision-library/extensions/anello.json')
  assert.deepEqual(saved.parameters,['tinta'])
  assert.deepEqual(await catalog(),{action:'list',extensions:[{id:'anello',title:'Anello',parameters:1}]})
  assert.deepEqual(list().map(e=>e.name).sort(),['atelier','catalogo'])
  write(origin,{...doc,title:'Nuovo'})
  await assert.rejects(share(),/already exists/)
  await assert.rejects(take('ANELLO'),/Missing|case/)
  await assert.rejects(take('anello','missing'))
  assert.ok(!fs.existsSync(path.join(HOME,'missing')))
  const release=acquireSaveLock(path.join(target,'.rv-extensions.lock'))
  try { await assert.rejects(take(),/lock/) }
  finally { release() }
  assert.deepEqual(fs.readdirSync(target),[])
  fs.symlinkSync(folder(origin),folder(target),'dir')
  await assert.rejects(take(),/symlinks/)
  fs.unlinkSync(folder(target))
  const got=await take()
  assert.equal(got.file,'extensions/anello.json')
  assert.equal(got.bytes,saved.bytes)
  assert.deepEqual(JSON.parse(fs.readFileSync(file(target),'utf8')),doc)
  await assert.rejects(take(),/already exists/)
  write(shelf,{...doc,script:'process.exit(1)'},'other')
  await assert.rejects(take('other'),/invalid field/)
  assert.ok(!fs.existsSync(file(target,'other')))
  fs.unlinkSync(file(shelf,'other'))
  fs.renameSync(folder(shelf),path.join(tmp,'backup'))
  fs.symlinkSync(folder(origin),folder(shelf),'dir')
  await assert.rejects(take(),/symlinks/)
  await assert.rejects(catalog(),/symlinks/)
  fs.unlinkSync(folder(shelf))
  fs.renameSync(path.join(tmp,'backup'),folder(shelf))
  fs.unlinkSync(file(shelf))
  fs.symlinkSync(file(origin),file(shelf))
  await assert.rejects(take(),/links/)
  fs.unlinkSync(file(shelf))
  assert.deepEqual(await catalog(),{action:'list',extensions:[]})
  assert.equal(expandExtension(target,'anello',{tinta:'#144a60'}).materials.gold.color,'#144a60')
  assert.deepEqual(fs.readdirSync(target),['extensions'])
  for (let i=0;i<64;i++) write(shelf,doc,'x'+i)
  await assert.rejects(share(),/64 local extensions/)
  assert.ok(!fs.existsSync(file(shelf)))
  assert.deepEqual(fs.readdirSync(shelf),['extensions'])
  // Exercise the documented payloads through the same dispatcher as MCP.
  const {solid}=await import('../../engine/solids/index.js')
  const guide=fs.readFileSync(new URL('../../guides/solids-library.md',import.meta.url),'utf8')
  const steps=[...guide.matchAll(/`{3}json\n([^\n]+)\n`{3}/g)].map(m=>JSON.parse(m[1]))
  assert.equal(steps.length,5)
  for(let i=0;i<64;i++) fs.unlinkSync(file(shelf,'x'+i))
  fs.unlinkSync(file(target))
  write(origin,doc)
  const results=[]
  for(const step of steps) results.push(await solid(step))
  assert.equal(results[1].extensions[0].id,'anello')
  assert.equal(results[3][0].params.tinta.default,'#deb821')
  await assert.rejects(solid({...steps[0],file:'other'}),/unexpected field/)
  await assert.rejects(solid({...steps[0],revision:1}),/project-level/)
  // A fixed template has no params key. A generated template uses exactly
  // the same quota and exclusive write path as a copied definition.
  write(origin,{schema:doc.schema,scene:{objects:[{}]}},'fixed')
  assert.deepEqual((await share('fixed')).parameters,[])
  assert.deepEqual((await take('fixed')).parameters,[])
  const {saveTemplate}=await import('../../engine/solids/extensions.js')
  const {openStore}=await import('../../engine/solids/storage.js')
  const created=saveTemplate(openStore('atelier','ring'),expandExtension(origin,'anello'),{
    id:'gold',bindings:{accent:{path:'materials.gold.color'}}
  })
  assert.deepEqual(created.parameters,['accent'])
  await share('gold')
  await take('gold')
  assert.deepEqual(expandExtension(target,'gold'),expandExtension(origin,'anello'))
  console.log('ok solids library · local snapshots, isolated writes, quotas, links, schema')
} finally {
  if(previous===undefined) delete process.env.VISIONS_HOME
  else process.env.VISIONS_HOME=previous
  fs.rmSync(tmp,{recursive:true,force:true})
}
