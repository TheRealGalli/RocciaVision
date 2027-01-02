import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {readParticles,writeParticleRows} from '../../engine/particle-pack.js'
import {retouch} from '../../engine/monitor/retouch.js'
import {sampleCloud} from '../../engine/monitor/points.js'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'monitor-retouch-'))
const full=f=>path.join(root,f)
const count=12003,rows=new Float32Array(count*12)
for(let i=0;i<count;i++)rows.set([i%37,-7,i%6,.7,1,0,0,.2,.1,.3,.5,i%3?7:0],12*i)
try{
 for(const storage of ['raw','exact','compact']){
  const model='assets/'+storage+'.rvp'
  writeParticleRows(root,model,rows,{storage})
  const original=fs.readFileSync(full(model)),before=readParticles(full(model))
  const result=retouch(root,{model,part:0,dx:1.75,dy:-4,dz:5,scale:1.5})
  assert.equal(result.count,count)
  assert.match(result.model,/^assets\/ritocco-\w+\.rvp$/)
  assert.notEqual(result.model,retouch(root,{model,part:7,dx:1}).model)
  assert.deepEqual(fs.readFileSync(full(model)),original)
  const after=readParticles(full(result.model))
  const expected=before.slice()
  for(let k=0;k<3;k++){
   let total=0
   for(let j=k;j<expected.length;j+=36)total+=before[j]
   const mean=total/(count/3)
   for(let j=k;j<expected.length;j+=36)expected[j]=mean+1.5*(before[j]-mean)+[1.75,-4,5][k]
  }
  assert.deepEqual(after,expected)
  const sample=sampleCloud(root,result.model)
  assert.equal(sample.count,count)
  assert.equal(sample.parts[0].count,count/3)
 }
 const model='assets/raw.rvp'
 fs.symlinkSync('raw.rvp',full('assets/link.rvp'))
 fs.linkSync(full('assets/exact.rvp'),full('assets/hard.rvp'))
 const damaged=fs.readFileSync(full(model))
 damaged[16]^=1
 fs.writeFileSync(full('assets/damaged.rvp'),damaged)
 const files=()=>fs.readdirSync(full('assets')).sort()
 const start=files()
 for(const edit of [{model:'assets/../assets/raw.rvp'},{model:'assets/link.rvp'},{model:'assets/hard.rvp'},
  {model:'assets/damaged.rvp'},{model:full(model)},{part:3},{part:'7'},{part:-1},{part:null},
  {scale:0},{scale:3.1},{scale:'1'},{scale:Infinity},{dx:NaN},{dy:1801},{dz:null},{dx:0},{dx:900}]){
  assert.throws(()=>retouch(root,{model,part:7,dx:1,...edit}))
 }
 assert.deepEqual(files(),start)
 console.log('OK · Ritocco selettivo su copia RVP1 e RVP2, indici, attributi, limiti e sorgenti')
}finally{fs.rmSync(root,{recursive:true,force:true})}
