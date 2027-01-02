// video.js: the stage of core/stage.js on a computer: files, sound, pictures, the finished film. One format for every video: videoclips, titles, montages, 3D
import {inside as modelPath} from './scenefile.js'
import {packHeader,readPackInto} from './particle-pack.js'
import{ffmpegPath}from'./shared.js';import fs from'node:fs';import path from'node:path';import{createHash}from'node:crypto';import{spawn,spawnSync}from'node:child_process';import{once}from'node:events';import{fileURLToPath}from'node:url';import{createCanvas,loadImage,Path2D}from'@napi-rs/canvas';import'./press.js'
import{aac,clicks}from'./sound.js';import{store}from'./core/store.js';import{openStage,worlds,LAYERS,SLOTS}from'./core/stage.js'
export{worlds,LAYERS,SLOTS}
const HERE=path.dirname(fileURLToPath(import.meta.url)),{floor,PI}=Math,cl=x=>x<0?0:x>1?1:x,core=f=>fs.readFileSync(path.join(HERE,'core',f),'utf8')
// Pin shader sources to the loaded engine. A long-running renderer must
// never link a new base program against older, already imported worlds.
const programText={base:core('base.wgsl'),light:core('light.wgsl'),marks:core('marks.wgsl')}
const cache=()=>{const d=path.join(HERE,'..','.cache','points');fs.mkdirSync(d,{recursive:true});return d},stamp=(...f)=>createHash('sha1').update(f.map(x=>typeof x==='string'&&fs.existsSync(x)?x+fs.statSync(x).mtimeMs+fs.statSync(x).size:String(x)).join('|')).digest('hex').slice(0,16)
// spectrum of the voice (or of the whole song): 60 rows a second, 48 bands, then loudness at 240 a second
function hear(file,start,NT,volatile){const f=!volatile&&path.join(cache(),'v'+stamp(file,start,NT,'2')+'.bin');if(f&&fs.existsSync(f)){const b=fs.readFileSync(f);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))}
  const r=spawnSync(ffmpegPath(),['-v','error','-ss',''+start,'-t',''+NT/60,'-i',file,'-ac','1','-ar','48000','-f','s16le','-'],{maxBuffer:1<<30});if(r.status)throw new Error('cannot read '+file);const v=new Int16Array(r.stdout.buffer.slice(r.stdout.byteOffset,r.stdout.byteOffset+(r.stdout.length&~1))),B=48,K=2048,O=new Float32Array(NT*(B+4)),re=new Float64Array(K),io=new Float64Array(K),win=Float64Array.from({length:K},(_,i)=>.5-.5*Math.cos(2*PI*i/K)),cc=Float64Array.from({length:K/2},(_,i)=>Math.cos(2*PI*i/K)),sn=Float64Array.from({length:K/2},(_,i)=>-Math.sin(2*PI*i/K))
  const fft=()=>{for(let i=1,j=0;i<K;i++){let b=K>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=io[i];io[i]=io[j];io[j]=t}}for(let l=2;l<=K;l<<=1){const st=K/l;for(let i=0;i<K;i+=l)for(let k=0;k<l/2;k++){const c=cc[k*st],s=sn[k*st],p=i+k,q=p+l/2,x=re[q]*c-io[q]*s,y=re[q]*s+io[q]*c;re[q]=re[p]-x;io[q]=io[p]-y;re[p]+=x;io[p]+=y}}}
  let e2=0,n2=0;for(let i=0;i<v.length;i+=7){const x=v[i]/32768;if(Math.abs(x)>.01){e2+=x*x;n2++}}const loud=Math.sqrt(e2/Math.max(1,n2)),up=20*Math.log10(.12/Math.max(.002,loud))
  for(let t=0;t<NT;t++){const a=floor(t*800)-K/2;for(let i=0;i<K;i++){re[i]=(v[a+i]||0)/32768*win[i];io[i]=0}fft();for(let q=0;q<B;q++){const f0=100*2**(q/B*6),f1=100*2**((q+1)/B*6),i0=Math.max(1,floor(f0/48000*K)),i1=Math.max(i0+1,Math.ceil(f1/48000*K));let e=0;for(let i=i0;i<i1;i++)e+=re[i]**2+io[i]**2;O[t*B+q]=cl((10*Math.log10(e/(i1-i0)+1e-9)+up+8+q*.25)/42)}}
  for(let t=0;t<NT*4;t++){const a=t*200;let e=0;for(let i=-240;i<240;i++)e+=((v[a+i]||0)/32768)**2;O[NT*B+t]=Math.min(1,Math.sqrt(e/480)/Math.max(.004,loud)*1.05)}if(f)fs.writeFileSync(f,Buffer.from(O.buffer));return O}
