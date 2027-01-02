// Skip superseded drafts before loading the scene graph, GPU or codecs.
import {setTimeout as sleep} from 'node:timers/promises'
import path from 'node:path'
const [project,name,run,hash,index]=process.argv.slice(2)
const valid=s=>/^[A-Za-z0-9][\w-]{0,60}$/.test(s||'')
async function draft(){
  if(!process.env.VISIONS_HOME||!valid(project)||!valid(name)||
     !/^[a-f0-9-]{36}$/.test(run)||!/^[a-f0-9]{64}$/.test(hash)||!/^\d{1,8}$/.test(index))return
  await sleep(350)
  const {checkpoint}=await import('./studio-preview.js')
  const current=()=>checkpoint(path.join(process.env.VISIONS_HOME,project),name,{resumeRun:run})
  const slot=current()
  if(!slot)return
  // This detached process owns only a disposable frame. A replacement can
  // appear while waiting for the heavy-job lock or while warming WebGPU.
  // Never publish or stop a newer run. On exit the helper releases the OS
  // lock on pipe EOF. A second read tolerates a transient filesystem miss.
  let missed=false
  const watchdog=setInterval(()=>{
    if(current())missed=false
    else if(missed)process.exit(0)
    else missed=true
  },300)
  watchdog.unref()
  try{
    const {renderSavedDraft,closeAll}=await import('./project.js')
    const {close}=await import('./studio.js')
    // renderSavedDraft rechecks both ownership and content after import and wait.
    try{await renderSavedDraft(project,name,run,hash,Number(index))}
    finally{await closeAll();await close()}
  }catch(e){slot.finish(false);throw e}
  finally{clearInterval(watchdog)}
}
try{await draft()}catch{process.exitCode=1}
