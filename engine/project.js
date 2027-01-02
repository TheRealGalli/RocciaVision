// project.js: folders, versions, looks, checks, renders. The MCP server and the command line both use only this.
import {checkpoint} from './studio-preview.js'
import {isReel,reelWarning} from './instagram.js'
import {checkParticleRoute} from './shot-policy.js'
import{songOf,projectsOfMusic}from'./shared.js';import{toSrgb}from'./color.js';import{backgrounds}from'./core/backgrounds.js';import{SHAPES as SIGNS}from'./core/glyphs.js';import fs from'node:fs';import path from'node:path';import{createHash,randomUUID}from'node:crypto';import{fileURLToPath}from'node:url';import{spawn,spawnSync}from'node:child_process';import{createCanvas,loadImage}from'@napi-rs/canvas'
import{build,SHAPES}from'./shape.js';import{paint}from'./studio.js';import{press,pngFile,shrinker,cellOf,toCanvas}from'./press.js';import*as X from'./export.js';import{openFilm}from'./film.js';import{PRESETS,LIGHTS}from'./light.js';import*as Q from'./measure.js';import{toLin}from'./color.js';import{ST}from'./matter.js';import{panelFile}from'./panels.js';import{openVideo,worlds,sourceOf,closeChip}from'./video.js'
import {withHeavyJob} from './heavy.js'
import {acquireSaveLock} from './solids/save-lock.js'
export const HOME=path.resolve(process.env.VISIONS_HOME||path.join(path.dirname(fileURLToPath(import.meta.url)),'..','projects'))
const ok=n=>{if(!/^[A-Za-z0-9][\w-]{0,60}$/.test(n||''))throw new Error(`"${n}" is not a good name: use letters, digits, - and _ (no spaces, no slashes)`);return n}
export const dir=p=>path.join(HOME,ok(p));const need=p=>{const d=dir(p);if(!fs.existsSync(d))throw new Error(`project "${p}" does not exist (projects: ${list().map(x=>x.name).join(', ')||'none yet'})`);return d}
// a file inside the project, never outside
export function inside(p,f){const d=need(p),a=path.resolve(d,f);if(a!==d&&!a.startsWith(d+path.sep))throw new Error(`"${f}" is outside the project folder`);if(fs.existsSync(a)&&!fs.realpathSync(a).startsWith(fs.realpathSync(d)))throw new Error(`"${f}" points outside the project folder`);return a}
export const list=()=>fs.existsSync(HOME)?fs.readdirSync(HOME,{withFileTypes:true}).filter(e=>e.isDirectory()&&!e.name.startsWith('.')).map(e=>({name:e.name,works:works(e.name).map(w=>w.name)})):[]
export const works=p=>fs.existsSync(path.join(HOME,p))?fs.readdirSync(path.join(HOME,p)).filter(f=>f.endsWith('.json')).map(f=>{let k='?';try{k=kind(JSON.parse(fs.readFileSync(path.join(HOME,p,f),'utf8')))}catch{}return{name:f.slice(0,-5),kind:k}}):[]
export const kind=d=>d.acts?'video':d.shots?'film':'scene'
export function create(p,note=''){const d=dir(p);if(fs.existsSync(d))throw new Error(`project "${p}" already exists`);for(const f of ['assets','out','versions'])fs.mkdirSync(path.join(d,f),{recursive:true});fs.writeFileSync(path.join(d,'NOTES.md'),`# ${p}\n\n${note}\n`);return d}
const file=(p,n)=>path.join(need(p),ok(n)+'.json');export const read=(p,n)=>{const f=file(p,n);if(!fs.existsSync(f))throw new Error(`"${n}" does not exist in "${p}" (there are: ${works(p).map(w=>w.name).join(', ')||'none'})`);return JSON.parse(fs.readFileSync(f,'utf8'))}
// a scene may start from another one: {"extends":"base","objects":{"moon":{"material":"gold"}}}
function resolve(p,d,deep=0,root){
 if(typeof d==='string'){
  const name=d.replace(/\.json$/,'')
  if(root&&name.toLowerCase()===root.toLowerCase())throw new Error('extends: a circle')
  d=read(p,name)
 }
 if(d.extends){if(deep>6)throw new Error('extends: too many levels, or a circle');const b=structuredClone(resolve(p,d.extends,deep+1,root)),{extends:_,objects,...r}=d;Object.assign(b,r);if(Array.isArray(objects))b.objects=objects;else if(objects)for(const [n,v] of Object.entries(objects)){const i=b.objects.findIndex(o=>o.name===n);if(v===null){if(i>=0)b.objects.splice(i,1)}else if(i<0)b.objects.push({name:n,...v});else b.objects[i]={...b.objects[i],...v}}return b}return d}
