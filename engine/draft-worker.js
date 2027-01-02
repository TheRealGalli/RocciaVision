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
  const slot=checkpoint(path.join(process.env.VISIONS_HOME,project),name,{resumeRun:run})
  if(!slot)return
  try{
    const {renderSavedDraft,closeAll}=await import('./project.js')
    const {close}=await import('./studio.js')
    // renderSavedDraft rechecks both ownership and content after import and wait.
    try{await renderSavedDraft(project,name,run,hash,Number(index))}
    finally{await closeAll();await close()}
  }catch(e){slot.finish(false);throw e}
}
try{await draft()}catch{process.exitCode=1}
