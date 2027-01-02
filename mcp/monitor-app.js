// MCP Apps (SEP-1865). The resource is identical for every project. Only the
// host delivers a draft after initialization. No server state lives in HTML.
const mimeType='text/html;profile=mcp-app'
const uri='ui://roccia-vision/monitor-v1.html'
const ui={csp:{connectDomains:[],resourceDomains:[],frameDomains:[]},prefersBorder:true}
export const monitorResource={uri,name:'Roccia Vision · Montaggio',mimeType,_meta:{ui}}
export function supportsMonitor(capabilities){
 const types=capabilities?.extensions?.['io.modelcontextprotocol/ui']?.mimeTypes
 return Array.isArray(types)&&types.includes(mimeType)
}

export function readMonitor(){
 return {uri,mimeType,_meta:{ui},text:`<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Roccia Vision · Montaggio</title>
<style>
[hidden]{display:none}*{box-sizing:border-box}body{margin:0;background:#100f0d;color:#FFF3C4;font:14px/1.45 system-ui,sans-serif}
main{padding:16px;overflow-wrap:anywhere}header,footer,label{display:flex;align-items:center;gap:12px}
header,footer{justify-content:space-between;flex-wrap:wrap}strong{font-size:18px;letter-spacing:-.7px}
b{color:#FF6A1A}small,output{font:12px/1.5 ui-monospace,monospace;color:#e5dabc}
p{margin:10px 0}#rows{max-height:270px;overflow:auto}label{cursor:pointer;padding:9px 5px;border-top:1px solid #373329}
label:hover{background:#24221c}input{width:18px;height:18px;accent-color:#FF6A1A;flex:none}
label span{flex:1}label small{display:block}input:not(:checked)+span{color:#b8ae98;text-decoration:line-through}
button{border:0;border-radius:8px;padding:10px 14px;font:inherit;font-weight:650;background:#FF6A1A;color:#100f0d;cursor:pointer}
button:disabled{opacity:.5;cursor:default}#undo{background:#302d24;color:#FFF3C4}
:focus-visible{outline:2px solid #FFF3C4;outline-offset:2px}
footer{padding-top:10px}#status{white-space:pre-wrap;max-height:160px;overflow:auto}
</style></head>
<body><main id="panel">
<header><strong>Roccia <b>Vision</b></strong><output id="name">Montaggio</output></header>
<p id="info"></p><div id="rows"></div>
<p id="status" role="status">Attendo la bozza…</p>
<footer id="actions" hidden><button id="undo">Ripristina</button><button id="apply"></button></footer>
</main><script>(${monitorView.toString()})()</script></body></html>`}
}

