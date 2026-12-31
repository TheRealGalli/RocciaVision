// Ask the host for public MCP tool schemas only. Authentication stays with Codex.
// Optional read-only Atlas schema lookup in an ephemeral MCP context. No model turn.
import {specialistFlags} from './studio-profile.js'
import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
const hosts={'atlas':'atlas-cloud',higgsfield:'higgsfield'}
export function providerStatus(provider,{timeout=18000,model}={}){
 if(!Object.hasOwn(hosts,provider))throw Error('Choose atlas or higgsfield')
 if(model!==undefined&&(provider!=='atlas'||!/^([a-z0-9._-]+\/){1,2}[a-z0-9._-]+$/i.test(model)||model.length>120))throw Error('Use an Atlas model ID')
 const server=hosts[provider]
 let inventory
 return new Promise(resolve=>{
  const child=spawn('codex',[...(provider==='higgsfield'?specialistFlags():[]),'app-server','--listen','stdio://'],{stdio:['pipe','pipe','ignore']})
  let done=false
  const stop=(state,extra={})=>{
   if(done)return
   done=true
   clearTimeout(deadline)
   child.stdin.end()
   child.kill()
   resolve({provider,server,state,...extra})
  }
  const deadline=setTimeout(()=>stop('timeout'),timeout)
  child.on('error',()=>stop('host-unavailable'))
  child.stdin.on('error',()=>stop('host-unavailable'))
  child.on('close',()=>stop('host-unavailable'))
  const send=(method,params,id)=>child.stdin.write(JSON.stringify({id,method,params})+'\n')
  createInterface({input:child.stdout}).on('line',line=>{
   if(done)return
   try{
    const reply=JSON.parse(line)
    if(reply.error)return stop('unavailable')
    if(reply.id===1){
     send('initialized',{})
     send('mcpServerStatus/list',{serverName:server,detail:'toolsAndAuthOnly'},2)
    }
    if(reply.id===2){
     const x=reply.result.data.find(o=>o.name===server)
     if(!x)return stop('not-listed')
     const tools=Object.fromEntries(Object.entries(x.tools||{}).filter(([k])=>relevant(provider,k)).map(([k,t])=>[k,t.inputSchema||{}]))
     inventory={auth:x.authStatus,runtime:x.runtimeStatus,tools}
     if(model && tools.atlas_get_model_info?.properties?.model){
      send('thread/start',{ephemeral:true},3)
     }else stop(Object.keys(tools).length?'discovered':'no-tools',inventory)
    }
    if(reply.id===3){
     send('mcpServer/tool/call',{threadId:reply.result.thread.id,server,tool:'atlas_get_model_info',arguments:{model}},4)
    }
    if(reply.id===4){
     const result=reply.result
     let info=result.structuredContent
     if(!info&&!result.isError)try{info=JSON.parse(result.content[0].text)}catch{}
     stop('discovered',{...inventory,modelInfo:result.isError?null:info??null})
    }
   }catch{stop('unsupported-host')}
  })
  send('initialize',{clientInfo:{name:'roccia_vision',title:'Roccia Vision',version:'0.4.0'},capabilities:{experimentalApi:true}},1)
 })
}
function relevant(provider,k){
 if(provider==='atlas')return /^atlas_(?:list_models|get_model_info|get_model_costs|get_prediction|get_upload_url|generate_image|use_assets|search_assets)$/.test(k)
 return /^(?:gpu_|scene_builder_3d_|models_|media_|soul_list$|jobs_wait$|generate_3d$|estimate_image_cost$|generate_image$|balance$)/.test(k)&&!/(video|audio)/.test(k)
}
