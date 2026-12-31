// A single stdio session. Count the bytes actually sent in each direction,
// including UTF-8 escaping, JSON-RPC envelopes and the newline delimiter.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {fileURLToPath} from 'node:url'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const cwd=fileURLToPath(new URL('../../',import.meta.url))
export async function session(mode,work){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-ai-'))
 const file=mode==='ai'?'mcp/ai.js':'mcp/server.js'
 const child=spawn(process.execPath,[file],{cwd,env:{...process.env,VISIONS_HOME:home,
  ROCCIA_MUSIC_DIR:'',ROCCIA_VISION_TOOLS:mode==='ai'?'':mode}})
 let stderr='',id=0
 child.stderr.on('data',s=>{stderr=(stderr+s).slice(-2000)})
 const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]()
 const done=once(child,'close')
 const timeout=setTimeout(()=>child.kill(),60000)
 const costs={}
 let phase='start'
 const group=name=>{phase=name}
 async function rpc(method,params={}){
  const input=JSON.stringify({jsonrpc:'2.0',id:++id,method,params})+'\n'
  child.stdin.write(input)
  const {value}=await lines.next()
  assert.ok(value,stderr||'Missing reply')
  const cost=costs[phase]??={calls:0,in:0,out:0}
  cost.calls++
  cost.in+=Buffer.byteLength(input)
  cost.out+=Buffer.byteLength(value)+1
  const reply=JSON.parse(value)
  assert.equal(reply.id,id)
  assert.ok(!reply.error,reply.error?.message)
  return reply.result
 }
 const raw=(name,args)=>rpc('tools/call',{name,arguments:args})
 async function call(name,args){
  const r=await raw(name,args)
  const text=r.content[0].text
  assert.equal(r.isError,false,text?.slice(0,600))
  return JSON.parse(text)
 }
 try{
  const result=await work({home,rpc,raw,call,group})
  return {result,costs}
 }finally{
  child.stdin.end()
  const [code]=await done
  clearTimeout(timeout)
  fs.rmSync(home,{recursive:true,force:true})
  assert.equal(code,0,stderr)
 }
}
