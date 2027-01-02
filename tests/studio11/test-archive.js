import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {createHash} from 'node:crypto'

const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'studio11-archive-'))
try{
  const home=process.env.VISIONS_HOME=path.join(sandbox,'home')
  const root=path.join(home,'demo')
  const second=path.join(home,'other')
  fs.mkdirSync(root,{recursive:true})
  fs.mkdirSync(second)
  const {save,load,list}=await import('../../engine/studio11/archive.js')
  const data={duration:1,fps:24,background:'#002244',meshes:{box:{type:'box',size:[1,1,1]}},instances:[]}
  const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
  const reject=fn=>assert.throws(fn,e=>e.message.startsWith('Studio11 archive: ')&&!e.message.includes(sandbox)&&!e.message.includes('PRIVATE'))
  assert.deepEqual(list('demo'),[])
  reject(()=>load('demo','Box'))
  for(const id of ['','../demo','demo/../demo','demo\\x','Demo','demo\n','constructor','__proto__','a'.repeat(62),null,['demo']]){
    reject(()=>save(id,'Box',data))
    reject(()=>list(id))
  }
  for(const name of ['','0abc','../out','a.b','constructor','toString','A'.repeat(65),null,['Box']]){
    reject(()=>save('demo',name,data))
    reject(()=>load('demo',name))
  }
  let invoked=false
  const toJSON=()=>{invoked=true;return {}}
  const trap=Object.defineProperty({},'x',{enumerable:true,get:toJSON})
  const cycle={};cycle.self=cycle
  const huge=Array(1000001)
  for(const input of [null,1,[],{v:Infinity},{v:NaN},{v:0n},{v:undefined},{toJSON},new Date(),
    {x:huge},{x:[1,,3]},trap,cycle,new Proxy({},{ownKeys:toJSON}),JSON.parse('{"__proto__":{}}')]){
    reject(()=>save('demo','Box',input))
  }
  reject(()=>save({toJSON},'Box',data))
  assert.equal(invoked,false)
  assert.deepEqual(fs.readdirSync(root),[])

  const first=save('demo','Box',data)
  assert.deepEqual(first,{name:'Box',revision:1,sha256:hash(data),file:'Studio11/Box/v000001.json'})
  const f=path.join(root,first.file),original=fs.readFileSync(f)
  assert.equal(fs.statSync(f).nlink,1)
  const next=save('demo','Box',{...data,fps:30})
  const alt=save('demo','Alpha',data)
  assert.deepEqual(list('demo'),[alt,next,first])
  assert.deepEqual(fs.readFileSync(f),original)
  const prior=load('demo','Box',1)
  assert.deepEqual(prior,data)
  prior.fps=12
  assert.equal(load('demo','Box',1).fps,24)
  assert.equal(load('demo','Box').fps,30)
  assert.deepEqual(list('other'),[])
  for(const revision of ['1','v000001',0,-1,1.1,3,1000000,NaN,null])reject(()=>load('demo','Box',revision))

  const changed=JSON.parse(original)
  changed.scene.fps=99
  for(const raw of [JSON.stringify(changed)+'\n','{PRIVATE',fs.readFileSync(path.join(root,next.file)),fs.readFileSync(path.join(root,alt.file))]){
    fs.writeFileSync(f,raw)
    reject(()=>load('demo','Box',1))
    reject(()=>list('demo'))
  }
  fs.writeFileSync(f,original)
  fs.mkdirSync(path.join(second,'Studio11','Box'),{recursive:true})
  fs.copyFileSync(f,path.join(second,first.file))
  reject(()=>load('other','Box',1))

  const link=path.join(sandbox,'PRIVATE')
  fs.linkSync(f,link)
  reject(()=>load('demo','Box',1))
  fs.unlinkSync(link)
  const outside=path.join(sandbox,'outside')
  fs.mkdirSync(outside)
  fs.symlinkSync(outside,path.join(home,'redirect'))
  reject(()=>save('redirect','Box',data))
  fs.symlinkSync(outside,path.join(root,'Studio11','Redir'))
  reject(()=>save('demo','Redir',data))
  reject(()=>list('demo'))
  fs.unlinkSync(path.join(root,'Studio11','Redir'))
  assert.deepEqual(fs.readdirSync(outside),[])
  const fake=path.join(root,'Studio11','Box','v000003.json')
  fs.symlinkSync(f,fake)
  reject(()=>load('demo','Box'))
  reject(()=>save('demo','Box',data))
  reject(()=>list('demo'))
  fs.unlinkSync(fake)
  fs.writeFileSync(fake,'x')
  fs.truncateSync(fake,8388609)
  reject(()=>load('demo','Box',3))
  fs.unlinkSync(fake)
  assert.deepEqual(list('demo'),[alt,next,first])
  console.log('Studio11 archive OK')
}finally{
  fs.rmSync(sandbox,{recursive:true,force:true})
}
