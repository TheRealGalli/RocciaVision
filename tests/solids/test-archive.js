import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import {acquireSaveLock} from '../../engine/solids/save-lock.js'

const home=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'rv-label-')))
process.env.VISIONS_HOME=home
process.env.ROCCIA_AUTO_PREVIEW='0'
process.env.ROCCIA_MUSIC_LOCK=path.join(home,'lock')
try{
  const P=await import('../../engine/project.js')
  const {solid}=await import('../../engine/solids/index.js')
  const project='demo',name='lamp',root=P.create(project)
  const target=path.join(root,'studio-archive.json')
  const write=(file,label={title:'Studio'})=>solid({op:'label',project,file,label})
  const read=()=>JSON.parse(fs.readFileSync(target))
  const banner='film/banner/Slide 01.jpg'
  fs.mkdirSync(path.join(root,'film/banner'),{recursive:true})
  fs.writeFileSync(path.join(root,banner),'pixels')
  const first=await write(banner,{title:' La luce ',description:'Prima posa'})
  assert.deepEqual(first,{file:banner,label:{title:'La luce',description:'Prima posa'}})
  const original=read()
  original.title='Prova privata'
  fs.writeFileSync(target,JSON.stringify(original))
  await write(banner,{title:'🌕'.repeat(120)})
  assert.equal(read().files[banner].description,'Prima posa')
  assert.equal(read().title,original.title)
  const before=fs.readFileSync(target)
  for(const label of [null,{},'string',{title:''},{title:'🌕'.repeat(121)},{title:'<b>unsafe'},
    {title:'\u202e'},{title:'unsafe\n'},{description:'a'.repeat(321)},{path:'out/file.png'}])
    await assert.rejects(write(banner,label))
  for(const file of ['film/../film/banner/Slide 01.jpg','film/not-there.mp4','studio/vision-live.jpg',
    '/etc/hosts','film/banner/slide 01.jpg','images/live.part.png','assets/a.json','assets/.a.rvp'])
    await assert.rejects(write(file))
  const outside=path.join(home,'x.jpg')
  fs.writeFileSync(outside,'original')
  fs.symlinkSync(outside,path.join(root,'assets/link.jpg'))
  await assert.rejects(write('assets/link.jpg'))
  fs.symlinkSync(home,path.join(root,'assets/elsewhere'),'dir')
  await assert.rejects(write('assets/elsewhere/x.jpg'))
  const release=acquireSaveLock(path.join(root,'.studio-archive.lock'))
  try{await assert.rejects(write(banner),{code:'EEXIST'})}finally{release()}
  assert.deepEqual(fs.readFileSync(target),before)
  assert.equal(fs.readFileSync(outside,'utf8'),'original')

  const media={project,name,op:'photo',backend:'cpu'}
  await solid({project,name,op:'save',scene:{size:[32,24],samples:1,objects:[{id:'ball'}]}})
  await assert.rejects(solid({...media,label:{title:'bad\n'}}))
  const photo=await solid({...media,label:{title:'Luce di prova'}})
  assert.deepEqual(read().files[photo.file],photo.label)
  assert.equal(read().files[banner].description,'Prima posa')
  assert.equal(read().title,original.title)
  const prior=read()
  const keep=async bad=>{
    fs.writeFileSync(target,bad)
    await assert.rejects(write(banner))
    assert.equal(fs.readFileSync(target,'utf8'),bad)
  }
  for(const raw of ['{','{"schema":"foreign"}',JSON.stringify({...prior,extra:'unknown'}),' '.repeat(131073)])await keep(raw)
  const full=Object.fromEntries(Array.from({length:512},(_,i)=>['assets/'+i+'.rvp',{title:'Item'}]))
  await keep(JSON.stringify({...prior,files:full}))
  const result=await solid({...media,label:{title:'Altro'}})
  assert.match(result.warnings[0],/Archive title not saved/)
  assert.ok(fs.statSync(path.join(root,result.file)).size>0)
  assert.equal(Object.keys(read().files).length,512)
  fs.unlinkSync(target)
  fs.symlinkSync(outside,target)
  await assert.rejects(write(banner))
  assert.equal(fs.readFileSync(outside,'utf8'),'original')
  assert.equal(fs.existsSync(path.join(root,'studio')),false)
  console.log('Archive · merge, Unicode, lock, malformed metadata, safe exports and isolation OK')
}finally{
  fs.rmSync(home,{recursive:true,force:true})
}