// Runs only in the host's sandbox. Delivering tool results never triggers a
// write. A second, explicit click confirms the exact selection under review.
function monitorView(){
 const get=id=>document.getElementById(id)
 const rows=get('rows'),status=get('status'),apply=get('apply'),undo=get('undo')
 const version='2026-01-26'
 const send=message=>window.parent.postMessage({jsonrpc:'2.0',...message},'*')
 const notify=(method,params={})=>send({method,params})
 const isId=s=>typeof s==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,60}$/.test(s)
 let caps,input,base,checks=[],confirming=false,pending,stale=false,closed=false,received=false,id=1,observer
 function parse(result){
  if(result?.isError||result?.content?.[0]?.type!=='text')return
  try{return JSON.parse(result.content[0].text)}catch{}
 }
 function valid(record,revision){
  const d=record?.draft
  return isId(input?.project)&&isId(input.name)&&record?.project===input.project&&record.name===input.name&&
   Number.isSafeInteger(record.revision)&&record.revision>0&&(revision===undefined||record.revision===revision)&&
   d?.schema==='roccia.monitor/1'&&Array.isArray(d.shots)&&d.shots.length<=128&&Number.isInteger(d.fps)&&d.fps>0&&
   d.shots.every(s=>isId(s?.id)&&isId(s.work)&&typeof s.off==='boolean'&&Number.isSafeInteger(s.frames)&&s.frames>0)
 }
 function selection(){
  const {project,name,revision,draft}=base
  const shots=draft.shots.map((s,i)=>({...s,off:!checks[i].checked}))
  const changes=shots.filter((s,i)=>s.off!==draft.shots[i].off).map(({id,off})=>({id,off}))
  const proposal='Proposta di montaggio. Verifica la revisione e chiedimi conferma prima di salvare.\n'+
   JSON.stringify({project,name,revision,changes})
  return {args:{do:'save',project,name,revision,draft:{...draft,shots}},changes,proposal}
 }
 function refresh(){
  const {args:{draft},changes,proposal}=selection()
  const active=draft.shots.filter(s=>!s.off)
  const frames=(draft.fixed?draft.shots:active).reduce((n,s)=>n+s.frames,0)
  const warning=draft.fixed&&active.length<checks.length?' · Vuoti da riempire prima del montaggio':''
  get('info').textContent=active.length+' / '+checks.length+' scene · '+(frames/draft.fps).toFixed(2)+' s · '+draft.fps+' fps'+warning
  for(const box of checks)box.disabled=!!pending
  undo.disabled=!changes.length||!!pending
  const canSend=caps.serverTools||caps.message?.text
  apply.hidden=!canSend
  apply.disabled=stale||undo.disabled||frames>900*draft.fps
  apply.textContent=caps.serverTools?(confirming?'Conferma salvataggio':'Salva revisione'):(confirming?'Conferma invio':'Proponi in chat')
  status.textContent=stale?'Rileggi la bozza prima di riprovare.':pending?'Attendo conferma dal client…':frames>900*draft.fps?'Durata oltre 900 secondi.':
   !changes.length?'Seleziona le scene da includere.':!canSend?'Copia in chat questa proposta.\n'+proposal:
   confirming?(caps.serverTools?'Creare la revisione '+(base.revision+1)+'?':'Inviare in chat la proposta senza salvarla?'):
   'Modifiche in anteprima · '+changes.length
 }
 function show(record){
  base=record
  get('name').textContent=record.project+' / '+record.name+' · r'+record.revision
  rows.replaceChildren()
  checks=record.draft.shots.map((s,i)=>{
   const label=document.createElement('label'),box=document.createElement('input')
   const text=document.createElement('span'),detail=document.createElement('small')
   box.type='checkbox'
   box.checked=!s.off
   box.onchange=()=>{confirming=false;refresh()}
   text.textContent=(i+1)+' · '+s.id
   detail.textContent=s.work+' · '+s.first+'–'+(s.first+s.frames-1)+(s.camera?' · '+s.camera:'')
   text.append(detail)
   label.append(box,text)
   rows.append(label)
   return box
  })
  get('actions').hidden=false
  refresh()
 }
 undo.onclick=()=>{
  if(pending||closed||!base)return
  confirming=false
  show(base)
 }
 apply.onclick=()=>{
  if(closed||!base||pending||apply.hidden||apply.disabled)return
  const {args,changes,proposal}=selection()
  if(!changes.length)return
  if(!confirming){confirming=true;refresh();return}
  confirming=false
  const save=!!caps.serverTools
  pending={id:++id,save}
  refresh()
  if(save)send({id,method:'tools/call',params:{name:'monitor',arguments:args}})
  else send({id,method:'ui/message',params:{role:'user',content:[{type:'text',text:proposal}]}})
 }
 function stop(message){
  closed=true
  observer?.disconnect()
  rows.replaceChildren()
  get('actions').hidden=true
  status.textContent=message
 }
 window.addEventListener('message',e=>{
  const m=e.data
  if(closed||e.source!==window.parent||m?.jsonrpc!=='2.0')return
  if(m.method==='ui/resource-teardown'){
   stop('Monitor chiuso.')
   send({id:m.id,result:{}})
   return
  }
  if(!caps){
   if(m.id!==1||m.method)return
   if(m.result?.protocolVersion!==version)return stop('Client incompatibile. Consulta il risultato testuale.')
   caps=m.result.hostCapabilities||{}
   notify('ui/notifications/initialized')
   if(typeof ResizeObserver==='function'){
    observer=new ResizeObserver(()=>notify('ui/notifications/size-changed',{height:get('panel').offsetHeight}))
    observer.observe(get('panel'))
   }
   return
  }
  if(m.method==='ui/notifications/tool-cancelled')return stop('Operazione annullata.')
  if(m.method==='ui/notifications/tool-input'&&!input)input=m.params?.arguments
  if(m.method==='ui/notifications/tool-result'&&!received){
   received=true
   const record=parse(m.params)
   if(input?.do==='read'&&valid(record,input.revision))show(record)
   else status.textContent=m.params?.isError?'Operazione non riuscita. Consulta il risultato testuale.':
    'Per scegliere le scene chiedi di leggere una bozza con monitor read.'
  }
  if(!pending||m.id!==pending.id||m.method)return
  const {save}=pending
  pending=null
  refresh()
  if(!save){
   status.textContent=m.result&&!m.result.isError?'Proposta inviata. Bozza invariata.':'Invio non confermato. Bozza invariata.'
   return
  }
  const record=parse(m.result)
  if(!valid(record,base.revision+1)){
   stale=true
   status.textContent='Salvataggio non confermato. Rileggi la bozza prima di riprovare.'
   apply.disabled=true
   return
  }
  show(record)
  status.textContent='Salvata la revisione '+record.revision+'.'
 })
 send({id,method:'ui/initialize',params:{appInfo:{name:'roccia-monitor',version:'1.0.0'},
  appCapabilities:{availableDisplayModes:['inline']},protocolVersion:version}})
}
