// Both servers use the same JSON-RPC transport. Only the private server
// supplies a wider callable set for backwards compatibility.
import fs from 'node:fs'
import {monitorResource,readMonitor,supportsMonitor} from './monitor-app.js'
import path from 'node:path'
import {createInterface} from 'node:readline'
const OLD=['2025-11-25','2025-06-18','2025-03-26','2024-11-05'],NEW='2026-07-28'
// Native callers keep the first error and its historic wording. An optional
// reporter can collect correctable fields in a single pass, before execution.
export function valid(sc,v,w='arguments',report){
 const child=k=>report?w+'/'+String(k).replaceAll('~','~0').replaceAll('/','~1'):k
 function problem(reason,key){
  if(report)return report(key===undefined?w:child(key),reason)
  throw new Error(w+': '+reason)
 }
 if(sc.enum&&!sc.enum.includes(v))return problem('use one of '+sc.enum.join(', '))
 if(!sc.type)return
 const t=Array.isArray(v)?'array':v===null?'null':typeof v
 if(![sc.type].flat().some(k=>k===t||k==='integer'&&Number.isSafeInteger(v)))
  return problem('expected '+sc.type+', got '+t)
 if(t==='number'&&!Number.isFinite(v))return problem('not a number')
 if(t==='array'){
  if(sc.minItems&&v.length<sc.minItems||sc.maxItems&&v.length>sc.maxItems)
   return problem('needs '+(sc.minItems??0)+' to '+(sc.maxItems??'any')+' items')
  v.forEach((e,i)=>valid(sc.items||{},e,report?child(i):w+'['+i+']',report))
 }
 if(t==='object'&&sc.properties){
  for(const k of sc.required||[])if(v[k]===undefined)problem('"'+k+'" is missing',k)
  for(const k in v){
   if(Object.hasOwn(sc.properties,k))valid(sc.properties[k],v[k],child(k),report)
   else if(sc.additionalProperties===false)
    problem('"'+k+'" does not exist'+(report?'':' (there are: '+Object.keys(sc.properties).join(', ')+')'),k)
  }
 }
}
export function serve({G,TOPICS,INFO,INSTRUCTIONS,PROMPTS,published,callable=published,txt,readGuide=t=>fs.readFileSync(path.join(G,t+'.md'),'utf8')}) {
const defs=published.map(({run,...d})=>d),byName=new Map(callable.map(t=>[t.name,t]))
const send=m=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...m})+'\n'),caps={tools:{},prompts:{},resources:{}},cache={ttlMs:300000,cacheScope:'public'},V='io.modelcontextprotocol/protocolVersion'
// Initialization-based clients negotiate once. Modern requests carry their
// own capabilities, so UI support must not leak between calls or profiles.
const hasMonitor=defs.some(t=>t.name==='monitor')
let negotiated=false
let queue=Promise.resolve();const cancelled=new Set()
async function answer(m){const p=m.params||{},v=p._meta?.[V],modern=v!==undefined;if(modern&&v!==NEW&&!OLD.includes(v))throw{code:-32022,message:'Unsupported protocol version',data:{supported:[NEW,...OLD],requested:v}}
  const app=hasMonitor&&(modern?supportsMonitor(p._meta['io.modelcontextprotocol/clientCapabilities']):negotiated)
  const R=(o,c)=>modern?{resultType:'complete',...o,...(c?cache:{}),_meta:{'io.modelcontextprotocol/serverInfo':INFO}}:o
  switch(m.method){case'server/discover':return{resultType:'complete',supportedVersions:[NEW,...OLD],capabilities:caps,instructions:INSTRUCTIONS,...cache,_meta:{'io.modelcontextprotocol/serverInfo':INFO}}
    case'initialize':negotiated=supportsMonitor(p.capabilities);return{protocolVersion:OLD.includes(p.protocolVersion)?p.protocolVersion:OLD[0],capabilities:caps,serverInfo:INFO,instructions:INSTRUCTIONS};case'ping':return{}
    case'tools/list':{
      const tools=app?defs.map(t=>t.name==='monitor'?{...t,_meta:{...t._meta,ui:{resourceUri:monitorResource.uri}}}:t):defs
      return R({tools},!app)
    }
    case'prompts/list':return R({prompts:PROMPTS.map(({text,...q})=>q)},1);case'prompts/get':{const q=PROMPTS.find(x=>x.name===p.name);if(!q)throw{code:-32602,message:'unknown prompt'};return R({description:q.description,messages:[{role:'user',content:{type:'text',text:q.text(p.arguments||{})}}]})}
    case'resources/list':{
      const resources=TOPICS.map(t=>({uri:`visions://guide/${t}`,name:t,mimeType:'text/markdown'}))
      if(app)resources.push(monitorResource)
      return R({resources},!app)
    }
    case'resources/templates/list':return R({resourceTemplates:[]},1)
    case'resources/read':{
      if(app&&p.uri===monitorResource.uri)return R({contents:[readMonitor()]},1)
      const t=/^visions:\/\/guide\/([\w-]+)$/.exec(p.uri||'')?.[1];if(!TOPICS.includes(t))throw{code:-32602,message:'unknown resource'};return R({contents:[{uri:p.uri,mimeType:'text/markdown',text:readGuide(t)}]},1)}
    case'tools/call':{const t=byName.get(p.name);if(!t)throw{code:-32602,message:`unknown tool "${p.name}"`};const a=p.arguments||{};try{valid(t.inputSchema,a);const go=async()=>{if(cancelled.delete(m.id))throw new Error('cancelled');return t.run(a)};const light=['guide','job','read','project','live'].includes(t.name);const r=light?await go():await(queue=queue.catch(()=>{}).then(go));return R({content:r,isError:false})}catch(e){return R({content:[txt('✗ '+(e?.message||String(e)))],isError:true})}}
    default:throw{code:-32601,message:`method not found: ${m.method}`}}}
const rl=createInterface({input:process.stdin,crlfDelay:Infinity});let open=0,ended=false;const bye=()=>{if(ended&&!open)process.stdout.write('',()=>process.exit(0))}
rl.on('line',async l=>{if(!l.trim())return;let m;try{m=JSON.parse(l)}catch{return send({id:null,error:{code:-32700,message:'not JSON'}})}if(m.id===undefined){if(m.method==='notifications/cancelled')cancelled.add(m.params?.requestId);return}if(!m.method)return;open++;try{send({id:m.id,result:await answer(m)})}catch(e){send({id:m.id,error:{code:e.code||-32603,message:e.message||'error',...(e.data?{data:e.data}:{})}})}finally{open--;bye()}})
rl.on('close',()=>{ended=true;bye()});process.on('uncaughtException',e=>console.error(e))
}
