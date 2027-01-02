import fs from 'node:fs'
import {withHeavyJob} from '../heavy.js'
import {runSolidJob} from './index.js'

export async function work(file){
  const job=JSON.parse(fs.readFileSync(file,'utf8'))
  if(job.state!=='running')return
  const control=new AbortController()
  const cancel=()=>control.abort()
  const marker=file+'.cancel'
  const check=()=>{if(fs.existsSync(marker))cancel()}
  const timer=setInterval(check,80)
  check()
  process.on('SIGTERM',cancel)
  const put=()=>{
    const tmp=file+'.worker'
    fs.writeFileSync(tmp,JSON.stringify(job))
    fs.renameSync(tmp,file)
  }
  job.pid=process.pid
  let last=0
  const onProgress=v=>{
    check()
    control.signal.throwIfAborted()
    job.progress=+v.toFixed(4)
    if(Date.now()-last>=700){put();last=Date.now()}
  }
  try{
    put()
    job.result=await withHeavyJob('solids '+job.project,()=>{
      control.signal.throwIfAborted()
      return runSolidJob(job.project,job.name,{...job.options,signal:control.signal,onProgress})
    },{timeoutMs:600000,signal:control.signal})
    job.state='done'
    job.progress=1
  }catch(e){
    job.state=control.signal.aborted?'stopped':'failed'
    if(job.state==='failed')job.error=e.message
  }finally{
    clearInterval(timer)
    process.off('SIGTERM',cancel)
    job.finished=Date.now()
    put()
    try{fs.unlinkSync(marker)}catch{}
  }
}
