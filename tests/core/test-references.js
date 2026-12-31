import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {references} from '../../engine/references.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'vision-references-'))
const p=path.join(home,'pilot'),dir=path.join(p,'assets')
const save=(f,x)=>fs.writeFileSync(path.join(dir,f),JSON.stringify(x))
try{
 fs.mkdirSync(dir,{recursive:true})
 fs.mkdirSync(path.join(p,'references'))
 save('sorriso.expression.json',{channels:['smileLeft']})
 save('photo.png',1)
 save('test.mp4',2)
 const st=fs.statSync(path.join(dir,'test.mp4'))
 const capture={format:'roccia-performance-1',size:[720,1280],fps:30,clip:'assets/test.mp4',source:[st.size,Math.round(st.mtimeMs)],
  sections:[{from:0,first:0,n:60}],frames:Array.from({length:60},(_,i)=>({motion:{opening:i>38?.35:0,corners:i>18&&i<28?[.17,.17]:[0,0],lipWidth:1,lids:[.14,.14],brows:[.2,.2],roll:0}}))}
 save('actor.performance.json',capture)
 const manifest={format:'vision-references-1',items:[{file:'assets/photo.png',kind:'animal',roles:['image','character','character','performance','bad'],tags:['cane']},{file:'../outside.png',kind:'animal',tags:['escape']}]}
 fs.writeFileSync(path.join(p,'references','index.json'),JSON.stringify(manifest))
 if(process.platform!=='win32')fs.symlinkSync(path.join(dir,'photo.png'),path.join(dir,'escape.png'))
 let calls=0
 const mock=async url=>{
  calls++
  assert.ok(!url.includes('pilot')&&!url.includes('secret'))
  return Response.json(url.includes('wikimedia')?{query:{pages:[{title:'File:Horse.jpg',ns:6,pageid:42,imageinfo:[{mime:'image/jpeg',extmetadata:{LicenseShortName:{value:'Public domain'}}}]}]}}:{studio:{name:'Night studio',tags:['dark']}})
 }
 const lookup=a=>references(home,a,mock)
 assert.equal((await lookup({query:'dog',online:'models'})).hits[0].kind,'animal')
 const multiple=await lookup({query:'cane',kind:'character'})
 assert.equal(multiple.hits.length,1)
 assert.deepEqual(multiple.hits[0].roles,['animal','image','character'])
 assert.equal((await lookup({query:'dog',kind:'image'})).hits[0].file,'assets/photo.png')
 assert.equal((await lookup({query:'dog',kind:'performance'})).hits.length,0)
 assert.equal((await lookup({query:'smile'})).hits[0].kind,'gesture')
 assert.equal((await lookup({query:'escape'})).source,'none')
 assert.equal(calls,0)
 const opts={query:'actor',inspectTake:true}
 const t=(await lookup(opts)).hits[0]
 assert.ok(t.candidatesSec?.smile>0&&t.candidatesSec.open>1)
 assert.deepEqual(t,(await lookup(opts)).hits[0])
 save('test.mp4',20000)
 assert.equal((await lookup(opts)).hits[0].next,'performance')
 assert.equal((await lookup({query:'notte',online:'hdris'})).hits[0].name,'Night studio')
 assert.equal((await lookup({query:'dark',online:'hdris'})).hits.length,1)
 assert.equal(calls,1)
 assert.equal((await lookup({query:'secret',commonsCategory:'Galloping horses'})).hits[0].license,'Public domain')
 assert.equal(calls,2)
 await assert.rejects(lookup({query:'x',limit:6}))
 await assert.rejects(lookup({query:'x',project:'../pilot'}))
 await assert.rejects(lookup({query:'x',online:'other'}))
 await assert.rejects(lookup({query:'x',online:'models',commonsCategory:'Dogs'}))
 const input=[['tools/list',{}],['tools/call',{name:'references',arguments:{query:'cane'}}],['tools/call',{name:'guide',arguments:{topic:'references'}}]]
 const child=spawnSync(process.execPath,['mcp/server.js'],{env:{...process.env,VISIONS_HOME:home},encoding:'utf8',
   input:input.map(([method,params],i)=>JSON.stringify({jsonrpc:'2.0',id:i+1,method,params})).join('\n')+'\n',timeout:15000})
 assert.equal(child.status,0,child.stderr)
 const result=Object.fromEntries(child.stdout.trim().split('\n').map(l=>{const m=JSON.parse(l);return [m.id,m.result]}))
 assert.equal(result[1].tools.find(t=>t.name==='references').annotations.openWorldHint,true)
 assert.equal(JSON.parse(result[2].content[0].text).hits[0].kind,'animal')
 assert.equal(result[3].isError,false)
 console.log('references OK ·',result[1].tools.length,'MCP tools')
}finally{fs.rmSync(home,{recursive:true,force:true})}
