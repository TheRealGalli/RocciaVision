// HTTP contract on loopback. All project data is disposable. "Media" are a
// few inert bytes to exercise byte ranges without opening any real resource.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const tmp=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'monitor-http-')))
const old={VISIONS_HOME:process.env.VISIONS_HOME,ROCCIA_MUSIC_DIR:process.env.ROCCIA_MUSIC_DIR}
process.env.VISIONS_HOME=path.join(tmp,'vision')
process.env.ROCCIA_MUSIC_DIR=path.join(tmp,'audio')
const project='studio',work='opening',name='cut'
const root=path.join(process.env.VISIONS_HOME,project)
const put=(file,data)=>{
 fs.mkdirSync(path.dirname(file),{recursive:true})
 fs.writeFileSync(file,Buffer.isBuffer(data)?data:JSON.stringify(data))
}
const bytes=Buffer.from([255,216,255,1,2,3,255,217])
const model='assets/test.rvp'
const base={size:[576,720],fps:24,duration:3,acts:[
 {name:'One',world:'model',set:{scene:model}},
 {name:'Two',from:1,world:[{name:'stars'},{name:'model',set:{scene:model}}]},
 {name:'Three',from:2,world:'model',set:{scene:'assets/missing.rvp'}}
]}
const draft={schema:'roccia.monitor/1',fps:24,size:base.size,fixed:false,
 shots:[{id:'s1',work,first:0,frames:24,off:false}]}