// slow calculations of the worlds stay in .cache: the last eight
store.read=k=>{const f=path.join(cache(),k+'.bin');if(!fs.existsSync(f))return null;const b=fs.readFileSync(f);return new Float32Array(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))};store.write=(k,o)=>{const d=cache();fs.writeFileSync(path.join(d,k+'.bin'),Buffer.from(o.buffer,o.byteOffset,o.byteLength));for(const [f] of fs.readdirSync(d).filter(f=>f.startsWith('nebula_')).map(f=>[f,fs.statSync(path.join(d,f)).mtimeMs]).sort((x,y)=>y[1]-x[1]).slice(8))fs.rmSync(path.join(d,f),{force:true})}
// the graphics chip
let shared;export async function chip(){if(shared)return shared;let w;try{w=await import('webgpu')}catch{throw new Error('a video needs the graphics chip: install the optional package "webgpu" (npm install) on a computer with one')}Object.assign(globalThis,w.globals);const gpu=globalThis.__points??=w.create([]),ad=await gpu.requestAdapter({powerPreference:'high-performance'});if(!ad)throw new Error('no graphics chip found: a video cannot be drawn on this computer');const dev=await ad.requestDevice();shared={dev,errors:[]};dev.addEventListener?.('uncapturederror',e=>shared.errors.push(e.error.message.slice(0,900)));return shared}
export function closeChip(){shared?.dev.destroy();shared=null}
// ---- pictures: which source reads what
const KIND={png:'image',jpg:'image',jpeg:'image',webp:'image',svg:'image',mp4:'clip',mov:'clip',m4v:'clip',webm:'clip',mkv:'clip',gif:'clip',html:'web',jsx:'web',tsx:'web',js:'web',glb:'scene',json:'scene'},KEYS={geometry:'geometry',ink:'ink',image:'image',clip:'clip',web:'web',library:'web',scene:'scene'}
export async function sourceOf(name,spec){if(typeof spec==='string'){const e=spec.split('.').pop().toLowerCase();if(!KIND[e])throw new Error(`pictures.${name}: "${spec}": what is it? Use an image, a clip, a page (.html .jsx), a scene (.json .glb)`);spec={[KIND[e]]:spec}}if(!spec||typeof spec!=='object')throw new Error(`pictures.${name}: a file, or an object like {"clip":"assets/a.mp4"}`);if('performance' in spec)return{spec,source:(await import('./sources/performance.js')).default};const k=Object.keys(KEYS).find(k=>k in spec);if(!k)throw new Error(`pictures.${name}: it needs one of ${Object.keys(KEYS).join(', ')}`);return{spec,source:(await import(`./sources/${KEYS[k]}.js`)).default}}
export function envOf(base,notes=[],{volatile=false}={}){const at=f=>path.resolve(base,f);return{device:chip,canvas:createCanvas,Path:Path2D,text:{...programText},image:async p=>typeof p==='string'?loadImage(at(p)):p.canvas,json:async f=>JSON.parse(fs.readFileSync(at(f),'utf8')),sound:(f,t0,NT)=>hear(at(f),t0,NT,volatile),
 async check(name,s,c){const q=await sourceOf(name,s);const r=await q.source.check?.(q.spec,{...c,base,name});if(r?.notes?.length)notes.push(...r.notes.map(n=>`pictures.${name}: ${n}`))},async picture(name,s,c){const q=await sourceOf(name,s);const o=await q.source.open(q.spec,{...c,base,name,note:t=>{const n=`pictures.${name}: ${t}`;if(!notes.includes(n))notes.push(n)}});if(o?.notes?.length)notes.push(...o.notes.map(n=>`pictures.${name}: ${n}`));return o},build:{countOf(s){
   if(typeof s!=='string'||!s.toLowerCase().endsWith('.rvp'))return
   const n=packHeader(modelPath(base,s)).count
   if(!Number.isInteger(n)||n<100||n>2e6)throw Error('Invalid RVP length: '+s)
   return n
 },readPack(s,n,sink){readPackInto(modelPath(base,s,'model'),n,sink)},
 async cloud(s,n){return(await import('./cloud.js')).cloud(s,n,{base,cache:!volatile})}}}}
