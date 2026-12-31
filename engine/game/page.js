import {linkSession} from './commands.js'
import {createSession} from './session.js'
const canvas=document.querySelector('#screen'),status=document.querySelector('#status')
let unlink
const error=e=>{unlink?.();status.textContent='Vision · '+e.message}
async function request(url){
  const r=await fetch(url)
  if(!r.ok)throw Error('Risorsa non disponibile ('+r.status+')')
  return r
}
try{
  status.textContent='Vision · Preparazione delle particelle'
  const config=await (await request('./config')).json()
  const load=async key=>new Float32Array(await (await request('./cloud/'+encodeURIComponent(key))).arrayBuffer())
  let previous=-Infinity,last
  const session=await createSession(canvas,config,load,{onError:error,onFrame({world,active,stats,skipped}){
    if(!stats)return
    const now=performance.now()
    if(last===active&&now-previous<250)return
    last=active;previous=now
    status.textContent=active?
      (config.debug?'Vision · '+stats.points+' punti · passo '+world.clock.tick+' · salti GPU '+skipped:''):
      'Vision · Clic per attivare i comandi'
  }})
  unlink=config.liveControl?linkSession(session):null
  addEventListener('pagehide',()=>{unlink?.();session.destroy()},{once:true})
}catch(e){error(e)}
