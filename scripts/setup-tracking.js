// Explicit, optional setup. No npm hooks, global installs or private media.
// MediaPipe Tasks Vision 0.10.32 (Apache-2.0) and Google float16 v1 models.
// npm tarball integrity and individual file digests are pinned independently.
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdir,mkdtemp,readFile,writeFile,rename,rm,lstat} from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

const cache=fileURLToPath(new URL('../.cache/',import.meta.url))
const dest=path.join(cache,'tracking')
const files={
 'vision_bundle.mjs':'de83c48ff329717a27aeb528d5ef5f47f077c628a5302dc483aca5b513e7464b',
 'vision_wasm_internal.js':'6f6b86509cf9e163ea1cfec7edc8cf53732699c04781e4c21c557c1ba402310e',
 'vision_wasm_internal.wasm':'cb3ec20026a9aecc2a81a93c25630ceb5389297ddb7a5f0bd61dd09cde606b9b',
 'face_landmarker.task':'64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
 'hand_landmarker.task':'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'
}
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
async function check(dir){
 if(!(await lstat(dir)).isDirectory())throw Error('Expected a local tracking directory')
 for(const [name,sha] of Object.entries(files)){
  const file=path.join(dir,name)
  if(!(await lstat(file)).isFile()||digest(await readFile(file))!==sha)throw Error('Invalid tracking asset '+name)
 }
}
async function get(url,sha,expected){
 const r=await fetch(url,{signal:AbortSignal.timeout(120000),redirect:'error'})
 if(!r.ok)throw Error(url+' HTTP '+r.status)
 const data=Buffer.alloc(expected)
 let n=0
 for await(const part of r.body){
  if(n+part.length>expected)throw Error('Unexpected size for '+url)
  data.set(part,n)
  n+=part.length
 }
 if(n!==expected||digest(data)!==sha)throw Error('Invalid download '+url)
 return data
}
async function setup(){
 const args=process.argv.slice(2)
 if(args.length>1||args.length&&args[0]!=='--check')throw Error('Usage: node scripts/setup-tracking.js [--check]')
 const exists=await lstat(dest).catch(e=>{if(e.code!=='ENOENT')throw e})
 if(exists||args.length){
  if(!exists)throw Error('Run node scripts/setup-tracking.js to install optional tracking')
  try{await check(dest)}catch(e){throw Error(e.message+'. Move .cache/tracking aside before reinstalling.')}
  return
 }
 await mkdir(cache,{recursive:true})
 const tmp=await mkdtemp(path.join(cache,'setup-tracking-'))
 try{
  console.log('Downloading MediaPipe Tasks Vision 0.10.32 and two v1 models (18.5 MB)')
  const tgz=await get('https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.32.tgz',
   'b362a2b56aafcce7857047c25dc8fd69612fd8e75018e264717d24290e7815c1',6939067)
  const out=path.join(tmp,'tracking')
  await mkdir(out)
  for(const name of Object.keys(files)){
   let data
   if(name.endsWith('.task')){
    const model=name.slice(0,-5)
    data=await get('https://storage.googleapis.com/mediapipe-models/'+model+'/'+model+'/float16/1/'+name,
      files[name],model==='face_landmarker'?3758596:7819105)
   }else{
    const member='package/'+(name.endsWith('.mjs')?'':'wasm/')+name
    data=execFileSync('tar',['-xzOf','-',member],{input:tgz,maxBuffer:16<<20})
   }
   await writeFile(path.join(out,name),data,{flag:'wx'})
  }
  await check(out)
  await rename(out,dest)
 }finally{await rm(tmp,{recursive:true,force:true})}
}
setup().then(()=>console.log('Verified local face and hand tracking in .cache/tracking')).catch(e=>{
 console.error(e.message)
 process.exitCode=1
})