export function load(p,n){return loadData(p,read(p,n))}
function loadData(p,raw,root){const d=structuredClone(resolve(p,raw,0,root));if(d.acts){for(const f of files(p,d))if(!fs.existsSync(inside(p,f)))throw new Error(`"${f}" is not in the project (use the tool asset, or song)`);return d}if(d.shots)d.shots=d.shots.map((s,i)=>{if(s.image)inside(p,s.image);if(s.photo)inside(p,s.photo);if(s.clip)inside(p,s.clip);for(const f of s.behind?.panels||[])inside(p,panelFile(f));if(!s.scene)return s;try{return{...s,scene:resolve(p,s.scene,0,root)}}catch(e){throw new Error(`shots[${i}].scene: ${e.message}`)}});for(const v of d.voice||[])inside(p,v.file);if(d.music?.file)inside(p,d.music.file);if(typeof d.music?.timing==='string')inside(p,d.music.timing);walk(d,(o)=>{if(o.drawing?.image)inside(p,o.drawing.image)});return d}
// every file a video reads: the photo, the song, and each of its pictures
const files=(p,d)=>[d.partMap,typeof d.photo==='string'?d.photo:0,d.music?.file,d.music?.voice,typeof d.music?.timing==='string'?d.music.timing:0,...Object.values(d.faces||{}).map(v=>typeof v?.scene==='string'?v.scene:0),...Object.values(d.pictures||{}).flatMap(v=>[v?.performance,v?.chain]),...Object.values(d.pictures||{}).map(v=>typeof v==='string'?v:(typeof v?.geometry==='string'?v.geometry:0)||(typeof v?.ink==='string'?v.ink:0)||v?.image||v?.clip||(/\.\w+$/.test(v?.web||'')?v.web:0)||(typeof v?.scene==='string'?v.scene:0)),...(d.acts||[]).flatMap(a=>[a.set,...(Array.isArray(a.world)?a.world.map(l=>l?.set):[])]).flatMap(s=>[s?.scene,s?.target])].filter(f=>typeof f==='string').map(f=>/\.\w+$/.test(f)?f:f+'.json')
const walk=(o,f)=>{if(o&&typeof o==='object'){if(!Array.isArray(o))f(o);for(const v of Object.values(o))walk(v,f)}}
export async function validate(p,d){const base=need(p);if(d.acts){if(d.finish||Object.keys(d.worlds||{}).length)await clip(p,d);else await openVideo(typeof d.photo==='object'?{...d,photo:undefined}:d,base,{plan:true});return}const KEYS=['size','camera','light','objects','materials','sky','skyLights','fog','exposure','glow','marks','vars','far','bounces','note','title','extends','parts','model'];const one=async(s,w)=>{if(s.model)(await import('./model.js')).options(s.model);if(s.size&&(!Array.isArray(s.size)||s.size.length!==2||s.size.some(v=>!(v>=64&&v<=20000))))throw new Error(`${w}size: [width,height] from 64 to 20000`);for(const k of Object.keys(s))if(!KEYS.includes(k))throw new Error(`${w}${k}: unknown property (allowed: ${KEYS.join(', ')})`);if(!Array.isArray(s.objects)||!s.objects.length)if(!s.sky)throw new Error(`${w}objects: a scene needs at least one object, or a sky`);const {makeLight}=await import('./light.js');makeLight(s,await build(s,{base,signals:s.__signals||[]}))};if(d.shots){const f=await openFilm(d,base);for(const [i,s] of f.shots.entries())if(s.clip){try{const {clipShot}=await import('./clip.js');if(!fs.existsSync(inside(p,s.clip)))throw new Error(`clip: "${s.clip}" is not in the project (use the tool asset)`);for(const q of s.behind?.panels||[])if(!fs.existsSync(inside(p,panelFile(q))))throw new Error(`behind.panels: "${panelFile(q)}" is not in the project`);await clipShot(s,{W:f.W,H:f.H,base,signals:f.signals,t0:s.from,t1:s.to,timeAt:t=>({t:t-s.from,T:t,p:(t-s.from)/(s.to-s.from),beat:0,bar:0,...Object.fromEntries(f.signals.map(k=>[k,f.signal(k,t)]))}),fps:f.fps,onlyPlan:true})}catch(e){throw new Error(`shots[${i}].${e.message}`)}}else if(s.photo){if(!fs.existsSync(inside(p,s.photo)))throw new Error(`shots[${i}].photo: "${s.photo}" is not in the project (use the tool asset)`);try{(await import('./photo.js')).motion(s,f.signals);if(s.behind)(await import('./panels.js')).checkPanels(s.behind,f.signals)}catch(e){throw new Error(`shots[${i}].${e.message}`)}}else if(s.sc){try{const {makeLight}=await import('./light.js');makeLight(s.sc,await build(s.sc,{base,signals:f.signals}))}catch(e){throw new Error(`shots[${i}] ${e.message}`)}}return f}await one(d,'')}
// Validate the candidate in memory. An invalid edit must never become visible
// to the Studio, another client, or the renderer, even for one await.
function snapshot(f){
 const stat=fs.lstatSync(f,{throwIfNoEntry:false})
 if(!stat)return null
 if(!stat.isFile())throw Error('Expected a regular scene file')
 return fs.readFileSync(f,'utf8')
}
export async function write(p,n,d,{keep=true,allowFlat3D=true,backgroundPreview=false}={}){
 const f=file(p,n),full=JSON.stringify(d,null,1)
 if(full.length>2e6)throw new Error('too big')
 const old=snapshot(f)
 try{
  const candidate=loadData(p,JSON.parse(full),n)
  checkParticleRoute(candidate,allowFlat3D)
  await validate(p,candidate)
 }catch(e){throw new Error(`nothing was saved. ${e.message}`)}
 // Serialize the short commit and live-slot reservation across CLI/MCP processes.
 // Never lock while waiting for the GPU. An external edit wins over a stale save.
 const lock=path.join(need(p),'.'+n.toLowerCase()+'.save-lock')
 const tmp=f+'.'+randomUUID()+'.tmp'
 const release=acquireSaveLock(lock)
 let preview
 try{
  const ensureCurrent=()=>{
   if(snapshot(f)!==old)throw Error('The scene changed during validation. Reload before retrying.')
  }
  ensureCurrent()
  if(old!==null&&keep)save(p,n,old)
  const mode=old===null?0o600:fs.statSync(f).mode&0o777
  fs.writeFileSync(tmp,full,{flag:'wx',mode})
  ensureCurrent()
  fs.renameSync(tmp,f)
  if(autoPreview()){
   try{
    const data=load(p,n)
    if(backgroundPreview&&data.acts)queuePreview(p,n,data,old,full)
    else preview=savedPreview(p,n,data,old)
   }catch{}
  }
 }finally{
  release()
  fs.rmSync(tmp,{force:true})
 }
 try{await preview}catch{}
 return f
}
const autoPreview=()=>process.env.ROCCIA_AUTO_PREVIEW!=='0'
// A first WebGPU compile can take longer than the MCP client's request.
// Reserve the live slot now. Only this revision may publish its draft.
function queuePreview(p,n,data,old,full){
 const draft=checkpoint(need(p),n)
 if(!draft)return
 try{
  const prev=old?JSON.parse(old).acts:[]
  const index=Math.max(0,data.acts.findIndex((a,k)=>JSON.stringify(a)!==JSON.stringify(prev?.[k])))
  const hash=createHash('sha256').update(full).digest('hex')
  const child=spawn(process.execPath,[fileURLToPath(new URL('./draft-worker.js',import.meta.url)),p,n,draft.run,hash,String(index)],
    {detached:true,stdio:'ignore',env:{...process.env,VISIONS_HOME:HOME}})
  child.once('error',()=>draft.finish(false))
  child.unref()
 }catch{draft.finish(false)}
}
export async function renderSavedDraft(p,n,run,hash,index){
 const base=need(p)
 const matches=()=>fs.lstatSync(file(p,n)).isFile()&&createHash('sha256').update(fs.readFileSync(file(p,n))).digest('hex')===hash
 const slot=()=>checkpoint(base,n,{resumeRun:run})
 if(!slot())return
 try{
  if(!matches())return slot()?.finish(false)
  await withHeavyJob('draft '+p,async()=>{
   const draft=slot()
   if(!draft)return
   if(!matches())return draft.finish(false)
   await savedPreview(p,n,load(p,n),null,{draft,index,matches})
  },{timeoutMs:120000})
 }catch{slot()?.finish(false)}
}
async function savedPreview(p,n,d,old,worker){
 const base=need(p)
 if(!d.acts&&!d.shots){
  if(!d.objects)return
  const draft=checkpoint(base,n,{model:true})
  if(!draft)return
  try{
   const [w,h]=d.size||[1080,1350],scale=512/Math.max(w,h)
   const pic=await paint(d,{cols:Math.max(8,Math.round(w*scale)),rows:Math.max(8,Math.round(h*scale)),aa:1,time:{t:0,T:0},base})
   draft.show(1,toCanvas(pic,{fine:true}))
  }catch{draft.finish(false)}
  return
 }
 const draft=worker?.draft??checkpoint(base,n)
 if(!draft)return
 try{
  const video=d.acts?await clip(p,d):await openFilm(d,base)
  draft.timeline(video)
  // Show the edited shot, including edits made at the end of a long timeline.
  const key=d.acts?'acts':'shots',previous=old?JSON.parse(old)[key]:[]
  const i=worker?.index??d[key].findIndex((a,k)=>JSON.stringify(a)!==JSON.stringify(previous?.[k]))
  const shot=video[key]?.[Math.max(0,i)]
  const from=Number.isFinite(shot?.from)?shot.from:0
  const time=Math.min((video.frames-1)/video.fps,from+Math.min(.6,((shot?.to??video.end)-from)*.5))
  const frame=await video.frame(time)
  if(worker&&!worker.matches())return draft.finish(false)
  draft.show(Math.round(time*video.fps)+1,frame)
 }catch{draft.finish(false)}
 finally{if(d.acts)await freeClips()}
}
async function renderWithPreview(base,n,video,q,options){
 const {fps,frames}=video
 const live=checkpoint(base,n,{
  frames:options.instagram?Math.round(frames*30/fps):options.to-options.from,
  fps:options.instagram?30:fps,final:path.relative(base,q).split(path.sep).join('/')
 })
 try{
  const result=await video.render(q,{...options,onPixels:live?.show})
  live?.finish(true)
  return result
 }catch(error){live?.finish(false);throw error}
}