export async function openVideoclip(d,base='.',o={}){const notes=[],S=await openStage(d,envOf(base,notes,o),o);S.notes=notes;if(o.plan)return S;const{W,H,fps,frames,start:t0}=S,src=d.music?.file?path.resolve(base,d.music.file):null,{min,max}=Math
  async function render(out,{from=0,to=frames,onFrame,onPixels,crf=18,preset='veryfast',scale=1,instagram=false,signal}={}){
    const whole=from===0&&to===frames
    if(instagram&&whole&&scale===1){
      const {renderInstagram}=await import('./instagram.js')
      const audio=src?['-ss',String(t0),'-i',src,'-map','0:v','-map','1:a:0']:[]
      const r=await renderInstagram(out,{W,H,fps,frames,audio,onPixels,signal,pixels:t=>S.pixels(t+1e-4),
        onProgress:t=>onFrame?.(t*frames,frames)})
      return {...r,whole,msPerFrame:S.spent(),...(src?{sound:clicks(out,src,{start:t0,seconds:r.seconds})}:{})}
    }
    const tmp=out+'.part.mp4',ff=spawn(ffmpegPath(),['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',`${W}x${H}`,'-framerate',''+fps,'-i','-',...(src?['-ss',''+(t0+from/fps),'-t',''+(to-from)/fps,'-i',src,'-map','0:v','-map','1:a',...aac(320),'-ar','48000']:['-an']),'-vf',`${scale!==1?`scale=${2*Math.round(W*scale/2)}:-2,`:''}scale=out_range=tv:out_color_matrix=bt709,format=yuv420p`,'-c:v','libx264','-profile:v','high','-preset',preset,'-crf',''+crf,'-maxrate','20M','-bufsize','40M','-g',''+fps*2,'-threads','4','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-t',''+(to-from)/fps,'-movflags','+faststart',tmp],{stdio:['pipe','inherit','pipe']});let er='';ff.stderr.on('data',x=>er=(er+x).slice(-2000));const done=once(ff,'close');ff.stdin.on('error',()=>{});try{for(let n=from;n<to;n++){const o=await S.pixels(n/fps+1e-4);if(ff.exitCode!==null)break;if(!ff.stdin.write(o))await once(ff.stdin,'drain');onPixels?.(n-from+1,o,W,H);onFrame?.(n-from+1,to-from)}}catch(e){ff.kill();await done;fs.rmSync(tmp,{force:true});throw e}ff.stdin.end();const [code]=await done;if(code){fs.rmSync(tmp,{force:true});throw new Error('ffmpeg: '+er.slice(-400))}fs.renameSync(tmp,out);const snd=src?clicks(out,src,{start:t0+from/fps,seconds:(to-from)/fps}):null;return{file:out,seconds:(to-from)/fps,width:W,height:H,fps,whole,msPerFrame:S.spent(),...(snd?{sound:snd}:{})}}
  return{...S,render}}
export const openVideo=openVideoclip
