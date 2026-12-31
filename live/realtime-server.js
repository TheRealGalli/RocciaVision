// One loopback room per process. Video, landmarks and sound stay in the tab.
import http from 'node:http'
import {randomBytes} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {realpathSync,statSync,readFileSync,createReadStream} from 'node:fs'
import {validateBindings} from '../engine/realtime/signals.js'
import {validateZones} from '../engine/realtime/contacts.js'

const root=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const modules=['live/field.js','engine/realtime/signals.js','live/room.js','live/inputs.js','live/mask.js','live/sampler.js',
 'engine/realtime/contacts.js','engine/realtime/face.js','engine/core/face-rig.js']
const runtime=['vision_bundle.mjs','vision_wasm_internal.js','vision_wasm_internal.wasm']
const models=['face_landmarker.task','hand_landmarker.task']
const types={mjs:'text/javascript',js:'text/javascript',task:'application/octet-stream',wasm:'application/wasm'}
const assets=new Map(modules.map(file=>['/'+file,file]))
for(const item of [...runtime,...models])assets.set('/tracking/'+item,'.cache/tracking/'+item)
const headers={
 'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
 'permissions-policy':'camera=(self), microphone=(), geolocation=()',
 'cross-origin-resource-policy':'same-origin','cross-origin-opener-policy':'same-origin',
 'content-security-policy':"default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; connect-src 'self'; media-src 'self' blob:; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
}
function localFile(file){
 const p=join(root,file)
 try{if(realpathSync(p)===p&&statSync(p).isFile())return p}catch{}
}
function tracking(){
 const present=name=>!!localFile('.cache/tracking/'+name)
 const available=runtime.every(present)
 return {face:available&&present(models[0]),hands:available&&present(models[1])}
}
function config(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['zones','mask','field','bindings'].includes(k)))
   throw Error('realtime: expected optional zones, mask, field and bindings')
 const {zones,mask,field,bindings}=input
 const data={}
 if(field!==undefined){
  if(typeof field!=='boolean')throw Error('realtime: field must be boolean')
  data.field=field
 }
 if(bindings!==undefined)data.bindings=validateBindings(bindings)
 if(zones!==undefined)data.zones=validateZones(zones)
 if(mask!==undefined){
  if(!mask||typeof mask!=='object'||Array.isArray(mask)||Object.keys(mask).some(k=>!['color','count'].includes(k)))
   throw Error('realtime: mask expects color and count')
  const {color='#ffd448',count=2600}=mask
  if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color)||!Number.isInteger(count)||count<100||count>10000)
   throw Error('realtime: mask needs color #RRGGBB and integer count 100..10000')
  data.mask={color,count}
 }
 return JSON.stringify(data).replaceAll('<','\\u003c')
}

let room
export function checkRealtime(){
 return {active:!!room?.url,tracking:tracking()}
}
export async function closeRealtime(){
 if(!room)return {active:false}
 const session=room
 await session.ready
 if(session===room){
  room=undefined
  session.server.close()
  session.server.closeAllConnections()
 }
 return {active:false}
}

export async function openRealtime(input={}){
 const data=config(input)
 if(room){
  if(data!=='{}'&&room.data!==data)throw Error('realtime: close the current room before changing its configuration')
  return room.ready
 }
 const page=readFileSync(join(root,'live/room.html'),'utf8').replace('{{CONFIG}}',()=>data)
 const key=randomBytes(24).toString('hex')
 const session={data}
 const server=session.server=http.createServer((req,res)=>{
  function send(status,body='',type='text/plain'){
   res.writeHead(status,{...headers,'content-type':type})
   res.end(body)
  }
  if(req.method!=='GET')return send(405)
  if(req.headers.host!==session.host||req.headers.origin&&req.headers.origin!==session.origin)
   return send(403)
  let url
  try{url=new URL(req.url,session.origin)}catch{return send(400)}
  if(url.origin!==session.origin)return send(403)
  const file=assets.get(url.pathname)
  if(file){
   const path=localFile(file)
   if(!path)return send(404)
   const stream=createReadStream(path)
   stream.on('error',()=>res.destroy())
   res.on('close',()=>stream.destroy())
   res.writeHead(200,{...headers,'content-type':types[file.split('.').pop()]})
   stream.pipe(res)
   return
  }
  if(url.searchParams.get('k')!==key)return send(403)
  if(url.pathname==='/')return send(200,page,'text/html; charset=utf-8')
  if(url.pathname==='/alive')return send(200,'{"active":true}','application/json')
  send(404)
 })
 room=session
 session.ready=new Promise((resolve,reject)=>{
  server.once('error',error=>{
   if(room===session)room=undefined
   reject(error)
  })
  server.listen(0,'127.0.0.1',()=>{
   session.host='127.0.0.1:'+server.address().port
   session.origin='http://'+session.host
   session.url=session.origin+'/?k='+key
   resolve({url:session.url,...checkRealtime()})
  })
 })
 return session.ready
}