function revisionNumbers(dir){
 return fs.readdirSync(dir).filter(f=>/^\d{3,}\.json$/.test(f)).map(f=>Number(f.slice(0,-5)))
  .filter(v=>Number.isSafeInteger(v)&&v>0).sort((a,b)=>a-b)
}
const revisionFile=(dir,v)=>path.join(dir,String(v).padStart(3,'0')+'.json')
// Independent look/sheet calls can also archive a revision. Publish only a
// complete file and never reuse a number if an earlier revision was removed.
function save(p,n,txt){
 const d=path.join(need(p),'versions',n)
 fs.mkdirSync(d,{recursive:true})
 const last=revisionNumbers(d).at(-1)||0
 if(last){
  const prev=fs.readFileSync(revisionFile(d,last),'utf8')
  if(prev===txt)return last
  try{if(JSON.stringify(JSON.parse(prev))===JSON.stringify(JSON.parse(txt)))return last}catch{}
 }
 const temp=path.join(d,'.'+randomUUID()+'.tmp')
 fs.writeFileSync(temp,txt,{flag:'wx',mode:0o600})
 try{
  for(let v=last+1;Number.isSafeInteger(v);v++){
   try{fs.linkSync(temp,revisionFile(d,v));return v}
   catch(e){if(e.code!=='EEXIST')throw e}
  }
  throw Error('Revision number out of range')
 }finally{fs.unlinkSync(temp)}
}
export const versions=(p,n)=>{
 const d=path.join(need(p),'versions',ok(n))
 return fs.existsSync(d)?revisionNumbers(d).map(version=>({version,saved:fs.statSync(revisionFile(d,version)).mtime.toISOString().slice(0,16)})):[]
}
export async function restore(p,n,v){const f=path.join(need(p),'versions',ok(n),String(+v).padStart(3,'0')+'.json');if(!fs.existsSync(f))throw new Error(`version ${v} of "${n}" does not exist`);return write(p,n,JSON.parse(fs.readFileSync(f,'utf8')))}
// small changes: path like objects[moon].material, camera.lens, shots[1].enter.seconds ; value null removes
export async function patch(p,n,edits,options){const d=read(p,n);for(const {path:q,value} of edits){const parts=String(q).match(/[^.[\]]+/g);if(!parts||parts.some(x=>['__proto__','constructor','prototype'].includes(x)))throw new Error(`bad path "${q}"`);let o=d;for(let i=0;i<parts.length;i++){let k=parts[i];if(Array.isArray(o)&&!/^\d+$/.test(k)&&k!=='+'){const j=o.findIndex(e=>e?.name===k);if(j<0)throw new Error(`"${q}": there is no "${k}" (names: ${o.map(e=>e?.name).filter(Boolean).join(', ')})`);k=j}if(k==='+')k=o.length;if(i===parts.length-1){if(value===null){Array.isArray(o)?o.splice(k,1):delete o[k]}else o[k]=value}else{o[k]??={};o=o[k];if(typeof o!=='object')throw new Error(`"${q}": "${parts[i]}" is not an object`)}}}return write(p,n,d,options)}
export async function worldList(n){const l=await worlds();if(backgrounds[n]){const b=backgrounds[n];return{background:n,about:b.about,colors:b.colors,set:Object.fromEntries(Object.entries(b.set).map(([k,v])=>[k,{default:v[0],about:v[1]}]))}}const el=!n||!l[n]?await import('./web/library/index.js').then(m=>m.elements()).catch(()=>({})):{};if(el[n])return{element:n,about:el[n].about,use:`"pictures":{"x":{"web":"${n}","props":{}}}`,props:Object.fromEntries(Object.entries(el[n].props).map(([k,v])=>[k,{default:v[0],about:v[1]}]))};if(n&&!l[n])throw new Error(`there is no world "${n}" (there are: ${Object.keys(l).join(', ')})`);const w=l[n];return n?{name:n,about:w.about,...(w.takes?{takes:w.takes}:{}),set:Object.fromEntries(Object.entries(w.set).map(([k,v])=>[k,{default:v[0],about:v[1]}])),light:w.light,camera:w.camera,common:w.common}:['WORLDS',...Object.values(l).map(w=>`${w.name}: ${w.about}`),'','BACKGROUNDS (guide "marks")',...Object.entries(backgrounds).map(([k,b])=>`${k}: ${b.about}`),'','REACT ELEMENTS (guide "elements")',...Object.values(el).map(e=>`${e.name}: ${e.about.split('. ')[0]}`),'','MARKS: '+SIGNS.join(' ')].join('\n')}
// ---- videos: the last one opened stays ready, so looking again is quick
let held=null;export function freeClips(){const h=held;held=null;return h?.V.free()}export const closeAll=async()=>{await freeClips();closeChip()}
async function clip(p,d){const base=need(p);if(d.photo&&typeof d.photo==='object'){const q=d.photo.scene,sc=typeof q==='string'?resolve(p,q):q;if(!sc?.objects&&!sc?.sky)throw new Error('photo: a file of the project, or {"scene":"name"}');const W=8*Math.round((d.size?.[0]||1080)/8),H=2*Math.round((d.size?.[1]||1350)/2),k=createHash('sha1').update(JSON.stringify([sc,W,H])).digest('hex').slice(0,12),f=path.join(base,'assets',`drawn-${k}.png`);if(!fs.existsSync(f)){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,toCanvas(await paint({...sc,size:[W,H]},{cols:W,rows:H,aa:3,time:{t:0,T:0},base}),{fine:true}).toBuffer('image/png'))}d={...d,photo:path.relative(base,f)}}
  const stamp=JSON.stringify([p,d,...files(p,d).map(f=>fs.statSync(inside(p,f)).mtimeMs)]);if(held?.stamp===stamp)return held.V;await freeClips();const V=await openVideo(d,base);held={stamp,V};return V}
async function checkClip(p,d){const V=await clip(p,d),issues=[],say=(level,where,what,fix)=>issues.push({level,where,what,...(fix?{fix}:{})}),z=V.acts[V.acts.length-1],bs=V.bar/V.beats,photo={};for(const [k,a,t] of [['start',V.acts[0],0],['end',z,V.end-.04]])if(a.base&&!d.marks&&a.marks.set<0){const r=await V.fromPhoto(t);if(r){photo[k]=r.different;if(r.different)say('warn',k,`${r.different} pixels differ from the photograph`,'the first and last act must be {"world":"photo"} alone, with a constant light; "hold" keeps the last still')}}
  const step=Math.max(.5,V.end/140),T=[],w=54,h=Math.round(54*V.H/V.W),small=o=>{const a=new Float32Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let m=0;for(let j=0;j<4;j++)for(let i=0;i<4;i++){const k=(((y+(j+.5)/4)*V.H/h|0)*V.W+((x+(i+.5)/4)*V.W/w|0))*4;m+=o[k]+o[k+1]+o[k+2]}a[y*w+x]=m/48/255}return a};for(let t=step/2;t<V.end-.2;t+=step){const o=await V.pixels(t),a=small(o),b=small(await V.pixels(t+.12));let l=0,d=0,burnt=0;for(let i=0;i<a.length;i++){l+=a[i];d+=Math.abs(a[i]-b[i])}for(let i=0;i<o.length;i+=68)if(o[i]>250&&o[i+1]>250&&o[i+2]>250)burnt++;T.push({t,l:l/a.length,m:d/(l+.2),b:burnt/(o.length/68)})}
  const run=(f,secs,cb)=>{let a=null;for(const q of [...T,{t:V.end,end:1}]){if(!q.end&&f(q))a??=q.t-step/2;else{if(a!==null&&q.t-a>=secs)cb(a,q.t);a=null}}},title=t=>V.titles.some(q=>t>q.from-.5&&t<q.to+.5);run(q=>q.l<.012,5,(a,b)=>say('warn',`${a.toFixed(0)}-${b.toFixed(0)} s`,'almost black for more than 5 seconds','a silence of one or two bars is strong, longer looks broken: raise "light" or "exposure", or shorten'));run(q=>q.m<.004&&!title(q.t),4,(a,b)=>{if(b<V.end-1.5)say('warn',`${a.toFixed(0)}-${b.toFixed(0)} s`,'nothing seems to move','tie a number to kick, voice or a {"speed"}, or move the camera')});const dark=t=>!V.acts.some(x=>t>=x.a0&&t<=x.to+1&&(x.still||x.mode!==0||x.ground.kind)); // white paper is not a burnt picture
  run(q=>q.b>.07&&dark(q.t),.1,(a,b)=>{say('note',`${a.toFixed(0)}-${b.toFixed(0)} s`,'a large part is burnt white','lower "exposure" or "light"')})
  for(const a of V.acts){if(a.i){const e=((a.from-V.off)/bs)%1,off=Math.min(Math.abs(e),1-Math.abs(e))*bs;if(d.music&&off>.05)say('note',`acts[${a.i}].from`,`starts ${(off*1000).toFixed(0)} ms away from the beat`,'write {"bar":n} or {"section":"name"}')}if(a.to-a.from>24&&!a.still)say('note',`acts[${a.i}]`,`lasts ${(a.to-a.from).toFixed(0)} s`,'something big should change every 4 bars: camera, a number, or a new act')}const kinds=new Set(V.acts.map(a=>a.layers[0].B.name));if(V.acts.length>3&&kinds.size<3)say('note','acts','few different worlds: the video may look the same from start to end')
  for(const [i,q] of V.titles.entries()){const s=q.to-q.from-q.in-q.out,n=String(q.text).length;if(s<Math.max(.8,n/17))say('warn',`titles[${i}]`,`stays complete only ${s.toFixed(1)} s`,'more time, or fewer words')}if(!V.hits.kick&&d.music)say('note','music.timing','no kick in the timing file: the picture cannot follow the drums','use the tool song (Roccia Music project) or music (any song)')
  return{kind:'video',seconds:+V.end.toFixed(2),frames:V.frames,size:[V.W,V.H],worlds:V.worlds,photo,acts:V.acts.map(a=>{const q=T.filter(x=>x.t>=a.from&&x.t<a.to),m=k=>+(q.reduce((s,x)=>s+x[k],0)/(q.length||1)).toFixed(3);return{act:a.i,world:a.layers.map(l=>l.B.name).join('+'),from:+a.from.toFixed(2),bar:+((a.from-V.off)/V.bar).toFixed(2),light:m('l'),motion:m('m')}}),issues,...(V.notes?.length?{notes:V.notes}:{})}}
