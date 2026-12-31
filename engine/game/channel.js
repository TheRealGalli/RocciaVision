// Optional, ephemeral connection from the owning Node process to one local
// page. Only the Node caller issues commands. Browser POSTs can acknowledge
// the active command, never run one or write a project.
import {mutation,validateHistory} from './commands.js'
import {validatePick} from './pick.js'
import {randomBytes} from 'node:crypto'
import {createInterface} from 'node:readline'

const limit=128*1024
export function createChannel({timeout=5000}={}){
  let page,pending,closed=false
  function fail(message){
    if(!pending)return
    clearTimeout(pending.timer)
    const reject=pending.reject
    pending=null
    reject(Error(message))
  }
  function connect(res,headers,send){
    if(closed||page)return send(409)
    page=res
    res.on('close',()=>{
      if(page!==res)return
      page=null
      fail('page disconnected, read state before retrying')
    })
    res.writeHead(200,{...headers,'Content-Type':'text/event-stream','X-Accel-Buffering':'no'})
    res.write(': connected\n\n')
  }
  async function command(data){
    if(closed||!page)throw Error('no active page')
    if(pending)throw Error('command in progress')
    if(!['state','edit','preview','trace','sweep','mechanics','walk','undo','redo','inspect','survey','capture','pick','locate'].includes(data?.op))throw Error('unknown command')
    if(data.op==='pick'||data.op==='locate')validatePick(data)
    if(data.op==='capture'&&Object.keys(data).some(k=>!['op','expectedVersion','offset'].includes(k)))
      throw Error('capture: unexpected command field')
    if(data.op==='survey'&&data.changes!==undefined)throw Error('survey: cannot edit')
    if(data.routes!==undefined&&(!Array.isArray(data.routes)||!data.routes.length||data.routes.length>8))
      throw Error('expected 1..8 routes')
    if((data.op==='trace'||data.op==='sweep')&&(!Array.isArray(data.rays)||!data.rays.length||data.rays.length>64))
      throw Error('expected 1..64 rays')
    validateHistory(data)
    if(data.op==='edit'||data.op==='preview'){
      if(!Number.isSafeInteger(data.expectedVersion))throw Error('expectedVersion required')
      mutation(data)
    }else if(data.transform!==undefined)throw Error('transform requires edit or preview')
    const id=randomBytes(16).toString('hex')
    const message=JSON.stringify(data.op==='state'?{id,op:data.op,ids:data.ids,timings:data.timings===true,...(data.hits===true?{hits:true}:{}),
      ...(data.navigation===true?{navigation:true}:{}),...(data.stride===true?{stride:true}:{}),
      ...(data.perception===true?{perception:true}:{}),...(data.muzzles===true?{muzzles:true}:{}),
      ...(data.markers!==undefined?{markers:data.markers}:{})}:
      data.op==='inspect'?{id,op:data.op,ids:data.ids,anchors:data.anchors,expectedVersion:data.expectedVersion}:
      data.op==='survey'?{id,op:data.op,query:data.query,expectedVersion:data.expectedVersion}:
      data.op==='capture'?{id,op:data.op,expectedVersion:data.expectedVersion,offset:data.offset}:
      data.op==='pick'?{id,op:data.op,expectedVersion:data.expectedVersion,expectedFrame:data.expectedFrame,
        points:data.points,layers:data.layers,solidsOnly:data.solidsOnly,actors:data.actors}:
      data.op==='locate'?{id,op:data.op,expectedVersion:data.expectedVersion,expectedFrame:data.expectedFrame,
        targets:data.targets,actors:data.actors}:
      data.op==='mechanics'?{id,op:data.op,fits:data.fits}:
      (data.op==='trace'||data.op==='sweep')?{id,op:data.op,rays:data.rays,expectedVersion:data.expectedVersion}:
      {id,op:data.op,changes:data.changes,transform:data.transform,expectedVersion:data.expectedVersion,
        routes:data.routes,restore:data.restore,steps:data.steps})
    if(Buffer.byteLength(message)>limit)throw Error('command too large')
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>fail('timeout, read state before retrying'),timeout)
      pending={id,resolve,reject,timer}
      page.write('data: '+message+'\n\n')
    })
  }
  async function ack(req,send){
    const n=Number(req.headers['content-length'])
    if(!Number.isSafeInteger(n)||n<1||n>limit||req.headers['content-type']!=='application/json')return send(400)
    try{
      let s=''
      req.setEncoding('utf8')
      for await(const chunk of req)s+=chunk
      const result=JSON.parse(s)
      if(!pending||result?.id!==pending.id)return send(409)
      if(result.error)fail(String(result.error).slice(0,512))
      else if(!Number.isSafeInteger(result.state?.version))return send(400)
      else{
        const {timer,resolve}=pending
        pending=null
        clearTimeout(timer)
        resolve(result.state)
      }
      send(200)
    }catch{send(400)}
  }
  function close(){
    closed=true
    fail('host closed')
    page?.end()
    page=null
  }
  return {connect,ack,command,close,get connected(){return !!page}}
}

export async function stdinCommands(host,input=process.stdin,output=process.stdout,signal){
  const reader=createInterface({input,crlfDelay:Infinity,signal})
  for await(const line of reader){
    try{
      if(line.length>limit)throw Error('request too large')
      const data=JSON.parse(line)
      output.write(JSON.stringify({ok:true,state:await host.command(data)})+'\n')
    }catch(error){output.write(JSON.stringify({ok:false,error:error.message})+'\n')}
  }
}