async function request(url,params,status=200){
 const response=await fetch(url+'request',{method:'POST',
  headers:{origin:new URL(url).origin,'content-type':'application/json'},
  body:JSON.stringify({project,...params})})
 const data=await response.json()
 assert.equal(response.status,status,params.do+' '+(data.error??''))
 return data
}
async function init(url){
 const r=await fetch(url+'init')
 assert.equal(r.status,200)
 return r.json()
}
let close
try{
 put(path.join(root,work+'.json'),base)
 put(path.join(root,model),bytes)
 put(path.join(root,'out/opening-studio/tavola.jpg'),bytes)
 put(path.join(root,'out/opening-studio/risultato.json'),{name:work,...base,frames:72,video:'out/opening.mp4'})
 put(path.join(root,'out/opening-studio/ricetta.json'),{name:work})
 put(path.join(root,'out/opening.mp4'),bytes)
 put(path.join(root,'assets/demo.wav'),bytes)
 put(path.join(root,'assets/demo.timing.json'),{schema:'roccia.timing/1',title:'Demo',bpm:120,seconds:3,
  source:{sound:'assets/demo.wav',version:'v2'}})
 const edit={name:'old',schema:'roccia.av-edit/1',mode:'render',totalFrames:24,frames:24,fps:24,size:base.size,
  recipe:{name:'old',mode:'render',fps:24,size:base.size,shots:[{work,frames:24}]},
  timeline:[{from:0,to:24,start:0,work,frames:24}]}
 put(path.join(root,'out/av-edit/old/timeline.json'),edit)
 fs.mkdirSync(path.join(process.env.VISIONS_HOME,'another'))
 put(path.join(process.env.ROCCIA_MUSIC_DIR,'motore/src/roccia_music/server.py'),Buffer.alloc(0))
 const {openMonitor,closeMonitor,checkMonitor}=await import('../../engine/monitor/server.js')
 close=closeMonitor
 assert.equal(checkMonitor().active,false)
 const picker=await openMonitor()
 assert.equal(new URL(picker.url).hostname,'127.0.0.1')
 assert.deepEqual(await init(picker.url),{projects:['another',project],focus:{}})
 assert.deepEqual(await (await fetch(picker.url+'audio')).json(),[])
 const focus={project,work,frame:25}
 const {url}=await openMonitor(focus)
 assert.equal(checkMonitor().active,true)
 assert.deepEqual(await init(url),{projects:[project],focus})
 assert.deepEqual(await request(url,{do:'list'}),{project,drafts:[]})
 const c=await request(url,{do:'catalog'})
 assert.equal(c.works.length,1)
 const [take]=c.works
 assert.equal(take.name,work)
 assert.equal(take.frames,72)
 assert.equal(take.segments[1].first,24)
 assert.deepEqual(take.segments.map(s=>s.model),[model,model,undefined])
 assert.deepEqual(c.drafts,[])
 assert.deepEqual(c.edits.map(e=>e.name),['old'])
 assert.deepEqual(await request(url,{do:'edit',name:'old'}),draft)
 const sheet=await fetch(url+take.sheet)
 assert.equal(sheet.headers.get('content-type'),'image/jpeg')
 assert.deepEqual(Buffer.from(await sheet.arrayBuffer()),bytes)
 const audio=await fetch(url+c.songs[0].url)
 assert.equal(audio.headers.get('content-type'),'audio/wav')
 assert.deepEqual(Buffer.from(await audio.arrayBuffer()),bytes)
 const media=url+take.video
 const head=await fetch(media,{method:'HEAD'})
 assert.equal(head.status,200)
 assert.equal(head.headers.get('content-type'),'video/mp4')
 assert.equal(head.headers.get('content-length'),'8')
 assert.equal(head.headers.get('accept-ranges'),'bytes')
 assert.equal((await head.arrayBuffer()).byteLength,0)
 for(const [range,start,end] of [['1-4',1,4],['6-',6,7],['-3',5,7],['4-10',4,7]]){
  const res=await fetch(media,{headers:{range:'bytes='+range}})
  assert.equal(res.status,206)
  assert.equal(res.headers.get('content-range'),'bytes '+start+'-'+end+'/8')
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),bytes.subarray(start,end+1))
 }
 const missed=await fetch(media,{headers:{range:'bytes=8-'}})
 assert.equal(missed.status,416)
 assert.equal(missed.headers.get('content-range'),'bytes */8')
 // After removing the fake preview the work remains selectable by its sheet.
 fs.unlinkSync(path.join(root,'out/opening.mp4'))
 const [again]=(await request(url,{do:'catalog'})).works
 assert.equal(again.video,undefined)
 assert.equal(again.sheet,take.sheet)
 assert.equal(again.source,work+'.json')
 fs.unlinkSync(path.join(root,'out/opening-studio/tavola.jpg'))
 const [recipeOnly]=(await request(url,{do:'catalog'})).works
 assert.equal(recipeOnly.sheet,undefined)
 assert.equal(recipeOnly.frames,72)
 const save={do:'save',name,draft,revision:0}
 const one=await request(url,save)
 assert.deepEqual(one,{project,name,draft,revision:1})
 const changed={...draft,shots:[{...draft.shots[0],frames:36}]}
 const two=await request(url,{...save,draft:changed,revision:1})
 assert.equal(two.revision,2)
 const conflict=await request(url,{...save,revision:1},409)
 assert.ok(conflict.error)
 assert.deepEqual(await request(url,{do:'read',name,revision:1}),one)
 assert.deepEqual(await request(url,{do:'read',name}),two)
 assert.deepEqual((await request(url,{do:'list'})).drafts,[{name,revision:2}])
 assert.deepEqual((await request(url,{do:'catalog'})).drafts,[{name,revision:2}])
 assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,work+'.json'),'utf8')),base)
 const reopened=await openMonitor({project,draft:name})
 assert.deepEqual((await init(reopened.url)).focus,{project,draft:name})
 assert.deepEqual(await request(reopened.url,{do:'read',name}),two)
 const html=await fetch(url)
 assert.equal(html.status,200)
 assert.match(html.headers.get('content-type'),/^text\/html/)
 const page=await html.text()
 assert.match(page,/<html\b/i)
 assert.match(page,/src="monitor.js"/)
 assert.match(page,/href="style.css"/)
 for(const filename of ['sequence.js','field.js','fonts/anton.woff2','monitor.js','style.css']){
  const r=await fetch(url+filename)
  assert.equal(r.status,200,filename)
  const mime=filename.endsWith('.js')?'text/javascript':filename.endsWith('.css')?'text/css':'font/woff2'
  assert.equal(r.headers.get('content-type'),mime,filename)
  assert.ok((await r.arrayBuffer()).byteLength>0,filename+' is empty')
 }
 assert.deepEqual(await closeMonitor(),{active:false})
 assert.equal(checkMonitor().active,false)
 console.log('Monitor HTTP OK · picker, focus, metadata, ranges, fallback and draft revisions')
}finally{
 try{if(close)await close()}finally{
  for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v
  fs.rmSync(tmp,{recursive:true,force:true})
 }
}