// ---- looks
const shrink=(c,long)=>{const k=Math.min(1,long/Math.max(c.width,c.height));if(k===1 && c.toBuffer)return c;const o=createCanvas(Math.max(1,Math.round(c.width*k)),Math.max(1,Math.round(c.height*k))),g=o.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,o.width,o.height);return o}
export function jpeg(c,{kb=105,long=1100}={}){c=shrink(c,long);for(;;){for(const q of [88,78,66,54]){const b=c.toBuffer('image/jpeg',q);if(b.length<kb*1024)return b}c=shrink(c,Math.max(c.width,c.height)*.8)}}
const names=[]
// everything that has been looked at can be found again, also when the file was edited by hand
const remember=(p,n)=>save(p,n,fs.readFileSync(file(p,n),'utf8'))
export async function look(p,n,{time=0,region,size=900,near=false}={}){const d=load(p,n);const version=remember(p,n);const base=need(p);if(d.acts){const f=await clip(p,d);if(time<0||time>f.end)throw new Error(`time: the video lasts ${f.end.toFixed(2)} s`);const s={},c=await f.frame(time,{stats:s}),i=s.act;return{canvas:region?crop(c,region):c,info:{time,bar:+((time-f.off)/f.bar).toFixed(2),act:i,...(s.faces?{faces:s.faces}:{}),world:f.acts[i].layers.map(l=>l.B.name).join('+'),light:+s.light.toFixed(3),burnt:+s.clipped.toFixed(4),black:+s.black.toFixed(3)}}}if(d.shots){const f=await openFilm(d,base);if(time<0||time>f.end)throw new Error(`time: the film lasts ${f.end.toFixed(2)} s`);const s={},c=await f.frame(time,{stats:s});return{canvas:region?crop(c,region):c,info:{time,...s}}}
  const [W,H]=d.size||[1080,1350],r=region||[0,0,1,1];if(r.length!==4||r.some(v=>v<0||v>1)||r[2]<=0||r[3]<=0)throw new Error('region: [x,y,width,height] from 0 to 1');const R=[r[0]*W,r[1]*H,r[2]*W,r[3]*H],k=Math.min(1200,size)/Math.max(R[2],R[3]),cols=Math.max(8,Math.round(R[2]*k)),rows=Math.max(8,Math.round(R[3]*k)),o={time:{t:time,T:time},region:R,base,aa:3}
  if(near){const m=d.marks||{},[cw,ch]=cellOf(m),sub=m.marks==='strokes'?1:2,cx=Math.floor(cols/cw),cy=Math.floor(rows/ch),pic=await paint(d,{...o,cols:cx*sub,rows:cy*sub,aa:0}),c=createCanvas(cx*cw,cy*ch),g=c.getContext('2d'),im=g.createImageData(c.width,c.height);let y=0;const s=await press(pic,{...m,sub},(b,q)=>{for(let i=0;i<c.width*q;i++){const a=(y*c.width+i)*4;im.data[a]=b[i*3];im.data[a+1]=b[i*3+1];im.data[a+2]=b[i*3+2];im.data[a+3]=255}y+=q});g.putImageData(im,0,0);return{canvas:c,info:{letters:s.cells,onlyLetters:s.pure}}}
  const pic=await paint(d,{...o,cols,rows});return{canvas:toCanvas(pic),info:Q.light(pic.color,cols*rows)}}
