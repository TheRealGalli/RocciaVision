import assert from 'node:assert/strict'
import {session} from '../bench/bench-ai-client.js'

const normal=await session('',async({rpc,call})=>{
 const {tools}=await rpc('tools/list')
 assert.ok(!tools.some(t=>t.name==='vision_run'))
 return {tools,camera:await call('particle_catalog',{kind:'camera'})}
})
const ai=await session('ai',async({rpc,raw,call})=>{
 const setup=await rpc('initialize',{protocolVersion:'2025-11-25'})
 assert.equal(setup.serverInfo.name,'roccia-visions-ai')
 const discover=await rpc('server/discover')
 assert.ok(discover.instructions.includes('vision_get')||discover.instructions.includes('vision_run'))
 const modern={_meta:{'io.modelcontextprotocol/protocolVersion':'2026-07-28'}}
 const list=await rpc('tools/list',modern)
 assert.equal(list.resultType,'complete')
 assert.deepEqual(list.tools.map(t=>t.name),['vision_help','vision_run','vision_get'])
 assert.deepEqual(list.tools.map(t=>t.annotations.readOnlyHint),[true,false,true])
 const original=normal.result.tools.find(t=>t.name==='particle_video')
 assert.deepEqual((await call('vision_help',{tool:original.name,full:true})).inputSchema,original.inputSchema)
 assert.deepEqual(await call('particle_catalog',{kind:'camera'}),normal.result.camera)
 const exec=(tool,args,opts)=>call('vision_run',{tool,args,...opts})
 const read=(ref,opts)=>call('vision_get',{ref,...opts})
 const reject=async(name,args)=>{
  const reply=await raw(name,args)
  assert.equal(reply.isError,true)
  return reply.content[0].text
 }
 const book=await exec('guide',{topic:'particles'})
 assert.ok(book.page.next>0)
 const next=await read(book.ref,{offset:book.page.next,limit:10})
 assert.equal([...next.page.value].length,10)
 const full=(await read(book.ref,{full:true})).value
 assert.equal(full,(await raw('guide',{topic:'particles'})).content[0].text)
 assert.ok(full.startsWith(book.page.value+next.page.value))
 const params={kind:'camera'}
 const camera=await exec('particle_catalog',params)
 assert.deepEqual((await read(camera.ref,{full:true})).value,normal.result.camera)
 const err=await reject('vision_run',{tool:'particle_catalog',args:{kind:'none'}})
 const base=/base="([^"]+)"/.exec(err)?.[1]
 assert.ok(base)
 assert.equal((await read(base,{input:true})).value.kind,'none')
 const fixed=await exec('particle_catalog',params,{base})
 assert.deepEqual((await read(fixed.ref,{full:true})).value,normal.result.camera)
 assert.match(await reject('vision_run',{tool:'read',base}),/belongs/)
 assert.match(await reject('vision_run',{tool:'vision_run'}),/Unknown tool/)
 assert.match(await reject('vision_run',{tool:'guide',args:{topic:'start',wrong:true}}),/does not exist/)
 assert.match(await reject('vision_get',{ref:base}),/No result/)
 assert.match(await reject('vision_get',{ref:base,input:true,full:true,offset:1}),/without offset/)
 return Buffer.byteLength(JSON.stringify(list.tools))
})
assert.ok(ai.result<Buffer.byteLength(JSON.stringify(normal.result.tools))/10)
console.log('AI profile, original validation, corrections, pages and recovery OK.',ai.result,'bytes of definitions')
