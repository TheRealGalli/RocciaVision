// Feed the actual ui:// resource to a tiny host double. No network or browser.
import assert from 'node:assert/strict'
import {runInNewContext} from 'node:vm'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {session} from '../bench/bench-ai-client.js'

const mime='text/html;profile=mcp-app'
const capabilities={extensions:{'io.modelcontextprotocol/ui':{mimeTypes:[mime]}}}
const modern={'io.modelcontextprotocol/protocolVersion':'2026-07-28'}
const enabled={_meta:{...modern,'io.modelcontextprotocol/clientCapabilities':capabilities}}
const project='studio',name='first-cut'
const input={do:'read',project,name}
const draft={schema:'roccia.monitor/1',fixed:true,fps:24,size:[128,128],
 shots:[{id:'one',work:'art',first:0,frames:24,off:false,camera:'orbit'},
  {id:'two',work:'art',first:24,frames:12,off:false}]}
const text=record=>({content:[{type:'text',text:JSON.stringify(record)}],isError:false})

function iframe(html,caps,record){
 class Element{
  children=[]
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(){this.children=[]}
 }
 const nodes={},sent=[]
 for(const [,id] of html.matchAll(/ id="(\w+)"/g))nodes[id]=new Element()
 const parent={postMessage:m=>sent.push(structuredClone(m))}
 let receive
 const message=(packet,source=parent)=>receive({source,data:{jsonrpc:'2.0',...packet}})
 const window={parent,addEventListener:(type,fn)=>{if(type==='message')receive=fn}}
 const document={getElementById:id=>nodes[id],createElement:()=>new Element()}
 runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],{window,document},{timeout:2000})
 assert.equal(sent.length,1)
 const init=sent.shift()
 assert.equal(init.method,'ui/initialize')
 assert.equal(init.params.protocolVersion,'2026-01-26')
 const ack={id:init.id,result:{protocolVersion:init.params.protocolVersion,hostCapabilities:caps,hostContext:{},hostInfo:{name:'test',version:'1'}}}
 message(ack,{})
 assert.equal(sent.length,0)
 message(ack)
 assert.equal(sent.shift().method,'ui/notifications/initialized')
 const notify=(method,params)=>message({method:'ui/notifications/'+method,params})
 notify('tool-input-partial',{arguments:{...input,project:'wrong'}})
 notify('tool-input',{arguments:input})
 notify('tool-result',text(record))
 assert.equal(sent.length,0)
 function toggle(i){
  const check=nodes.rows.children[i].children[0]
  assert.equal(check.disabled,false)
  check.checked=!check.checked
  check.onchange()
 }
 return {nodes,sent,message,toggle,confirm:()=>nodes.apply.onclick()}
}

await session('full',async({home,rpc,raw,call})=>{
 const find=async p=>(await rpc('tools/list',p)).tools.find(t=>t.name==='monitor')
 const resources=async p=>(await rpc('resources/list',p)).resources.filter(r=>r.uri.startsWith('ui://'))
 const legacy=await find()
 assert.ok(legacy&&!legacy._meta?.ui)
 assert.deepEqual(await resources(),[])
 assert.deepEqual(await find({_meta:{...modern,'io.modelcontextprotocol/clientCapabilities':{
  extensions:{'io.modelcontextprotocol/ui':{mimeTypes:['text/html']}}}}}),legacy)
 const uri=(await find(enabled))._meta.ui.resourceUri
 assert.ok(uri.startsWith('ui://'))
 assert.equal((await resources(enabled))[0].uri,uri)
 assert.deepEqual(await find({_meta:modern}),legacy)
 assert.deepEqual(await resources(),[])
 await assert.rejects(rpc('resources/read',{uri}),/unknown resource/)
 await rpc('initialize',{protocolVersion:'2025-11-25',capabilities})
 const enriched=await find()
 assert.equal(enriched._meta.ui.resourceUri,uri)
 delete enriched._meta
 assert.deepEqual(enriched,legacy)
 assert.equal((await resources()).length,1)
 assert.deepEqual(await resources({_meta:modern}),[])
 const [resource]=(await rpc('resources/read',{uri})).contents
 assert.equal(resource.mimeType,mime)
 assert.deepEqual(resource._meta.ui.csp.connectDomains,[])
 const html=resource.text
 assert.doesNotMatch(html,/https?:|fetch\(|\.innerHTML/)
 const root=join(home,project)
 for(const d of ['assets','out','versions'])mkdirSync(join(root,d),{recursive:true})
 await call('monitor',{do:'save',project,name,revision:0,draft})
 const record=await call('monitor',input)
 assert.deepEqual(record,{project,name,revision:1,draft})
 const server={serverTools:{}}
 const {nodes,toggle,confirm,sent,message}=iframe(html,server,record)
 assert.equal(nodes.rows.children.length,2)
 toggle(0)
 assert.match(nodes.info.textContent,/Vuoti/)
 confirm()
 // Changing the selection revokes confirmation, even when toggled back.
 toggle(0);toggle(0);confirm()
 assert.equal(sent.length,0)
 confirm();confirm()
 assert.equal(sent.length,1)
 const request=sent.shift()
 assert.equal(request.method,'tools/call')
 const edited=structuredClone(draft)
 edited.shots[0].off=true
 assert.deepEqual(request.params,{name:'monitor',arguments:{project,name,do:'save',revision:1,draft:edited}})
 assert.equal(nodes.rows.children[0].children[0].disabled,true)
 const result=await rpc(request.method,request.params)
 assert.equal(result.isError,false)
 message({id:request.id,result})
 assert.equal((await call('monitor',input)).revision,2)
 assert.equal(nodes.rows.children[0].children[0].checked,false)
 toggle(0);confirm();confirm()
 const restore=sent.shift()
 assert.deepEqual(restore.params.arguments,{project,name,do:'save',revision:2,draft})
 await call('monitor',{project,name,do:'save',revision:2,draft})
 const conflict=await raw('monitor',restore.params.arguments)
 assert.equal(conflict.isError,true)
 message({id:restore.id,result:conflict})
 assert.match(nodes.status.textContent,/Rileggi/)
 assert.equal(nodes.apply.disabled,true)
 message({method:'ui/resource-teardown',id:10,params:{}})
 assert.deepEqual(sent.shift(),{jsonrpc:'2.0',id:10,result:{}})
 const chat=iframe(html,{message:{text:{}}},record)
 chat.toggle(1);chat.confirm()
 assert.equal(chat.sent.length,0)
 chat.confirm()
 const proposal=chat.sent.shift()
 assert.equal(proposal.method,'ui/message')
 assert.equal(proposal.params.role,'user')
 assert.match(proposal.params.content[0].text,/"changes":\[\{"id":"two","off":true\}\]/)
 assert.ok(!proposal.params.content[0].text.includes('"draft"'))
 const manual=iframe(html,{},record)
 manual.toggle(0);manual.confirm()
 assert.equal(manual.sent.length,0)
 assert.match(manual.nodes.status.textContent,/Copia in chat/)
 const mismatch=iframe(html,server,{...record,name:'other'})
 assert.equal(mismatch.nodes.rows.children.length,0)
})
await session('ai',async({rpc})=>{
 await rpc('initialize',{protocolVersion:'2025-11-25',capabilities})
 assert.ok(!(await rpc('tools/list')).tools.some(t=>t._meta?.ui))
 assert.ok(!(await rpc('resources/list')).resources.some(r=>r.uri.startsWith('ui://')))
})
console.log('Monitor MCP App OK · optional capability, host handshake, edit, confirm, conflict and chat fallback')