const crop=(c,[x,y,w,h])=>{const o=createCanvas(Math.round(w*c.width),Math.round(h*c.height));o.getContext('2d').drawImage(c,-x*c.width,-y*c.height);return o}
export async function sheet(p,n,{times,passage:pa,columns=3,count=6,width=1260}={}){const D=load(p,n);if(D.acts){remember(p,n);count=Math.min(24,times?times.length:count);columns=count>12?6:count>6?4:columns;return sheetOf(await clip(p,D),{times,pa,columns,count,width:count>12?1500:width})}const f=await openFilm(D,need(p));if(!f.shots)throw new Error('a contact sheet needs a film');if(!times){if(pa!==undefined){const s=f.shots[pa];if(!s||!pa)throw new Error(`passage: from 1 to ${f.shots.length-1}`);times=[...Array(count).keys()].map(i=>s.from+s.enter.seconds*(i+.5)/count)}else times=[...Array(count).keys()].map(i=>f.end*(i+.5)/count)}times=times.slice(0,16);const w=Math.floor(width/columns),h=Math.round(w*f.H/f.W),c=createCanvas(w*columns,(h+24)*Math.ceil(times.length/columns)),g=c.getContext('2d');g.fillStyle='#111';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';const info=[];for(const [i,t] of times.entries()){const s={},q=await f.frame(Math.min(f.end-1e-3,Math.max(0,t)),{stats:s}),x=(i%columns)*w,y=(i/columns|0)*(h+24);g.drawImage(shrink(q,Math.max(w,h)*2),x+2,y+22,w-4,h-2);g.fillStyle='#fff6e2';g.font='15px mono';g.fillText(`${t.toFixed(2)}s  bar ${(((t-0)*1)*((f.sec({bar:1})-f.sec({bar:0}))?1/(f.sec({bar:1})-f.sec({bar:0})):0)).toFixed(1)}${s.passage?'  passage '+s.passage.shot:''}`,x+6,y+16);info.push({t:+t.toFixed(3),light:+s.light.toFixed(3),burnt:+s.clipped.toFixed(4)})}return{canvas:c,info}}
async function sheetOf(V,{times,pa,columns,count,width}){if(!times){if(pa!==undefined){const a=V.acts[pa];if(!a||!pa||a.a1<=a.a0)throw new Error(`passage: the number of an act that arrives travelling, 1 to ${V.acts.length-1}`);times=[...Array(count).keys()].map(i=>a.a0+(a.a1-a.a0)*(i+.5)/count)}else times=[...Array(count).keys()].map(i=>V.end*(i+.5)/count)}times=times.slice(0,24);const w=Math.floor(width/columns),h=Math.round(w*V.H/V.W),c=createCanvas(w*columns,(h+20)*Math.ceil(times.length/columns)),g=c.getContext('2d');g.fillStyle='#111';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';const info=[];for(const [i,t0] of times.entries()){const t=Math.min(V.end-1e-3,Math.max(0,t0)),s={},q=await V.frame(t,{stats:s}),x=(i%columns)*w,y=(i/columns|0)*(h+20);g.drawImage(q,x+1,y+19,w-2,h);g.fillStyle='#fff6e2';g.font='13px mono';g.fillText(`${t.toFixed(2)}s bar ${((t-V.off)/V.bar).toFixed(1)} ${V.acts[s.act].layers[0].B.name}`,x+5,y+14);info.push({t:+t.toFixed(3),act:s.act,...(s.faces?{faces:s.faces}:{}),light:+s.light.toFixed(3),burnt:+s.clipped.toFixed(4)})}return{canvas:c,info}}
export async function sketch(p,n,{time=0,shot,width=800}={}){let d=load(p,n);if(d.acts)throw new Error('a video has no line sketch: use sheet');if(d.shots){const s=d.shots[shot||0];if(!s?.scene)throw new Error(`shot ${shot||0} has no scene to sketch`);d=s.scene}const o=await X.sketch(d,{width,time:{t:time,T:time},base:need(p)});return o}
import {clipWarnings} from "./shot-policy.js"
export async function check(p,n){const d=load(p,n),base=need(p);if(d.acts)return {...await checkClip(p,d),...clipWarnings(d)};if(!d.shots){const sk=await X.sketch(d,{width:360,base}),B=await build(d,{base}),r=Q.checkScene(d,sk,B),pic=await paint(d,{cols:216,rows:Math.round(216*sk.rows/sk.cols),aa:0,base}),l=Q.light(pic.color,pic.cols*pic.rows);if(l.burnt>.04)r.say('warn','light',`${(l.burnt*100).toFixed(1)}% of the picture is burnt white`,'lower "exposure" or the lamp power');if(l.mean<.06)r.say(l.black>.4?'note':'warn','light',`the picture is almost black (average light ${l.mean.toFixed(3)}, below 0.06)`,l.black>.4?'fine for a lit subject on black: only make sure its dark side can still be read':'raise "exposure", move a lamp, or use light "soft" to compare');if(l.black>.85)r.say('note','light',`${(l.black*100).toFixed(0)}% is pure black`,'fine for one object on black; otherwise add fog or a back light');const plane=d.objects?.some(o=>o.shape==='plane'||(o.shape==='terrain'&&o.size===undefined));if(plane&&!d.fog&&!d.sky)r.say('warn','horizon','the ground ends in a hard line against black','add "fog" (it also gives depth) or a "sky"');return{kind:'scene',objects:r.objects,light:l,issues:r.issues}}
  const f=await openFilm(d,base),issues=[],say=(level,where,what,fix)=>issues.push({level,where,what,fix}),passages=[],bs=f.sec({beat:1})-f.sec({beat:0}),o0=f.sec({beat:0});for(let i=1;i<f.shots.length;i++){const s=f.shots[i],a=await f.shot(i-1),b=await f.shot(i),off0=d.music?((s.from-o0)/bs*2)%1:0,half=Math.min(Math.abs(off0),1-Math.abs(off0))*bs/2;if(d.clean){if(half>.02)say('note',`shots[${i}].from`,`cuts ${(half*1000).toFixed(0)} ms away from the beat and the half beat`,'write the time as {"bar":n,"beat":n}');continue}const {to,whole}=await f.pairing(i),A=new Float32Array(f.N*ST),B=new Float32Array(f.N*ST),t=s.from+s.enter.seconds*.45;await a.state(t,A);await b.state(t,B);const r=Q.passage(A,B,to,f.N,f.W,s.enter.seconds,f.fps);let w=0;for(const v of whole)w+=v;r.shot=i;r.wholeShapes=+(w/f.N).toFixed(3);const e=d.music?((s.from-o0)/bs)%1:0,off=Math.min(Math.abs(e),1-Math.abs(e))*bs;r.offBeat=+off.toFixed(3);const lights=[];for(const q of [.02,.5,.98]){const z={};await f.frame(s.from+s.enter.seconds*q,{stats:z});lights.push(+z.light.toFixed(3))}r.light=lights;passages.push(r)
      if(!w)say('warn',`shots[${i}].enter`,'nothing keeps its shape: the picture turns into dust and back','give the same "name" to the objects that must become each other, or use "match"');if(r.tears>.12)say('note',`shots[${i}].enter`,`${(r.tears*100).toFixed(0)}% of neighbouring marks part ways`,'bring the two shapes closer in place and size, or make the passage longer');if(r.fastest>.12)say('warn',`shots[${i}].enter`,'some marks cross more than 12% of the frame in one frame','longer passage, or keep the subjects in the same place');if(d.music&&off>.045)say('warn',`shots[${i}].from`,`starts ${(off*1000).toFixed(0)} ms away from the beat`,'write the time as {"bar":n,"beat":n}');if(lights[1]<Math.min(lights[0],lights[2])*.55)say('warn',`shots[${i}].enter`,'light drops in the middle of the passage','bring the brightness of the two shots closer')}
  const a0=d.shots[0],aN=d.shots[d.shots.length-1];if(d.shots.length>1&&!d.loop)say('note','film',a0.scene&&JSON.stringify(a0.scene)===JSON.stringify(aN.scene)?'the last shot is the first scene, but at a later moment: the film does not close':'the film does not end where it started','end on the first scene and add "loop":true');
  for(const [i,q] of (d.titles||[]).entries()){const L=f.sec(q.to)-f.sec(q.from),n=((q.text||'')+' '+(q.sub||'')).trim().length;if(n/L>17)say('warn',`titles[${i}]`,`${n} characters in ${L.toFixed(1)} s: too fast to read`,'shorter words or more time (about 15 characters a second)');if(f.sec(q.to)>f.end)say('warn',`titles[${i}]`,'continues after the end of the film','')}
  for(const [i,v] of (d.voice||[]).entries()){const e=Q.voiceEdges(inside(p,v.file),v.start,v.end);if(e.startLoud>.55)say('warn',`voice[${i}]`,'seems to start in the middle of a word','move "start" a little earlier');if(e.endLoud>.45)say('warn',`voice[${i}]`,'seems to end in the middle of a word','move "end" to the next silence');if(f.sec(v.at)+e.seconds>f.end+.05)say('warn',`voice[${i}]`,'is cut by the end of the film','')}
  const st=[];for(const [i,s] of f.shots.entries()){const t=Math.min(s.to-.1,(s.from+(i?s.enter.seconds:0)+s.to)/2),a={},b={};await f.frame(t,{stats:a});await f.frame(t+1/f.fps,{stats:b});st.push({shot:i,light:+a.light.toFixed(3),burnt:+a.clipped.toFixed(4),flicker:+Math.abs(a.light-b.light).toFixed(4)});if(Math.abs(a.light-b.light)>.02&&!f.signals.length&&s.sc)say('note',`shots[${i}]`,'light changes quickly between two frames','check formulas that move lamps or exposure');if(a.clipped>.05&&s.sc)say('warn',`shots[${i}]`,`${(a.clipped*100).toFixed(1)}% burnt white`,'lower exposure')}{const H=f.shots.filter(s=>s.enter.hit&&s.from>0||s.enter.hit).map(s=>s.from);for(let i=0;i+3<H.length;i++)if(H[i+3]-H[i]<1){say('warn','film',`more than three strikes in one second near ${H[i].toFixed(1)} s`,'remove some "hit": quick flashing can harm people with photosensitive epilepsy');break}}return{kind:'film',seconds:+f.end.toFixed(2),frames:f.frames,shots:st,passages,issues}}
export async function compare(p,a,b){const g=async s=>{const m=/^(.+)@(\d+)$/.exec(s);if(m){const d=path.join(need(p),'versions',ok(m[1]),m[2].padStart(3,'0')+'.json');if(!fs.existsSync(d))throw new Error(`"${s}" does not exist`);const x=resolve(p,JSON.parse(fs.readFileSync(d,'utf8')));if(x.shots||x.acts)throw new Error('compare: versions of films are not supported, compare two pictures');const [W,H]=x.size||[1080,1350];return toCanvas(await paint(x,{cols:540,rows:Math.round(540*H/W),aa:2,base:need(p)}))}if(/\.(png|jpe?g|webp)$/i.test(s))return loadImage(inside(p,s));return(await look(p,s,{size:675})).canvas};const A=await g(a),B=await g(b),w=480,h=Math.round(w*A.height/A.width),c=createCanvas(w*2+6,h),q=c.getContext('2d');q.imageSmoothingQuality='high';const z=Math.max(w/B.width,h/B.height);q.save();q.beginPath();q.rect(w+6,0,w,h);q.clip();q.drawImage(B,w+6+(w-B.width*z)/2,(h-B.height*z)/2,B.width*z,B.height*z);q.restore();q.drawImage(A,0,0,w,h);const x=q.getImageData(0,0,w,h).data,y=q.getImageData(w+6,0,w,h).data;return{canvas:c,info:{structure:+Q.ssim(x,y,w,h).toFixed(4),colour:+Q.colourError(x,y,w,h).toFixed(4),reading:'structure 1 = identical (0.95 very close); colour 0 = identical (0.02 barely visible)'}}}
// a song with its score (Roccia Music project) or a plain audio file: see song.js
export async function song(p,from,o={}){inside(p,'assets');return(await import('./song.js')).importSong(need(p),from,o)}
export async function music(p,f,o={}){const a=inside(p,f),t=Q.listen(a,o),out=path.join(path.dirname(a),path.basename(a).replace(/\.\w+$/,'')+'.timing.json');fs.writeFileSync(out,JSON.stringify(t));return{...hint(a),file:path.relative(need(p),out),...t,hits:Object.fromEntries(Object.entries(t.hits).map(([k,v])=>[k,v.length])),signals:Object.keys(t.signals)}}
// a song made with Roccia Audio is better read from its project: exact hits, sections, separate tracks
const hint=f=>{let q;try{q=songOf(f)}catch{}return q?{better:`this is "${q.title}" made with Roccia Audio: call the tool song with path "${q.folder}" and version "${q.version}", it knows the exact hits, the sections and the separate tracks`}:{}}
const TYPES={ply:'model',stl:'model',obj:'model',mtl:'material',glb:'model',rvp:'model',png:'image',jpg:'image',jpeg:'image',webp:'image',heic:'image',heif:'image',svg:'image',wav:'audio',mp3:'audio',m4a:'audio',flac:'audio',aif:'audio',aiff:'audio',ogg:'audio',mp4:'video',mov:'video',m4v:'video',webm:'video',mkv:'video',json:'timing'}
export async function watch(p,f,o={}){return(await import('./watch.js')).watchClip(inside(p,f),o)}
export const songs=()=>projectsOfMusic()
import {analyzeImage} from './anatomy.js'
export async function importAsset(p,from,as,{anatomy=true,convert=true,count,time,storage}={}){
 if(convert&&/\.(glb|obj|stl|ply|rvp|geo\.json)$/i.test(from)){
   if(count!==undefined&&(!Number.isInteger(count)||count<100||count>1000000))throw Error('count must be 100..1000000')
   const {importParticles}=await import('./particle-import.js')
   const model=await importParticles(need(p),path.resolve(from.replace(/^~(?=\/)/,process.env.HOME||'~')),{as,count,time,storage})
   return {...model,next:{tool:'particles',project:p,source:model.file,count:model.act.set.count}}
 }
 const item=await copyAsset(p,from,as)
 if(item.file.endsWith('.geo.json'))item.type='geometry'
 if(item.type==='model'||item.type==='geometry'){
   item.next={tool:'particles',project:p,source:item.file,...(item.file.toLowerCase().endsWith('.rvp')?{}:{name:path.basename(item.file).split('.')[0].replace(/^[^a-z0-9]+/i,'').slice(0,60)||'model'})}
 }
 if(anatomy&&item.type==='image'&&/\.(png|jpe?g|webp)$/i.test(item.file)){
   try{item.anatomy=await analyzeImage(need(p),item.file)}
   catch(e){item.anatomy={status:'unavailable',reason:e.message.slice(0,120)}}
 }
 return item
}
async function copyAsset(p,from,as){const s=path.resolve(from.replace(/^~(?=\/)/,process.env.HOME||'~')),e=path.extname(s).slice(1).toLowerCase();if(!TYPES[e])throw new Error(`cannot import .${e} (allowed: ${Object.keys(TYPES).join(', ')})`);const st=fs.statSync(s);if(!st.isFile()||st.size>(TYPES[e]==='video'?2e10:8e8))throw new Error('not a file, or too big (video 20 GB, the rest 800 MB)');const n=(as||path.basename(s)).replace(/[^\w.-]+/g,'-');const t=inside(p,path.join('assets',n));if(path.extname(t).slice(1).toLowerCase()!==e)throw new Error('keep the same extension');if(e==='heic'||e==='heif'){const j=t.replace(/\.\w+$/,'.jpg'),r=spawnSync('sips',['-s','format','jpeg','-s','formatOptions','95',s,'--out',j]);if(r.status)throw new Error('cannot read this iPhone photograph (it needs a Mac)');return{file:'assets/'+path.basename(j),type:'image',mb:+(fs.statSync(j).size/1e6).toFixed(2)}}if(TYPES[e]==='video'){const {probe}=await import('./clip.js'),I=await probe(s);let out=t;if(I.hdr){out=t.replace(/\.\w+$/,'.mov');const r=spawnSync('avconvert',['--source',s,'--preset',Math.max(I.w,I.h)>1920?'PresetHighestQuality':'Preset1920x1080','--output',out,'--replace','--disableMetadataFilter']);if(r.status||(await probe(out)).hdr){fs.rmSync(out,{force:true});const q=spawnSync('avconvert',['--source',s,'--preset','Preset1920x1080','--output',out,'--replace']);if(q.status)throw new Error('cannot convert this HDR video')}}else fs.copyFileSync(s,t,fs.constants.COPYFILE_FICLONE);const J=await probe(out);return{file:'assets/'+path.basename(out),type:'video',mb:+(fs.statSync(out).size/1e6).toFixed(2),seconds:+J.seconds.toFixed(2),size:[J.w,J.h],fps:+J.fps.toFixed(2),sound:J.audio,...(I.hdr?{note:'converted from HDR'}:{}),next:'watch'}}if(['model','material'].includes(TYPES[e])&&s!==t)fs.copyFileSync(s,t,fs.constants.COPYFILE_EXCL)
 else if(s!==t)fs.copyFileSync(s,t)
 return{file:'assets/'+n,type:TYPES[e],mb:+(st.size/1e6).toFixed(2),...(TYPES[e]==='audio'?hint(s):{})}}
// ---- finished files
export const QUALITY={draft:[1080,1],standard:[4320,2],max:[8640,2]}
// the React component and the two readers it calls: a site needs the three of them together
const forReact=out=>['visions-react.jsx','visions-player.js','visions-model.js'].map(f=>{fs.copyFileSync(new URL('../web/'+f,import.meta.url),path.join(out,f));return'out/'+f})
// Shared public CLI/MCP mapping. Preserve legacy jobs stored with internal "model".
export function renderOptions(o){
  if(o.as==='model'&&!o.model&&o.detail===undefined)return {...o,as:'particles'}
  if(o.as==='mesh')return {...o,as:'model'}
  return o
}
// Claim the model slot before entering the shared render queue. Otherwise
// several long, obsolete video drafts can block the requested RVP export.
// A new asset is indexed directly, without presenting the old JPEG as a model.
export async function foreground(p,n,options,execute){
 let slot
 if(autoPreview()&&options?.as==='particles'){
  const scene=read(p,n)
  if(scene?.objects)slot=checkpoint(need(p),n,{model:true,retainPrevious:false})
 }
 try{
  const result=await execute()
  slot?.finish(true,result?.files?.[0])
  return result
 }catch(error){
  slot?.finish(false)
  throw error
 }
}
export async function output(p,n,{as='image',quality='standard',time=0,detail,count,width,paper,attributes,model,onProgress=()=>{},from,to,instagram}={}){const d=load(p,n),base=need(p),out=path.join(base,'out');fs.mkdirSync(out,{recursive:true});const F=e=>path.join(out,`${n}${e}`),rel=f=>path.relative(base,f)
  if(d.acts){const V=await clip(p,d);if(as==='image'||as==='frame'){const q=F(`-${time.toFixed(2)}s.png`);fs.writeFileSync(q,(await V.frame(time)).toBuffer('image/png'));return{files:[rel(q)]}}if(as!=='film')throw new Error('a videoclip can be exported as "film" or as a single "frame" (with "time")');const part=from!==undefined||to!==undefined,q=F(`${quality==='draft'?'-draft':''}${part?`-${from||0}-${to??V.end}`:''}.mp4`)
    let r
    try{
      r=await renderWithPreview(base,n,V,q,{instagram:isReel(V,{from,to,quality,instagram}),from:Math.round((from||0)*V.fps),to:to===undefined?V.frames:Math.min(V.frames,Math.round(to*V.fps)),scale:quality==='draft'?.5:1,crf:quality==='draft'?26:quality==='max'?17:20,preset:quality==='draft'?'ultrafast':quality==='max'?'medium':'veryfast',onFrame:(a,b)=>onProgress(a/b)})
    }finally{await freeClips()}
    const mb=fs.statSync(q).size/1e6,fl=await(await import('./flash.js')).flashes(q,{fps:r.fps}),warn=[...(V.notes||[])];if(reelWarning(r))warn.push(reelWarning(r));if(!fl.safe)warn.push(`about ${fl.perSecond} flashes in one second near ${fl.at} s: more than three can harm people with photosensitive epilepsy, soften that moment before publishing`);if(r.sound&&!r.sound.clean)warn.push(`the encoded sound has clicks near ${r.sound.clicks.slice(0,5).join(', ')} s: use an ffmpeg with aac_at (Mac) or libfdk_aac`);return{files:[rel(q)],...r,file:undefined,flashes:fl.perSecond,mb:+mb.toFixed(1),...(warn.length?{warning:warn.join(' · ')}:{})}}
  if(d.shots){if(as==='image'||as==='frame'){const f=await openFilm(d,base),c=await f.frame(time),q=F(`-${time.toFixed(2)}s.png`);fs.writeFileSync(q,c.toBuffer('image/png'));return{files:[rel(q)]}}if(as!=='film')throw new Error('a film can be exported as "film" or as a single "frame" (with "time")');const f=await openFilm(d,base),q=F('.mp4'),r=await renderWithPreview(base,n,f,q,{instagram:isReel(f,{from,to,quality,instagram}),preset:quality==='draft'?'ultrafast':'slow',crf:quality==='max'?15:17,from:from?Math.round(from*f.fps):0,to:to?Math.round(to*f.fps):f.frames,onFrame:(a,b)=>onProgress(a/b)});const mb=fs.statSync(q).size/1e6,fl=await(await import('./flash.js')).flashes(q,{fps:r.fps})
    const warning=[reelWarning(r),fl.safe?'':`about ${fl.perSecond} flashes in one second near ${fl.at} s: more than three can harm people with photosensitive epilepsy. Make cuts between dark and white less frequent there, or bring their brightness closer, before publishing`].filter(Boolean).join(' · ')
    return{files:[rel(q)],...r,file:undefined,flashes:fl.perSecond,...(warning?{warning}:{}),mb:+mb.toFixed(1),mbps:+(mb*8/r.seconds).toFixed(1),...(mb*8/r.seconds>25?{note:'more than 25 Mbps: social networks will compress it a lot; bigger or fewer marks help'}:{})}}
  const T={t:time,T:time};switch(as){case'clean':{const [W,H]=d.size||[1080,1350],vw={draft:1080,standard:2160,max:4320}[quality]||2160,vh=Math.round(vw*H/W),pic=await paint(d,{cols:vw,rows:vh,aa:3,time:T,base,onProgress:v=>onProgress(v*.95)}),q=F('-clean.png');fs.writeFileSync(q,toCanvas(pic,{fine:true}).toBuffer('image/png'));return{files:[rel(q)],width:vw,height:vh}}case'image':{const [W,H]=d.size||[1080,1350],[long0]=QUALITY[quality]||QUALITY.standard,k=long0/1080,m={...d.marks,...(paper?{paper}:{})},[cw,ch]=cellOf(m),sub=m.marks==='strokes'?1:2;const vw=1080,vh=Math.round(1080*H/W);if(quality==='draft'){const pic=await paint(d,{cols:vw,rows:vh,aa:4,time:T,base});const q=F('-draft.png');fs.writeFileSync(q,toCanvas(pic).toBuffer('image/png'));return{files:[rel(q)],width:vw,height:vh}}
      const cx=Math.round(1080*k/cw),cy=Math.round(1080*k*H/W/ch),PW=cx*cw,PH=cy*ch;onProgress(.02);const pic=await paint(d,{cols:cx*sub,rows:cy*sub,aa:2,time:T,base,onProgress:v=>onProgress(.02+v*.75)});onProgress(.78);const master=F('-master.png'),big=F('-view-2160.png'),view=F('-view-1080.jpg'),f=await pngFile(master,PW,PH),s1=shrinker(PW,PH,vw,vh),s2=shrinker(PW,PH,vw*2,vh*2),r=await press(pic,{...m,sub},async(b,q)=>{s1.rows(b,q);s2.rows(b,q);await f.rows(b,q)});await f.close();fs.writeFileSync(big,s2.canvas().toBuffer('image/png'));fs.writeFileSync(view,s1.canvas().toBuffer('image/jpeg',95));return{files:[rel(master),rel(big),rel(view)],width:PW,height:PH,letters:r.cells,onlyLetters:+r.pure.toFixed(3),mb:+(fs.statSync(master).size/1e6).toFixed(1)}}
    case'sketch':{const s=await X.sketch(d,{width:width||1080,time:T,base}),a=F('-sketch.svg'),b=F('-sketch.png');fs.writeFileSync(a,s.svg);fs.writeFileSync(b,s.canvas.toBuffer('image/png'));return{files:[rel(a),rel(b)],lines:s.lines}}
    case'particles':{
      const {particles}=await import('./particles.js')
      const pack=await particles(HOME,base,{source:n,name:n,time,count})
      return {...pack,files:[pack.file]}
    }
    case'model':{const r=await X.model(d,{quality,detail,time:T,base,title:n,...model});for(const k of [1,2,3])fs.rmSync(F(`-lod${k}.glb`),{force:true});const files=r.files.map(([e,b])=>{const f=e[0]==='v'?path.join(out,e):F(e);fs.writeFileSync(f,b);return rel(f)});for(const f of forReact(out))if(!files.includes(f))files.push(f);return{files,...r.info,react:`import{VisionsModel}from'./visions-react.jsx' … <VisionsModel src="/${n}.glb" drag spin={15} alt="" />`,use:`<script src="visions-model.js" defer></script>\n<visions-model src="${n}.glb" drag spin="15" alt="describe it here"></visions-model>`}}
    case'web':{const e=await X.element([d,...(d.__more||[])],{count:Math.min(60000,count||18000),base}),a=F('.visions'),b=F('.html');fs.writeFileSync(a,e);fs.writeFileSync(b,X.webPage(e,{title:n,paper:!!paper,background:paper||'#070707',...(attributes?{attributes}:{})}));return{files:[rel(a),rel(b),...forReact(out)],kb:Math.round(e.length/1024),use:`<script src="visions-player.js" defer></script>\n<visions-shape src="${n}.visions" play="auto" drag spin="10" alt="describe it here"></visions-shape>`}}
    case'text':{const s=await X.text(d,{columns:width||100,time:T,base}),a=F('.txt');fs.writeFileSync(a,s);return{files:[rel(a)],text:s}}default:throw new Error('as: image, clean, film, sketch, model, web or text')}}
// a photograph you own, written with letters. No AI here: colour of each cell, letter, exact ink.
export async function letters(p,f,{across=720,cell,marks,paper,text,font,align,name}={}){if(!(across>=20&&across<=2400))throw new Error('across: how many letters in a row, from 20 to 2400');const m={cell,marks,paper,text,font,align};for(const k of Object.keys(m))if(m[k]===undefined)delete m[k];const raw=fs.readFileSync(inside(p,f)),im=await loadImage(raw),[cw,ch]=cellOf(m),sub=m.marks==='strokes'?1:2,W0=im.width,H0=im.height
  const cx=Math.round(across),cy=Math.max(1,Math.round(cx*cw*H0/W0/ch)),PW=cx*cw,PH=cy*ch;if(PW*PH>1.6e8)throw new Error(`the result would be ${PW}x${PH}: use fewer or smaller letters`);const cols=cx*sub,rows=cy*sub;let c=im,w=W0,h=H0;while(w/2>=cols&&h/2>=rows){const k=createCanvas(Math.round(w/2),Math.round(h/2)),g=k.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(c,0,0,k.width,k.height);c=k;w=k.width;h=k.height}const k=createCanvas(cols,rows),g=k.getContext('2d');g.imageSmoothingQuality='high';if(paper){g.fillStyle=paper;g.fillRect(0,0,cols,rows)}g.drawImage(c,0,0,cols,rows);const d=g.getImageData(0,0,cols,rows).data,L=Float64Array.from({length:256},(_,i)=>toLin(i/255)),color=new Float32Array(cols*rows*3);for(let i=0;i<cols*rows;i++)for(let j=0;j<3;j++)color[i*3+j]=L[d[i*4+j]]
  const out=path.join(need(p),'out'),n=ok(name||path.basename(f).replace(/\.[^.]+$/,'')+'-letters'),master=path.join(out,n+'.png'),view=path.join(out,n+'-view.jpg'),vw=Math.min(1080,PW),vh=Math.round(vw*PH/PW);fs.mkdirSync(out,{recursive:true});const file=await pngFile(master,PW,PH),s=shrinker(PW,PH,vw,vh),r=await press({cols,rows,color},{...m,sub},async(b,q)=>{s.rows(b,q);await file.rows(b,q)});await file.close();fs.writeFileSync(view,s.canvas().toBuffer('image/jpeg',95));return{files:['out/'+n+'.png','out/'+n+'-view.jpg'],width:PW,height:PH,letters:r.cells,onlyLetters:+r.pure.toFixed(3),mb:+(fs.statSync(master).size/1e6).toFixed(1)}}
export async function morph(p,ns,o={}){const S=ns.map(n=>load(p,n)),out=path.join(need(p),'out');if(S.some(s=>s.shots))throw new Error('only scenes can become a web element');const e=await X.element(S,{count:Math.min(60000,o.count||20000),base:need(p)}),n=ns.join('-').slice(0,60),a=path.join(out,n+'.visions'),b=path.join(out,n+'.html');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(a,e);fs.writeFileSync(b,X.webPage(e,{title:n,...(o.attributes?{attributes:o.attributes}:{})}));fs.copyFileSync(X.PLAYER,path.join(out,'visions-player.js'));return{files:[`out/${n}.visions`,`out/${n}.html`,'out/visions-player.js'],kb:Math.round(e.length/1024),use:`<visions-shape src="${n}.visions" play="scroll" alt="describe it here"></visions-shape>`}}
// ---- long work: a separate process, one at a time, progress on disk
const jobs=()=>{const d=path.join(HOME,'.jobs');fs.mkdirSync(d,{recursive:true});return d},alive=pid=>{try{process.kill(pid,0);return true}catch{return false}}
export function job(id){const f=path.join(jobs(),ok(id)+'.json');if(!fs.existsSync(f))throw new Error(`job "${id}" does not exist`);const j=JSON.parse(fs.readFileSync(f,'utf8'));if(j.state==='running'&&!alive(j.pid)){j.state='failed';j.error='the process stopped'}
if(j.kind==='solids'&&j.state==='running'&&fs.existsSync(f+'.cancel'))j.state='stopping'
return j}
export const allJobs=()=>fs.readdirSync(jobs()).filter(f=>f.endsWith('.json')).map(f=>job(f.slice(0,-5))).sort((a,b)=>b.started-a.started).slice(0,12)
export function start(p,n,o){load(p,n);return launchJob(p,n,o)}
export function startSolidJob(p,n,o){need(p);ok(n);return launchJob(p,n,o,'solids')}
function launchJob(p,n,o,kind){const b=allJobs().find(j=>j.state==='running'||j.state==='stopping');if(b)throw new Error(`"${b.project}/${b.name}" is still rendering (${Math.round(b.progress*100)}%, job ${b.id}): wait or stop it first`);
 const id='j'+Date.now().toString(36)+randomUUID().replaceAll('-',''),f=path.join(jobs(),id+'.json')
 const j={id,project:p,name:n,options:o,kind,state:'running',progress:0,started:Date.now()}
 // Never publish the parent PID or overwrite a status already advanced by a worker.
 const c=spawn(process.execPath,[fileURLToPath(new URL('../visions.js',import.meta.url)),'--job',f],
  {detached:true,stdio:'ignore',env:{...process.env,VISIONS_HOME:HOME,ROCCIA_PENDING_JOB:id}})
 c.once('error',()=>{})
 if(!c.pid)throw Error('Could not launch render worker')
 c.unref()
 j.pid=c.pid
 const temp=f+'.start'
 fs.writeFileSync(temp,JSON.stringify(j),{flag:'wx',mode:0o600})
 try{fs.linkSync(temp,f)}finally{fs.unlinkSync(temp)}
 return j
}
export function stop(id){const j=job(id);if(j.state!=='running')return j
if(j.kind==='solids'){
  // Keep the worker in charge of the lock and final publication.
  const marker=path.join(jobs(),id+'.json.cancel')
  try{fs.writeFileSync(marker,'',{flag:'wx',mode:0o600})}catch(e){if(e.code!=='EEXIST')throw e}
  return job(id)
}
try{process.kill(-j.pid,'SIGTERM')}catch{try{process.kill(j.pid,'SIGTERM')}catch{}}j.state='stopped';fs.writeFileSync(path.join(jobs(),id+'.json'),JSON.stringify(j));return j}
export async function runJob(f){
 const pending=process.env.ROCCIA_PENDING_JOB
 if(pending){
  for(let i=0;i<200&&!fs.existsSync(f);i++)await new Promise(r=>setTimeout(r,25))
 }
 const j=JSON.parse(fs.readFileSync(f,'utf8'))
 if(pending&&(j.id!==pending||j.pid!==process.pid||j.state!=='running'))return

if(j.kind==='solids')return (await import('./solids/worker.js')).work(f)
j.pid=process.pid;let last=0;const put=()=>{const t=f+'.tmp';fs.writeFileSync(t,JSON.stringify(j));fs.renameSync(t,f)};put();try{j.result=await foreground(j.project,j.name,j.options,()=>withHeavyJob('render '+j.project,()=>output(j.project,j.name,{...j.options,onProgress:v=>{j.progress=+v.toFixed(3);if(Date.now()-last>700){last=Date.now();put()}}}),{timeoutMs:600000}));j.state='done';j.progress=1}catch(e){j.state='failed';j.error=e.message}j.finished=Date.now();put()}
export{SHAPES,PRESETS,LIGHTS}
