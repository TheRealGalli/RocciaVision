import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createCanvas} from '@napi-rs/canvas'
import assert from 'node:assert/strict'
import ink from '../../engine/sources/ink.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-study-')),base=path.join(home,'pose')
try{
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const canvas=createCanvas(160,200),g=canvas.getContext('2d')
 g.fillStyle='#ddbb99';g.fillRect(60,40,40,120);g.clearRect(69,60,22,22)
 const file='assets/source.png',args={project:'pose',name:'test',file,anchors:{joint:[80,100]}}
 fs.writeFileSync(path.join(base,file),canvas.toBuffer('image/png'))
 function call(a){
  const input=JSON.stringify({id:1,jsonrpc:'2.0',method:'tools/call',params:{name:'study',arguments:a}})+'\n'
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('../../mcp/server.js',import.meta.url))],{env:{...process.env,VISIONS_HOME:home},input,encoding:'utf8',timeout:15000})
  assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout).result
 }
 assert.match(call({subject:'hand',generator:'unavailable'}).content[0].text,/unavailable/)
 const result=call(args)
 assert.equal(result.isError,false,result.content[0].text)
 const s=JSON.parse(result.content[0].text)
 assert.ok(s.points>100)
 assert.ok(call(args).isError)
 assert.ok(call({...args,file:'../a.png'}).isError)
 fs.unlinkSync(path.join(base,file))
 const v=await ink.open({...s.picture,joints:[{at:'joint',radius:36,tip:[80,160],keys:[[0,0],[1,24]]}]},{base,W:160,H:200})
 const a=await v.frame(0),b=await v.frame(1)
 const alpha=(data,x,y)=>data[4*(y*160+x)+3]
 assert.equal(alpha(a,80,70),0);assert.equal(alpha(b,80,70),0)
 assert.equal(alpha(a,93,144),255);assert.equal(alpha(b,93,144),0)
 assert.deepEqual(a,await v.frame(0))
 await v.close()
 console.log('study OK: host fallback, stdio trace, no overwrite, independent contours, holes, articulation and seek')
}finally{fs.rmSync(home,{recursive:true,force:true})}
