import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {openMonitor,closeMonitor} from '../engine/monitor/server.js'

const args=process.argv.slice(2),opts={}
let launch=false,timing
for(let i=0;i<args.length;i++){
 const a=args[i]
 if(a==='--open')launch=true
 else if(a==='--timing'&&args[i+1]){
  const file=args[++i],stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size>8*1024*1024)throw Error('Scegli un file JSON dei tempi fino a 8 MiB.')
  timing=JSON.parse(fs.readFileSync(file,'utf8'))
 }
 else if(['--work','--draft','--model','--frame','--edit'].includes(a)&&args[i+1]){
  const v=args[++i]
  opts[a.slice(2)]=a==='--frame'?Number(v):v
 }else if(!a.startsWith('--')&&!opts.project)opts.project=a
 else throw Error('node live/monitor-cli.js [project] [--work name | --model assets/a.rvp | --draft name | --edit name] [--frame N] [--timing file.json] [--open]')
}
const {url}=await openMonitor(opts,timing)
console.log('Roccia Vision · Monitor\nIndirizzo locale privato · Ctrl+C per chiudere\n'+url)
if(launch){
 const cmd=process.platform==='darwin'?'open':process.platform==='win32'?'rundll32':'xdg-open'
 const child=spawn(cmd,cmd==='rundll32'?['url.dll,FileProtocolHandler',url]:[url],{stdio:'ignore'})
 child.on('error',()=>console.log('Apri il link sopra nel browser.'))
}
for(const sig of ['SIGINT','SIGTERM','SIGHUP'])process.once(sig,()=>closeMonitor())
