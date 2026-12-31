import {planMacros,projectMacro,writeMacroFrame} from './macro.js'
import {liveGeometry} from './live-face.js'
import {liveCache,planLiveRows} from './live-residency.js'
import {planSlowMotion,slowShader,regularWGSL} from './world-time.js'
import {planWorldHistory} from './world-history.js'
import {linkJetImpact} from './jet-impact.js'
import {checkRunoff} from './worlds/rain.js'
import {checkRippleLinks} from './worlds/ripples.js'
import {linkFlameHeat,linkFlameSequences,writeFlameHeat} from './flame-heat.js'
import {compileHeatSource,checkVapor} from './heat-source.js'
import {worldRoutes,worldTrackNames} from './world-tracks.js'
import {worldMotion} from './world-motion.js'
import {layerDefaults as COMMON} from './worlds/index.js'
import {compileAssembly} from './assembly.js'
import {compileWetSource} from './wet-source.js'
import {compileContactWet,contactWetRows} from './contact-wet.js'
import {elasticSpec,elasticWindow} from './elastic.js'
import {modelWindow,skinKey,storageLimit} from './model-window.js'
import{finishPass}from'./finish.js'
// stage.js: the director. A video written as data: acts follow each other on the song; every act is one or more worlds (worlds/*.js); between two acts the points travel.
// Behind there is a ground, in front there can be pictures; the points can be pixels, letters, triangles, any drawing; light on black or ink on paper. The same file runs in Node and in the browser: whatever is outside (files, sound, canvas) comes from env

import {fixedResonanceKeys} from './resonance.js'
import {depthLightWGSL} from './depth-light.js'
import {rasterParts} from './parts.js'
import {compileMotion} from './part-motion.js'
import {peakForFrame} from './frame-peaks.js'
import {checkSnowSettle} from './snow-settle.js'
import {checkRelief,staticReceiver} from './rain-relief.js'
import {layerQuotas,pointOrderWGSL} from './particle-order.js'
import {compileParticleMotion,writeParticleMotion,writeMaterialRows,motionRows,MAX_JOINTS} from './particle-motion.js'
import {makeCast} from './cast.js'
import {walkTiming,walkPhase} from './line-figure.js'
import {linkRigSequences} from './motion-rig.js'
import {planCue} from './cue.js'
import{fn,goodName}from'../formula.js';import{hex,toSrgb}from'../color.js';import{pointEngine,SURFACE_BASE}from'./gpu.js';import{library}from'./worlds/index.js';import{backgrounds,BG}from'./backgrounds.js';import{glyphs,sheetOf,SHAPES}from'./glyphs.js'
const{sin,cos,exp,min,max,PI,floor,hypot}=Math,cl=x=>x<0?0:x>1?1:x,sm=x=>(x=cl(x),x*x*(3-2*x)),ss=x=>(x=cl(x),x*x*x*(x*(6*x-15)+10)),mix=(a,b,t)=>a+(b-a)*t,rad=PI/180
// First 24 parameters keep their original ABI. Rows 116..175 extend all six layers.
// Model reserves P+8 and P+9 for face controls. Keep the CPU and shader in sync.
const baseSlots=B=>B.name==='model'?16:24
// Slots 24..55 of flame store two thermal transforms and their shape.
// P+90.xyz hold the phase rate, ember response and sparks-only switch.
const parameterSlot=(j,B)=>B.name==='flame'&&(j===24||j===25)?j+33:j
const controlRow=(j,B)=>j<baseSlots(B)?4+(j>>2):82+((j-baseSlots(B))>>2)
// Four more channel values per model, outside the fixed shader layout.
// Each half of a transition contains three independent layers.
const surfaceSlot=(j,B)=>B.name==='model'&&j>=56
const shaderRow=(j,B)=>surfaceSlot(j,B)?SURFACE_BASE+'u+(P-34u)/10u':'P+'+controlRow(j,B)+'u'
const sheetRow=(j,B,P)=>surfaceSlot(j,B)?SURFACE_BASE+(P-34)/10:P+controlRow(j,B)
export const LAYERS=3,SLOTS=64;export const worlds=async()=>library
const PATHS=['vortex','river','column'],WAVES={center:0,left:1,right:2,top:3,bottom:4,scatter:5,out:6,dark:7,together:8},CAM={distance:1500,turn:0,tilt:0,roll:0,lens:1500,x:0,y:0,z:0,shake:0,blur:0,focus:1500,air:0,depthTint:0},LIGHT={exposure:1.2,tone:1,glow:.35,whiteGlow:.045,shoulder:0,pointShoulder:0},STILL={exposure:1,tone:0,glow:0,whiteGlow:0,shoulder:0,pointShoulder:0}
const MARKS={pixels:null,size:1,bySize:null,byColor:null,turn:0,follow:0,vary:0,change:0,paint:null,gain:5},MKEYS=[...Object.keys(MARKS),'shape','cell','text','font','by'],BY={light:0,order:1,chance:2},BLEND={normal:0,screen:1,multiply:2},MODES=['light','ink','solid']
const TOP=['rigidTracks','bust','pointOrder','pointFilter','shutter','staticGrain','size','fps','duration','music','photo','partMap','pictures','background','mode','marks','over','colors','acts','titles','worlds','hold','note','title','vars','faces','finish','occlusion'],ACT=['world','macro','cue','slowMotion','picture','from','travel','set','camera','light','colors','background','mode','marks','note','name','share'],known=(o,l,w)=>{for(const k of Object.keys(o||{}))if(!l.includes(k))throw new Error(`${w}${k}: unknown property (allowed: ${l.join(', ')})`)}
// ---- words: every title becomes a list of dots
function wordDots(titles,W,createCanvas){const list=[],info=[];for(const q of titles){const text=String(q.text??''),CW=2000,CH=600,c=createCanvas(CW,CH),y=c.getContext('2d'),font=q.font||'anton';let z=200;y.font=`${z}px ${font}`;const lines=text.split('\n'),w0=max(...lines.map(l=>y.measureText(l).width),1),wide=(q.width??.83)*W;z=min(z*wide/w0,(q.maxSize??.16)*W);y.font=`${z}px ${font}`;y.textAlign='center';y.fillStyle='#fff';if(z*1.08*lines.length>CH-40)throw new Error('titles: too many lines');lines.forEach((l,i)=>y.fillText(l,CW/2,z+20+i*z*1.08));const d=y.getImageData(0,0,CW,CH).data,l=[];let x0=CW,x1=0,y0=CH,y1=0,s=5;const r=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};for(let i=0;i<CW*CH;i++)if(d[i*4+3]>110){l.push(i);const X=i%CW,Y=i/CW|0;x0=min(x0,X);x1=max(x1,X);y0=min(y0,Y);y1=max(y1,Y)}if(!l.length)throw new Error(`titles: "${text}" draws nothing`);for(let i=l.length-1;i>0;i--){const j=floor(r()*(i+1));[l[i],l[j]]=[l[j],l[i]]}info.push({off:list.length,n:l.length,w:x1-x0,h:y1-y0});for(const i of l)list.push((i%CW-((x0+x1)>>1)+2048)|((((y0+y1)>>1)-(i/CW|0)+2048)<<16))}return{list:Uint32Array.from(list),info}}
// ---- the picture: grey or its own colours, one point per pixel
async function readPhoto(d,env,W,H,parts){const N=W*H,G=new Float32Array(N*4);if(!d.photo)return{G,color:false,data:null};const im=await env.image(d.photo),c=env.canvas(W,H),x=c.getContext('2d'),z=max(W/im.width,H/im.height);x.imageSmoothingQuality='high';if(z===1&&im.width===W&&im.height===H)x.drawImage(im,0,0);else x.drawImage(im,(W-im.width*z)/2,(H-im.height*z)/2,im.width*z,im.height*z);const D=x.getImageData(0,0,W,H).data,B=new Uint32Array(G.buffer);let color=false;for(let i=0;i<N&&!color;i++)if(D[i*4]!==D[i*4+1]||D[i*4]!==D[i*4+2])color=true
  for(let i=0;i<N;i++){const r=D[i*4],g=D[i*4+1],b=D[i*4+2];G[i*4]=color?(r*.299+g*.587+b*.114)/255:r/255;B[i*4+1]=(r|g<<8|b<<16)>>>0}
  if(parts){
   if(im.width!==parts.size[0]||im.height!==parts.size[1])throw Error('partMap: dimensions must match the source image')
   const ids=rasterParts(parts,W,H)
   // RGB uses bits 0..23. IDs <=63 keep these packed floats finite.
   for(let i=0;i<N;i++)B[i*4+1]|=ids[i]<<24
  }
  // relief: a soft picture of the light, 0 to 1. Real distances can replace it (guide "photo")
  const w=Math.ceil(W/8),h=Math.ceil(H/8),A=new Float32Array(w*h),n=new Float32Array(w*h);for(let y=0;y<H;y+=2)for(let X=0;X<W;X+=2){const k=(y>>3)*w+(X>>3);A[k]+=G[(y*W+X)*4];n[k]++}for(let k=0;k<w*h;k++)A[k]/=n[k]||1;for(let q=0;q<3;q++)for(const [dx,dy] of [[1,0],[0,1]]){const o=A.slice();for(let y=0;y<h;y++)for(let X=0;X<w;X++){let s=0,m=0;for(let j=-2;j<3;j++){const a=X+j*dx,b=y+j*dy;if(a<0||b<0||a>=w||b>=h)continue;s+=o[b*w+a];m++}A[y*w+X]=s/m}}
  for(let y=0;y<H;y++)for(let X=0;X<W;X++){const u=min(w-1.001,max(0,X/8-.5)),v=min(h-1.001,max(0,y/8-.5)),i=u|0,j=v|0,f=u-i,g=v-j,k=j*w+i;G[(y*W+X)*4+2]=mix(mix(A[k],A[k+1]??A[k],f),mix(A[k+w]??A[k],A[k+w+1]??A[k],f),g)}return{G,color,data:D}}
// the points that will write the titles come from the dark parts, so the picture keeps its own
function writers(G,need){const N=G.length/4,H=new Uint32Array(257);for(let i=0;i<N;i++)H[min(255,G[i*4]*255|0)]++;let L=0,c=H[0];while(c<need*1.6&&L<255)c+=H[++L];const q=min(1,need/max(1,c));let s=7,n=0;for(let i=0;i<N;i++){s=(s*1664525+1013904223)>>>0;if((G[i*4]*255|0)<=L&&s/4294967296<q)G[i*4+3]=++n}}
// A compact, causal impulse for mass and camera only. A 100 ms peak,
// zero velocity at both ends, bounded overlap, independent of render order.
// Input is the sorted, offset-corrected score used by the stage.
export function kickMotionAt(hits,t){
  let lo=0,hi=hits.length
  while(lo<hi){
    const mid=(lo+hi)>>1
    if(hits[mid][0]<=t)lo=mid+1
    else hi=mid
  }
  let rest=1
  for(let i=lo-1;i>=0&&t-hits[i][0]<.4;i--){
    const u=(t-hits[i][0])/.4
    const pulse=(u/.25)**2*((1-u)/.75)**6
    rest*=1-cl(hits[i][1]*pulse)
  }
  return 1-rest
}

export async function openStage(d,env,{plan=false,live=false}={}){known(d,TOP,'');const num=(v,a,b,w,q)=>{v??=q;if(typeof v!=='number'||!(v>=a&&v<=b))throw new Error(`${w}: a number from ${a} to ${b}`);return v},W=8*Math.round(num(d.size?.[0],256,2160,'size[0]',1080)/8),H=2*Math.round(num(d.size?.[1],256,2160,'size[1]',1350)/2),fps=num(d.fps,12,60,'fps',30);if(W*H>3.7e6)throw new Error('size: at most 3.7 million points (1080x1920 and 1920x1080 are fine)')
  if(d.pointOrder!==undefined&&!['random','balanced'].includes(d.pointOrder))
    throw Error('pointOrder expects random or balanced')
  if(d.pointFilter!==undefined&&!['linear','quadratic'].includes(d.pointFilter))
    throw Error('pointFilter expects linear or quadratic')
  if(d.staticGrain!==undefined&&typeof d.staticGrain!=='boolean')throw Error('staticGrain must be boolean')
  const exposure=d.shutter===undefined?.6:d.shutter
  if(!Number.isFinite(exposure)||exposure<0||exposure>1)throw Error('shutter requires a fraction of a frame in 0..1')
  const quadratic=d.pointFilter==='quadratic'
  const balanced=d.pointOrder==='balanced'
  const orderShader=pointOrderWGSL(balanced)+
    'const RV_QUADRATIC='+quadratic+';const RV_MARK_TIME='+(quadratic||d.shutter!==undefined)+';\n'
  // Occlusion does not change the selected point order.
  let occlusion=null
  if(d.occlusion!==undefined){
    const o=d.occlusion
    if(!o || Array.isArray(o) || typeof o!=='object')throw Error('occlusion: expected {strength,depth,threshold}')
    const limits={strength:[0,1,1],depth:[.001,1e6,4],threshold:[0,1,.08]}
    known(o,Object.keys(limits),'occlusion.')
    occlusion={}
    for(const [k,[lo,hi,defaultValue]] of Object.entries(limits)){
      if(o[k]===null)throw Error('occlusion.'+k+': expected a number')
      occlusion[k]=num(o[k],lo,hi,'occlusion.'+k,defaultValue)
    }
    if(!occlusion.strength)occlusion=null
  }
  const mu=d.music||{};known(mu,['file','timing','voice','words','start','bpm','offset','beatsPerBar','framePeaks','worldTracks','worldMotion'],'music.');const timing=mu.timing?(typeof mu.timing==='string'?await env.json(mu.timing):mu.timing):{},t0=num(mu.start,0,36000,'music.start',0),bpm=num(mu.bpm??timing.bpm,30,300,'music.bpm',120),per=num(mu.beatsPerBar??timing.beatsPerBar,1,12,'music.beatsPerBar',4),off=(mu.offset??timing.offset??0)-t0,bs=60/bpm,sections=(timing.sections||[]).map(s=>({...s,from:s.from-t0,to:s.to-t0}))
  // a time: seconds, {"bar","beat"} of the song, or {"section":"chorus","bar":2}
  const sec=(v,w)=>{if(typeof v==='number')return v;if(v&&typeof v==='object'){if(v.section!==undefined){const s=sections.filter(s=>s.name===v.section)[(v.time??1)-1];if(!s)throw new Error(`${w}: no section "${v.section}" (there are: ${[...new Set(sections.map(s=>s.name))].join(', ')||'none: import the song with its arrangement'})`);return(v.end?s.to:s.from)+((v.bar??0)*per+(v.beat??0))*bs}if(v.bar!==undefined||v.beat!==undefined)return off+((v.bar??0)*per+(v.beat??0))*bs}throw new Error(`${w}: a time is seconds, {"bar":n,"beat":n} or {"section":"name","bar":n}`)}
  const all={...timing.hits},hits={};for(const [k,l] of Object.entries(all))hits[k]=l.map(h=>Array.isArray(h)?[h[0]-t0,h[1]??1]:[h-t0,1]).filter(h=>h[0]>-2).sort((a,b)=>a[0]-b[0]);const same=(a,b)=>{if(!hits[a]&&hits[b])hits[a]=hits[b]};same('kick','low');same('snare','mid');same('hat','high');const tables=timing.signals||{}
  const end=num(sec(d.duration??((timing.seconds??timing.duration)>t0?(timing.seconds??timing.duration)-t0:undefined)??(live?86400:30),'duration'),1,live?86400:900,'duration'),frames=Math.round(end*fps),NT=live?18002:Math.ceil(end*60)+2,hold=num(d.hold,0,10,'hold',.8)
  const tail=(l,t,c)=>{let lo=0,hi=l.length;while(lo<hi){const m=lo+hi>>1;l[m][0]<=t+1e-4?lo=m+1:hi=m}let m=0;for(let i=lo-1;i>=0&&t-l[i][0]<c*7;i--)m=max(m,l[i][1]*exp(-(t-l[i][0])/c));return m}
  // Peak maps and continuous envelopes have distinct sampling contracts.
  // Empty event lists must not hide a matching continuous table.
  const peaks=mu.framePeaks===undefined?[]:mu.framePeaks
  if(!Array.isArray(peaks)||peaks.length>32||new Set(peaks).size!==peaks.length)
    throw Error('music.framePeaks needs up to 32 distinct signal names')
  const framePeaks=new Set(peaks)
  for(const name of peaks){
    if(typeof name!=='string'||!Object.hasOwn(tables,name)||tables[name]?.fps!==60||all[name]?.length)
      throw Error('music.framePeaks needs a 60 Hz signal without matching events')
  }
  const routes=worldRoutes(mu.worldTracks,tables,framePeaks)
  const motion=worldMotion(mu.worldMotion,worldTrackNames)
  const liveMotion=live?worldMotion(mu.worldMotion,worldTrackNames):null
  function table(k,t){
    const data=tables[k],{fps:f,values:v}=data
    if(framePeaks.has(k)){
      if(t<0||t>=end)return 0
      const x=t*fps,n=Math.floor(x+4*Number.EPSILON*Math.max(1,x))
      return peakForFrame(data,t0,n,fps,end)
    }
    const x=max(0,min(v.length-1,(t+t0)*f)),i=x|0
    return v[i]+((v[i+1]??v[i])-v[i])*(x-i)
  }
  let sound=null;const NB=48,loud=t=>{if(!sound)return 0;const x=max(0,min(NT*4-2,t*240)),i=NT*NB+(x|0);return sound[i]+(sound[i+1]-sound[i])*(x-(x|0))}
  const inertia=hits.kick && !hits.kickMotion && !tables.kickMotion && !Object.hasOwn(d.vars||{},'kickMotion')
  const now={},sig=(k,t)=>k in now?now[k]:inertia&&k==='kickMotion'?kickMotionAt(hits.kick,t):hits[k]&&(hits[k].length||all[k]?.length||!Object.hasOwn(tables,k))?tail(hits[k],t,k==='kick'?.16:k==='hat'?.07:.14):tables[k]?table(k,t):k==='voice'||FIX.includes(k)&&!['kick','snare','hat','rise','impact'].includes(k)?(k!=='voice'&&tables.energy?table('energy',t):loud(t)):0,FIX=['kick','snare','hat','bass','harmony','effects','voice','energy','rise','impact'],signals=[...new Set([...FIX,...Object.keys(hits),...Object.keys(tables),...(inertia?['kickMotion']:[])])].map(k=>goodName(k,'music.timing')),VARS=Object.keys(d.vars||{}).map(k=>goodName(k,'vars')),ARGS=['t','T','p','beat','bar',...signals,...VARS]
  // A peak is assigned to one output frame. Continuous signals, shutter
  // motion and historical speed integration keep their own sample times.
  const globalSpan={from:0,to:end,lead:0}
  const signalValues=(T,stamp)=>signals.map(k=>sig(k,stamp!=null&&framePeaks.has(k)?stamp:T))
  let made=null,exposureTime=null
  function values(A,T,stamp){
    const t=T-A.from,b=(T-off)/bs
    if(made?.key!==T||made.stamp!==stamp){
      const s=signalValues(T,stamp)
      const v=VARS.map(k=>+val(d.vars[k],globalSpan,T,'vars.'+k,true,stamp))
      made={key:T,stamp,s,v}
    }
    return [t,T,A.cue?A.cue.progress(T):cl(t/(A.to-A.from)),b,b/per,...made.s,...made.v]
  }
  // The same preset can be reused by several acts, each with a separate
  // lead-in, local progress and origin. Cache by act before speed object.
  const roadsByAct=new WeakMap()
  function val(v,A,T,w,early=false,stamp=exposureTime){
    if(typeof v==='number')return v
    if(typeof v==='string'){
      const f=fn(v,early?ARGS.slice(0,5+signals.length):ARGS)
      const a=early?[T,T,cl(T/end),(T-off)/bs,(T-off)/bs/per,...signalValues(T,stamp)]:values(A,T,stamp)
      const r=f(...a)
      if(!Number.isFinite(r))throw new Error(w+': "'+v+'" is not a number at '+T.toFixed(2)+' s')
      return r
    }
    if(v&&typeof v==='object'&&v.speed!==undefined){
      let roads=roadsByAct.get(A)
      if(!roads){roads=new Map();roadsByAct.set(A,roads)}
      let r=roads.get(v)
      if(!r){r={a:A.from-(A.lead??0),S:[0],n:120};roads.set(v,r)}
      const K=Math.ceil((max(T,A.from)-r.a)*r.n)+2
      while(r.S.length<=K){
        const i=r.S.length
        r.S.push(r.S[i-1]+val(v.speed,A,r.a+(i-.5)/r.n,w,early,null)/r.n)
      }
      // A dissolve may begin between ticks. Subtract the interpolated
      // value at the exact origin, so speed.from is the pose at A.from.
      if(r.s0===undefined){
        const origin=max(0,(A.from-r.a)*r.n),j=origin|0
        r.s0=r.S[j]+(r.S[j+1]-r.S[j])*(origin-j)
      }
      r.K=r.S.length-1
      const x=max(0,min(r.K-.001,(T-r.a)*r.n)),i=x|0
      return (v.from??0)+r.S[i]+(r.S[i+1]-r.S[i])*(x-i)-r.s0
    }
    throw new Error(w+': a number, a formula in quotes, or {"speed":"formula"}')
  }
  // Library presets can share a speed object across acts. Each slowed act
  // needs its own integral, shared only by layers using the same clock.
  const slowRates=new WeakMap()
  function slowRate(x,A,time,w){
    if(Number.isFinite(x.speed))return (x.from??0)+x.speed*(time-A.from)
    let rates=slowRates.get(A)
    if(!rates){rates=new Map();slowRates.set(A,rates)}
    let road=rates.get(x)
    if(!road){
      // Measure the actual interpolated origin. The lead-in may contain
      // a fractional number of 120 Hz steps, even on an exact cut.
      const rate={...x,from:0}
      road={rate,origin:val(rate,A,A.from,w)}
      rates.set(x,road)
    }
    return (x.from??0)+(val(road.rate,A,time,w)-road.origin)
  }
  // ---- acts
  const book={...library};for(const [k,w] of Object.entries(d.worlds||{})){goodName(k,'worlds');if(book[k])throw new Error(`worlds.${k}: this name is already in the library`);if(typeof w.wgsl!=='string'||w.wgsl.length>60000||!w.wgsl.includes(`fn w_${k}(`))throw new Error(`worlds.${k}: write "wgsl" with fn w_${k}(i:u32,P:u32)->R{...} (guide "worlds")`);if(w.depthLight!==undefined&&typeof w.depthLight!=='boolean')throw Error('worlds.'+k+'.depthLight must be boolean');book[k]={name:k,custom:true,depthLight:w.depthLight===true,takes:w.usesPicture===true?['picture']:[],light:w.light,camera:w.camera,set:Object.fromEntries(Object.entries(w.set||{}).map(([n,v])=>[n,Array.isArray(v)?v:[v,'']])),wgsl:w.wgsl}}
  // ---- pictures: whatever gives an image in time (a photo, a clip, a web page, a 3D scene). Each has a name and a place on the chip
  d={...d,pictures:Object.fromEntries(Object.entries(d.pictures||{}).map(([k,v])=>[k,v?.at&&typeof v==='object'?{...v,at:sec(v.at,`pictures.${k}.at`)}:v]))};const PN=Object.keys(d.pictures);if(PN.length>12)throw new Error('pictures: at most 12');for(const k of PN)goodName(k,'pictures');const over=(d.over||[]).map((o,i)=>{const w=`over[${i}].`;known(o,['picture','from','to','in','out','blend','opacity','note'],w);if(!PN.includes(o.picture))throw new Error(`${w}picture: "${o.picture}" is not in "pictures"`);if(o.blend&&!(o.blend in BLEND))throw new Error(`${w}blend: use one of ${Object.keys(BLEND).join(', ')}`);const from=sec(o.from??0,w+'from'),to=sec(o.to??end,w+'to');if(!(to>from))throw new Error(`${w}to: it must come after "from"`);return{...o,w,from,to,in:num(o.in,0,10,w+'in',0),out:num(o.out,0,10,w+'out',0),blend:BLEND[o.blend??'normal'],layer:PN.indexOf(o.picture)+1}})
  // ---- the ground, the way the points lie on it, the marks they become
  const finish=finishPass(d.finish,PN,env.text?.light)
  const grounds=[],lum=c=>c[0]*.2126+c[1]*.7152+c[2]*.0722;function groundOf(g,w){w+='background';if(g===undefined||g===null)g='#000000';if(typeof g==='string')g=backgrounds[g]?{name:g}:{color:g};known(g,['color','gradient','angle','picture','dim','name','set','colors'],w+'.');if(g.gradient){if(!Array.isArray(g.gradient)||g.gradient.length<2||g.gradient.length>4)throw new Error(`${w}.gradient: from 2 to 4 colours`);return{kind:1,angle:g.angle??0,colors:g.gradient.map(c=>hex(c,w)),set:[],w}}
    if(g.picture!==undefined){if(!PN.includes(g.picture))throw new Error(`${w}.picture: "${g.picture}" is not in "pictures"`);return{kind:2,angle:g.dim??0,layer:PN.indexOf(g.picture)+1,colors:[hex(g.color??'#000000',w)],set:[],w}}if(g.name){const B=backgrounds[g.name];if(!B)throw new Error(`${w}: "${g.name}" does not exist (there are: ${Object.keys(backgrounds).join(', ')})`);known(g.set,Object.keys(B.set),w+'.set.');let k=grounds.indexOf(g.name);if(k<0)k=grounds.push(g.name)-1;return{kind:10+k,angle:0,colors:B.colors.map((c,i)=>hex(g.colors?.[i]??c,w+'.colors')),set:Object.entries(B.set).map(([n,v])=>[n,g.set?.[n]??v[0]]),w}}return{kind:0,angle:0,colors:[hex(g.color,w)],set:[],w}}
  const lightOf=g=>{if(!g)return 0;if(typeof g==='string')g=backgrounds[g]?{name:g}:{color:g};if(g.picture)return 0;const B=backgrounds[g.name],l=(g.colors||g.gradient||B?.colors||[g.color]);return B&&!g.colors?(B.paper?1:0):lum(hex(l[0],'background'))}
  const modeOf=(m,g,w)=>{m??='auto';if(m==='auto')return lightOf(g)>.35?1:0;const k=MODES.indexOf(m);if(k<0)throw new Error(`${w}mode: use one of auto, ${MODES.join(', ')}`);return k}
  known(d.marks,MKEYS,'marks.');const cell=[].concat(d.marks?.cell??[8,12]).map((v,i)=>Math.round(num(v,3,120,'marks.cell',10)));if(cell.length===1)cell.push(cell[0]);const sets=[],marksOf=(m,w)=>{known(m,MKEYS,w+'marks.');if(m?.cell)throw new Error(`${w}marks.cell: the size of the cell is one for the whole video, write it in the top "marks"`);const q={...d.marks,...m},shape=q.shape??'pixel',px=shape==='pixel';if(q.by&&!(q.by in BY))throw new Error(`${w}marks.by: use one of ${Object.keys(BY).join(', ')}`);let k=-1;if(!px){const key=JSON.stringify([shape,q.text,q.font,q.by]);k=sets.findIndex(s=>s.key===key);if(k<0)k=sets.push({key,shape,text:q.text,font:q.font,by:q.by,where:w})-1}
    return{set:k,by:BY[q.by??(shape==='text'?'order':'light')],v:Object.fromEntries(Object.entries(MARKS).map(([n,x])=>[n,q[n]??x])),w}}
  if(!Array.isArray(d.acts)||!d.acts.length)throw new Error('acts: at least one act is needed');if(live){for(const n of Object.keys(backgrounds))groundOf(n,'live.');for(const n of SHAPES)if(!['pixel','text'].includes(n))marksOf({shape:n,text:undefined,font:undefined,by:undefined},'live.')}
  // Keep the sampled poses once in the saved film, independent of shot count.
  const rigidCache=new WeakMap()
  if(d.rigidTracks!==undefined&&(!Array.isArray(d.rigidTracks)||d.rigidTracks.length>32))
    throw Error('rigidTracks: expected up to 32 tracks')
  const resolveMotion=(motion,where)=>{
    if(!Array.isArray(motion))return compileParticleMotion(motion,where)
    const resolved=motion.map(j=>{
      if(typeof j?.rigid!=='number')return j
      const track=d.rigidTracks?.[j.rigid]
      if(!Number.isInteger(j.rigid)||!track)throw Error(where+': missing rigid track '+j.rigid)
      return {...j,rigid:track}
    })
    return compileParticleMotion(resolved,where,rigidCache)
  }
  const resolveFace=makeCast(d.faces,mu,timing)
  const readAct=(a,i)=>{if(live&&a.macro!==undefined)throw Error('macro requires a finite offline shot');if(live&&a.slowMotion!==undefined)throw Error('slowMotion requires a finite offline shot');const w=`acts[${i}].`;known(a,ACT,w);const ls=(Array.isArray(a.world)?a.world:[{name:a.world??(a.picture?'photo':undefined),set:a.picture!==undefined?{...a.set,picture:a.picture}:a.set}]).map(l=>typeof l==='string'?{name:l}:l);if(ls.length>LAYERS)throw new Error(`${w}world: at most ${LAYERS} worlds together`);let left=1,none=0;for(const l of ls){known(l,['name','share','set'],w+'world.');if(!book[l.name])throw new Error(`${w}world: "${l.name}" does not exist (there are: ${Object.keys(book).join(', ')})`);if(l.share===undefined)none++;else left-=num(l.share,.005,1,w+'share')}if(left<-1e-6||none&&left<=0)throw new Error(`${w}world: the shares add up to more than 1`);const layers=ls.map(l=>{const B=book[l.name],pn=Object.keys(B.set||{});if(pn.length>(B.name==='model'?60:64))throw new Error(`worlds.${l.name}: at most ${(B.name==='model'?60:64)} numbers`);const st={...l.set},given={};for(const k of B.takes||[])if(k in st){given[k]=st[k];delete st[k]}if(B.name==='avatar'){
      if(!d.photo)throw new Error(w+'avatar needs a top-level photo')
      if(given.face===undefined)given.face={}
      resolveFace(given,w)
    }
    if(B.name==='model' && given.face!==undefined){
      resolveFace(given,w)
      st.spin??=0
    }
    if(given.picture!==undefined&&!PN.includes(given.picture))throw new Error(`${w}picture: "${given.picture}" is not in "pictures" (there are: ${PN.join(', ')||'none'})`);for(const k of Object.keys(st))if(!pn.includes(k)&&!(k in COMMON))throw new Error(`${w}set.${k}: "${l.name}" does not have it (it has: ${[...(B.takes||[]),...pn].join(', ')}; all worlds have: ${Object.keys(COMMON).join(', ')})`);if(given.elastic!==undefined&&live)throw Error('set.elastic needs an offline timeline')
    const wetSource=given.wetSource===undefined?null:compileWetSource(given.wetSource)
    const contactWet=given.contactWet===undefined?null:compileContactWet(given.contactWet)
    if(contactWet){
      if(wetSource)throw Error(w+'set.contactWet and set.wetSource use the same layer slot')
      if(given.heatSource?.phaseChange||given.heatSource?.vapor>0)
        throw Error(w+'set.contactWet cannot supply phaseChange or vapor')
      st.wet??=1
    }
    if(given.coating!==undefined&&!['macro','natural'].includes(given.coating))
      throw Error(w+'set.coating must be macro or natural')
    const assembly=given.assembly===undefined?null:compileAssembly(given.assembly)
    const heatSource=given.heatSource===undefined?null:compileHeatSource(given.heatSource,st)
    return{B,given,wetSource,contactWet,assembly,heatSource,elastic:given.elastic===undefined?null:elasticSpec(given.elastic),motion:given.motion===undefined?null:resolveMotion(given.motion,w+'set.motion'),faceName:typeof l.set?.face==='string'?l.set.face:undefined,share:l.share??left/none,set:Object.fromEntries(pn.map(k=>[k,st[k]??B.set[k][0]])),com:{...COMMON,...B.common,...Object.fromEntries(Object.keys(COMMON).filter(k=>k in st && !(B.name==='model' && k==='light')).map(k=>[k,st[k]]))}}})
    checkRippleLinks(layers,w)
    checkRunoff(layers,w)
    linkJetImpact(layers,w)
    linkFlameHeat(layers,w,live)
    for(const l of layers)if(l.given.snowSettle!==undefined)l.snowMap=checkSnowSettle(l,w)
    const rainRelief=checkRelief(layers,w)
    if(rainRelief){
      if(rainRelief.coat&&layers[rainRelief.model].contactWet)throw Error(w+'set.contactWet needs rain.relief.coat:false')
      layers[rainRelief.model].rainMap=rainRelief
      layers[rainRelief.rain].rainMapOf=rainRelief.model
    }
    for(const layer of layers)if(layer.given.heatSource?.vapor>0)checkVapor(layer,w)
    for(const layer of layers)if(layer.given.wetFlow!==undefined){
      if(layer.given.wetFlow!=='gravity')throw Error(w+'set.wetFlow must be gravity')
      staticReceiver(layer,reason=>{throw Error(w+'set.wetFlow: '+reason)})
    }
    const from=i?sec(a.from,w+'from'):0,tr=a.travel||{};known(tr,['seconds','wave','spread','swirl','flow','threads','path','x','y','z','cut','before'],w+'travel.');known(a.camera,Object.keys(CAM),w+'camera.');known(a.light,Object.keys(LIGHT),w+'light.');known(a.colors,['main','second','ink'],w+'colors.');if(tr.path&&!PATHS.includes(tr.path))throw new Error(`${w}travel.path: use one of ${PATHS.join(', ')}`);if(tr.wave&&!(tr.wave in WAVES))throw new Error(`${w}travel.wave: use one of ${Object.keys(WAVES).join(', ')}`);const lead=layers[0].B,still=layers.length===1&&lead.name==='photo',base=still&&!layers[0].given.picture;return{i,w,from,layers,...(a.macro!==undefined?{macro:a.macro}:{}),rainRelief,still,base,ground:groundOf(a.background??d.background,w),mode:modeOf(a.mode??d.mode,a.background??d.background,w),marks:marksOf(a.marks,w),ink:hex(a.colors?.ink??d.colors?.ink??(lightOf(a.background??d.background)>.35?'#101012':'#f2efe8'),w+'colors.ink'),moved:still&&(Object.entries(layers[0].set).some(([k,v])=>v!==0&&k!=='resonance'&&!fixedResonanceKeys.has(k))||!!a.camera||Object.entries(COMMON).some(([k,v])=>layers[0].com[k]!==v)),cam:{...CAM,...lead.camera,...a.camera},light:{...LIGHT,...(still?STILL:{}),...lead.light,...a.light},col:{main:hex(a.colors?.main??d.colors?.main??'#8fb4ff',w+'colors.main'),second:hex(a.colors?.second??d.colors?.second??a.colors?.main??d.colors?.main??'#8fb4ff',w+'colors.second')},tr:{seconds:num(tr.seconds,0,30,w+'travel.seconds',2.5),wave:WAVES[tr.wave??'center'],spread:num(tr.spread,0,.95,w+'travel.spread',.45),swirl:tr.swirl??.6,flow:tr.flow??1,path:PATHS.indexOf(tr.path??PATHS[(i-1+PATHS.length)%PATHS.length]),threads:num(tr.threads,0,1,w+'travel.threads',.94),x:tr.x??0,y:tr.y??0,z:tr.z??0,cut:!!tr.cut,before:num(tr.before,0,1,w+'travel.before',.5)}}};const S=d.acts.map(readAct)
  const verifyMacro=planMacros(S,W,H)
  let capacity=live?MAX_JOINTS:0,tailRows=live?9:0
  for(const a of S)for(const l of a.layers){
    capacity=max(capacity,l.motion?.slots??l.motion?.length??0)
    tailRows=max(tailRows,(l.contactWet?3:l.wetSource?.length??0)+(l.assembly?1:0)+(l.heatSource?3:0))
  }
  const uniformRows=motionRows(capacity,tailRows,S.some(a=>a.layers.some(l=>l.given.coating==='macro'||l.given.wetFlow==='gravity')))
  // One named mask across a camera/style change: keep its skin intact unless directed otherwise.
  for(let i=1;i<S.length;i++){
    const a=S[i-1].layers,b=S[i].layers
    if(a.length!==1 || b.length!==1 || !a[0].given.face || a[0].given.face!==b[0].given.face)continue
    for(const k of ['spread','threads','swirl','flow'])if(d.acts[i].travel?.[k]===undefined)S[i].tr[k]=0
  }
  // a travel straddles the moment of the change: "before" says how much of it comes earlier (0.5 = the middle falls on the beat)
  const arrange=()=>{S.forEach((a,i)=>{a.to=i<S.length-1?S[i+1].from:end;if(!(a.to>a.from))throw new Error(`${a.w}from: acts must start one after the other, inside the video`);const T=a.tr;a.a0=i&&!T.cut?a.from-T.seconds*T.before:a.from;a.a1=i&&!T.cut?a.a0+T.seconds:a.from;a.lead=max(0,a.from-a.a0)+.1});S.forEach((a,i)=>{const n=S[i+1];a.out=n?max(0,n.a1-n.from)+.1:.1;if(n&&n.a0<a.a1-1e-6)throw new Error(`${n.w}travel: it starts before the previous travel has ended (shorter "seconds")`);if(a.a1>end)throw new Error(`${a.w}travel: it ends after the video`)})};arrange()
  for(const a of S)if(d.acts[a.i].cue!==undefined){
    if(live)throw Error(a.w+'cue requires an offline score')
    try{a.cue=planCue({from:a.from,to:a.to,fps,start:t0,hits:timing.hits,signals:tables,framePeaks,cue:d.acts[a.i].cue})}
    catch(e){throw Error(a.w+e.message)}
  }
  for(const a of S)if(d.acts[a.i].slowMotion!==undefined){
    if(live)throw Error(a.w+'slowMotion requires a finite offline shot')
    try{a.slowMotion=planSlowMotion(d.acts[a.i].slowMotion,a,fps)}
    catch(e){throw Error(a.w+e.message)}
  }
  if(!live){
    linkRigSequences(S)
    linkFlameSequences(S)
    for(const a of S)for(const l of a.layers){
      if(l.motion?.kind==='walk'&&typeof l.motion.phase==='object')
        l.walk=walkTiming(l.motion.phase,(l.sequence??a).from,off,bs)
    }
    for(const a of S)if(a.rigJoin||a.heatJoin){
      for(const k of ['spread','threads','swirl','flow'])if(d.acts[a.i].travel?.[k]===undefined)a.tr[k]=0
    }
  }
  const cuts=live?[]:S.filter(a=>a.i&&(a.tr.cut||!a.tr.seconds)).map(a=>a.from),TI=(d.titles||[]).map((q,i)=>{const w=`titles[${i}].`;known(q,['text','from','to','in','out','x','y','width','maxSize','font','color','white','dark'],w);const from=sec(q.from,w+'from'),to=sec(q.to??end,w+'to');if(to-from<1)throw new Error(w+'to: a title needs at least one second');return{...q,from,to,in:num(q.in,.1,10,w+'in',min(2,(to-from)/3)),out:num(q.out,.1,10,w+'out',min(2.2,(to-from)/3))}});for(let i=1;i<TI.length;i++)if(TI[i].from<TI[i-1].to)throw new Error(`titles[${i}].from: only one title at a time`)
  const used=live?Object.values(book):[...new Set(S.flatMap(a=>a.layers.map(l=>l.B)))],words=wordDots(TI,min(W,H*.8),env.canvas),U=min(W,H)/1080
  let partData=null
  if(d.partMap!==undefined){
   if(typeof d.photo!=='string'||typeof d.partMap!=='string'||!/^assets\/[a-zA-Z0-9][\w-]{0,60}\.parts\.json$/.test(d.partMap))throw Error('partMap: use assets/name.parts.json with a photo')
   partData=await env.json(d.partMap)
   if(partData?.source!==d.photo)throw Error('partMap: wrong source image')
   if(plan)rasterParts(partData,W,H)
  }
  // $name in a world is one of its numbers
  // A fixed timeline can omit optional branches absent from every use
  // of a world. Live input keeps the general program for future acts.
  const slow=S.some(a=>a.slowMotion?.enabled)
  const clockShader=slow?slowShader(live?0:planWorldHistory(S)):regularWGSL
  const relief=S.some(a=>a.rainRelief?.coat)
  const shaderFor=(B,list)=>motion?.[0]&&B.motionWGSL?B.motionWGSL
    :live&&B.liveWithRain&&list.includes(library.rain)?B.liveWithRain()
    :!live&&typeof B.shaderFor==='function'
    ?B.shaderFor(S.flatMap(a=>a.layers.filter(l=>l.B===B).map(l=>({...l.given,...l.set}))),{slow,relief})
    :B.wgsl
  const early=live?used.filter(B=>['presence','drawing'].includes(B.name)||S.some(a=>a.layers.some(l=>l.B===B))):used,codeOf=list=>compileMotion(partData,W,H)+clockShader+orderShader+(list.some(B=>B.depthLight)?depthLightWGSL+'\n':'')+list.map(B=>{const n=Object.keys(B.set||{});return shaderFor(B,list).replace(/\$([A-Za-z]\w*)/g,(_,k)=>{const j=parameterSlot(n.indexOf(k),B);if(j<0)throw new Error(`world "${B.name}": $${k} is not in "set"`);return`p(${shaderRow(j,B)}).${'xyzw'[j&3]}`})}).join('\n')+`\nfn mondo(n:u32,i:u32,P:u32)->R{switch n{${list.map(B=>`case ${used.indexOf(B)}u:{return w_${B.name}(i,P);}`).join('')}default:{return w_${list[0].name}(i,P);}}}`,code=codeOf(early)
  let signs=null;const terra=grounds.length?`fn terra(n:i32,q:vec2f,P:u32,t:f32)->vec3f{switch n{${grounds.map((g,k)=>`case ${10+k}:{${backgrounds[g].wgsl.replace(/\$([A-Za-z]\w*)/g,(_,n)=>{const j=Object.keys(backgrounds[g].set).indexOf(n);if(j<0)throw new Error(`background "${g}": $${n}`);return`p(P+${1+(j>>2)}u).${'xyzw'[j&3]}`})}}`).join('')}default:{return c(P,0);}}}`:''
  const place=new Map(),readLayer=l=>(l.B.data||l.B.free)?.({set:{...l.set,...l.given},rainMap:l.rainMap,snowMap:l.snowMap,hits,sections,seed:1,from:l.act.from,to:l.act.to,act:l.act,W,H,U,sec,canvas:env.canvas,Path:env.Path,build:env.build});for(const a of S)for(const l of a.layers)l.act=a
  const bustTools=d.bust===undefined?null:await import('./portrait-pass.js')
  if(bustTools){
    bustTools.checkBust(d.bust)
    if(!partData||live||W*5!==H*4)throw Error('bust needs an offline 4:5 portrait with partMap')
  }
  const G2=env.canvas&&sets.length?glyphs(sets,env.canvas,env.Path):null;for(const k of PN)await env.check?.(k,d.pictures[k],{W,H,fps})
  const feed=async l=>{
    const data=await readLayer(l)
    verifyMacro(l,data)
    return data
  }
  if(plan){for(const a of S){sheet(a.from+.01);sheet((a.from+a.to)/2);sheet(a.to-.01)}for(const a of S)for(const l of a.layers)if(['drawing','avatar'].includes(l.B.name))await feed(l);return{plan:true,W,H,fps,end,frames,...(occlusion?{occlusion}:{}),acts:S,sections,signals,sec,worlds:used.map(b=>b.name),pictures:PN}}
  const windowPlan=modelWindow(S,env.build?.countOf,live?Infinity:env.modelThreshold)
  const FREE=[];let nf=0;const room=live?1<<21:0
  // The skin is static data. Reuse it even when a different track drives the same rig.
  const skins=new Map()
  for(const a of S)for(const l of a.layers){
    if(windowPlan.stream&&l.B.name==='model')continue
    const key=l.B.name==='model'?skinKey(l.given,l.rainMap,l.snowMap):null
    if(key && skins.has(key)){place.set(l,skins.get(key));continue}
    const b=await feed(l);if(!b)continue
    place.set(l,[nf/4,b.length/4])
    if(key)skins.set(key,place.get(l))
    // Default WebGPU storage binding limit. Fail before copying all packs twice.
    if(nf+b.length>33554432)throw Error('World data exceeds 128 MiB. Reduce set.count or reuse the same scene, target and sample count across acts.')
    FREE.push(b);nf+=b.length
  }
  const field=elasticWindow(S,hits,tables,t0),fieldBase=nf/4
  if(field)nf+=field.rows*4
  const windowStart=nf/4
  if(windowPlan.stream)nf+=windowPlan.bytes/4
  if(nf*4>storageLimit)throw Error('Adjacent acts exceed 128 MiB of world data. Reduce set.count or use a cut.')
  sound=new Float32Array(NT*(NB+4+5))
  if(mu.voice||mu.file){
    const v=await env.sound?.(mu.voice||mu.file,t0,NT)
    if(v)sound.set(v)
  }
  for(let i=0;i<NT;i++){
    const t=i/60,o=NT*(NB+4),e=tables.energy?table('energy',t):loud(t)
    const tracks=[hits.kick?tail(hits.kick,t,.16):0,tables.bass?table('bass',t):e,
      tables.harmony?table('harmony',t):e,tables.effects?table('effects',t):e,
      hits.snare?tail(hits.snare,t,.14):0]
    for(let k=0;k<5;k++){
      const raw=routes?.[k]?table(routes[k],t):tracks[k]
      sound[o+k*NT+i]=motion?.[k]?motion[k](i,raw):raw
    }
  }
  // Reserve the shared storage by byte count. Upload only real data,
  // without cloning every static pack or sending zeros over the window.
  const ph=await readPhoto(d,env,W,H,partData),free=4*max(8,nf,room*4)
  if(TI.length)writers(ph.G,min(W*H*.2,4*max(...words.info.map(q=>q.n))));signs=G2?sheetOf(G2.sets,G2.all):null;const color=ph.color||live||PN.length>0||sets.length>0||S.some(a=>a.mode!==0||a.layers.some(l=>l.B.color||l.B.depthLight&&l.B.custom||l.B.name==='photo'&&l.set.sculpt!==0)),chip=await env.device(),E=await pointEngine({uniformRows,occlusion,dev:chip.dev,errors:chip.errors,W,H,NT,live,color,points:ph.G,free,sound,list:words.list.length||live?(live?Uint32Array.from({length:200000},(_,i)=>words.list[i]||0):words.list):new Uint32Array(4),code,ground:terra,cell,signs,pics:PN.length,text:finish?{...env.text,light:finish.light}:env.text,canvas:env.canvas,screen:env.screen})
  let atRow=0
  for(const block of FREE){
    if(block.length)E.writeFree(atRow,block instanceof Float32Array?block:Float32Array.from(block))
    atRow+=block.length/4
  }
  FREE.length=0
  const portrait=d.bust?await bustTools.bustPass(chip.dev,W,H,rasterParts(partData,W,H),d.bust):null
  // the pictures of this moment go to the chip only when they are needed
  const signalsAt=t=>{const b=(t-off)/bs;return{t,beat:b,bar:b/per,section:sections.find(s=>t>=s.from&&t<s.to)?.name??null,...Object.fromEntries(signals.map(k=>[k,sig(k,t)]))}},open=new Map(),shown=new Map();async function pictures(t,need){for(const k of need){const n=PN[k-1];let q=open.get(n);if(!q){q=await env.picture(n,d.pictures[n],{W,H,fps,seconds:end,signalsAt});open.set(n,q)}const at=q.still?0:t;if(shown.get(n)===at)continue;const o=await q.frame(t);if(o)E.picture(k-1,o);shown.set(n,at)}}
  const needs=(p,t)=>{const l=new Set();finish?.need(l,t);for(const [P,g] of [[34,31],[44,31],[54,31],[64,33],[74,33],[84,33]])if(used[p[g][(P-(g===31?34:64))/10]]?.takes?.includes('picture')&&p[P][2]>0&&(g===31||p[28][2]>0))l.add(p[P][2]);for(const P of [96,104])if(p[P][0]===2&&(P===96||p[14][0]>0))l.add(p[P][3]);for(let k=112;k<116;k++)if(p[k][0]>0)l.add(p[k][1]);return l},options=p=>({marks:!!signs&&(p[8][1]>0||p[11][1]>0),cover:p[14][1]<.5})
  // ---- the sheet of one moment
  function locationOf(l,A){
    if(l.rainMapOf===undefined)return place.get(l)
    const slot=place.get(A.layers[l.rainMapOf])
    if(!slot)return null // A plan has no resident vertex buffer.
    const rows=A.rainRelief.rows
    return [slot[0]+slot[1]-rows,rows]
  }
  function layerRows(p,at,A,T,calm,here,stats,shutterTime=T){A.layers.forEach((l,k)=>{const P=at+k*10,m=locationOf(l,A)||[l.given.picture!==undefined?PN.indexOf(l.given.picture)+1:0,0],c=Object.fromEntries(Object.entries(l.com).map(([n,v])=>[n,val(v,A,T,`${A.w}set.${n}`)]));p[P]=[T-A.from,A.cue?A.cue.progress(T):cl((T-A.from)/(A.to-A.from)),...m];p[P+1]=[c.light,c.scale,k+A.i*7,l.share];p[P+2]=[c.x,c.y,c.z,c.pure];p[P+3]=[c.turn*rad,c.tilt*rad,c.roll*rad,c.tint];
    // Only the simulation clock follows the slow passage. Control, camera,
    // intensity and event times remain on the actual video timeline.
    // A zero row keeps rv_score_time on its raw path for a custom clock.
    if(A.scoreHistory){
      const {clock,rows}=A.scoreHistory
      p[sheetRow(60,l.B,P)]=clock
      for(let j=0;j<rows.length;j++)p[sheetRow(52-4*j,l.B,P)]=rows[j]
    }else if(l.timeKey&&!l.rawScoreTime)p[sheetRow(60,l.B,P)]=A.slowMotion.uniform
    if(l.phaseRate)p[sheetRow(56,l.B,P)][0]=l.phaseRate
    if(l.jetImpact)p[P+82]=l.jetImpact.row.slice()
    const v=Object.entries(l.set).map(([n,x])=>{
      const clock=l.timeKey===n
      const time=clock?A.slowMotion.absolute(T):T
      const w=`${A.w}set.${n}`
      const number=clock&&x?.speed!==undefined?slowRate(x,A,time,w):val(x,A,time,w)
      return number*(calm<1&&l.B.calm&&!(l.B.name==='photo'&&fixedResonanceKeys.has(n))?calm:1)
    })
    for(let j=0;j<v.length;j++){
      const slot=parameterSlot(j,l.B)
      p[sheetRow(slot,l.B,P)][slot&3]=v[j]
    }
    const pose=l.B.sheet?.(p,Object.fromEntries(Object.keys(l.set).map((n,j)=>[n,v[j]])),{T,A,com:c,calm,U,here,P,given:l.given})
    if(shutterTime!==T && l.set.clock==='T' &&
       (l.B.name==='rain'||(l.B.name==='ripples' && l.set.rainLink!==0))){
      const j=Object.keys(l.set).indexOf('clock')
      p[sheetRow(j,l.B,P)][j&3]=shutterTime
    }
    if(l.motion){
      if(l.motion.physical&&live)throw Error('motion_rig: simulated fibers and rigid poses require an offline score for repeatable seeking')
      if(l.sequence===undefined&&l.given.motion.clock==='sequence'&&live)throw Error('motion_rig: sequence clock requires an offline score')
      const seq=l.sequence,span=seq??A
      const time=seq&&seq.first<A.i?shutterTime:T
      const clock=l.motion.physical?{time:time-span.from,from:span.from,duration:span.to-span.from,tail:span.out,tables,songStart:t0,plan,hits:hits.kick,
        measure:stats?metrics=>(stats.fibers??=[]).push({act:A.i,layer:k,...metrics}):undefined,
        progress:t=>seq?seq.progress(span.from+t):A.cue?A.cue.progress(A.from+t):cl(t/(A.to-A.from)),
        kick:t=>sig('kick',span.from+t)}:undefined
      // A compound gesture such as smooth(.2,.8,p) must use the same
      // sequence time as a bare p. Camera and lighting retain shot time.
      // A stable object also preserves integrated-speed tables during seeks.
      const gesture=seq&&(l.motion.kind==='walk'||l.motion.stringClock==='sequence')?
        (seq.gesture??={from:seq.from,to:seq.to,cue:{progress:seq.progress}}):A
      writeParticleMotion(p,P,l.motion,(value,where)=>{
        if(l.motion.kind==='walk'&&typeof value==='object'){
          if(!l.walk)throw Error('figure: finite steps require an offline score')
          return walkPhase(l.walk,time)
        }
        return seq&&value==='p'?seq.progress(time):val(value,gesture,time,where)
      },clock,true)
    }
    const detail=l.given.coating==='macro'
    const gravity=l.given.wetFlow==='gravity'
    const heat=l.flameHeat?writeFlameHeat(l.flameHeat,p,at,A,l.flameHeat.clock==='sequence'?shutterTime:T,fps,val,plan):l.heatSource
    const wet=l.contactWet?contactWetRows(l.contactWet,shutterTime):l.wetSource
    if(wet||l.assembly||heat||detail||gravity)
      writeMaterialRows(p,P,wet,l.assembly,l.motion?.slots??l.motion?.length??0,heat,detail,gravity)
    if(stats && pose && ['model','avatar'].includes(l.B.name)){
      const channels=Object.fromEntries(Object.entries(pose).map(([k,x])=>[k,+x.toFixed(3)]).filter(([,x])=>x!==0))
      ;(stats.faces??=[]).push({act:A.i,layer:k,name:l.faceName,channels})
    }
  })}
  function camOf(A,T,calm,p){const c={};for(const k in CAM){const v=val(A.cam[k],A,T,`${A.w}camera.${k}`);c[k]=calm<1?mix(CAM[k],v,calm):v}if(A.macro)Object.assign(c,projectMacro(A.macro,p));const a=c.turn*rad,b=c.tilt*rad;return{look:[c.x,c.y,c.z],a,b,D:c.distance,F:c.lens,rl:c.roll*rad,shake:c.shake,blur:c.blur,focus:c.focus,air:max(0,c.air),depthTint:max(-1,min(1,c.depthTint))}}
  function groundRows(p,P,A,T){const g=A.ground;p[P]=[g.kind,typeof g.angle==='number'?g.angle:val(g.angle,A,T,g.w),g.colors.length,g.layer||0];g.set.forEach(([n,v],j)=>{p[P+1+(j>>2)][j&3]=val(v,A,T,`${g.w}.set.${n}`)});for(let k=0;k<4;k++)p[P+3+k]=[...(g.colors[min(k,g.colors.length-1)]).map(v=>toSrgb(v)),0]}
  function markRows(p,P,A,T,calm){const m=A.marks,one=signs&&m.set>=0?signs.at[m.set]:[0,0],px=m.set<0,few=px||one[1]<3,ink=A.mode===1,v=(k,q)=>m.v[k]===null?q:val(m.v[k],A,T,`${m.w}marks.${k}`);p[P]=[v('pixels',px?1:0),v('size'),v('bySize',few&&m.by===0?1:0),v('byColor',A.mode===0?1:0)];p[P+1]=[v('turn')*rad,v('follow'),v('vary'),v('change')];p[P+2]=[...one,m.by,v('paint',ink?0:1)];return v('gain')}
  function pair(T,i){const A=S[i],n=S[i+1],B=n&&!n.tr.cut&&n.tr.seconds>0&&T>n.a0?n:null,late=!B&&i&&!A.tr.cut&&A.tr.seconds>0&&T<A.a1?A:null;return late?[S[i-1],A]:[A,B]}
  function sheet(T,I,stats,active=pair(T,I??actAt(T))){
    const p=Array.from({length:uniformRows},()=>[0,0,0,0])
    const [X,Y]=active,q=Y?cl((T-Y.a0)/(Y.a1-Y.a0)):0,Z=S[S.length-1]
    // Do not sample incoming formulas before their first valid time.
    const incoming=Y?max(T,Y.a0):T
    // where the video opens or closes on the photograph everything calms down until the frame is the photograph itself
    const grain=(a,c)=>a.still?(a.moved?c:0):1,calm=a=>!a.base||live?1:min(a.i===0?sm((T-.02)/.6):1,a===Z?1-sm((T-(end-hold-1.4))/1.4):1),cx=calm(X),cy=Y?calm(Y):1;p[0]=[T,T-off,d.staticGrain||X.layers.some(l=>l.given.face)||Y?.layers.some(l=>l.given.face)?1:0,0];p[1]=[0,0,0,0];layerRows(p,34,X,T,cx,Y?1-ss(q):1,stats);const share=a=>{
      if(balanced)return layerQuotas(a.layers,W*H)
      let c=0
      return a.layers.map(l=>c+=l.share)
    },sx=share(X),sy=Y?share(Y):balanced?[W*H,W*H]:[1,1];const id=a=>[0,1,2,0].map(k=>used.indexOf(a.layers[k]?.B??a.layers[0].B));p[31]=id(X);p[33]=id(Y||X)
    // Keep references on their own side of a transition. The final
    // component of each world-ID row is unused by the three layer slots.
    if(X.rainRelief?.coat)p[31][3]=-34-10*X.rainRelief.rain
    if(Y?.rainRelief?.coat)p[33][3]=-64-10*Y.rainRelief.rain
    p[32]=balanced?[...sx,...sy]:[sx[1]!==undefined?sx[0]:2,sx[2]!==undefined?sx[1]:2,sy[1]!==undefined?sy[0]:2,sy[2]!==undefined?sy[1]:2];if(Y){layerRows(p,64,Y,incoming,cy,ss(q),stats,T);const v=Y.tr;p[29]=[v.spread,v.threads,val(v.swirl,Y,incoming,Y.w+'travel.swirl'),val(v.flow,Y,incoming,Y.w+'travel.flow')];p[30]=[v.x,v.y,v.z,v.wave]}p[28]=[Y?Y.tr.path:0,0,q,Y?Y.i:0]
    const u=ss(q),a=camOf(X,T,cx,p),b=Y?camOf(Y,incoming,cy,p):a,g=k=>mix(a[k],b[k],u),an=g('a'),el=g('b'),look=a.look.map((v,k)=>mix(v,b.look[k],u)),D=g('D'),F=g('F')*U,rl=g('rl'),s=g('shake'),dir=[sin(an)*cos(el),sin(el),cos(an)*cos(el)],ro=look.map((v,k)=>v+dir[k]*D);let f=dir.map(v=>-v),r=[cos(an),0,-sin(an)],up=[-sin(an)*sin(el),cos(el),-cos(an)*sin(el)];const c=cos(rl),e=sin(rl),r2=r.map((v,k)=>v*c+up[k]*e),u2=up.map((v,k)=>v*c-r[k]*e);if(s){f=f.map((v,k)=>v+s*(r2[k]*.006*sin(T*83)+u2[k]*.007*sin(T*97+1)));const l=hypot(...f);f=f.map(v=>v/l)}p[2]=[...ro,F];p[3]=[...r2,g('blur')];p[4]=[...u2,g('focus')];p[5]=[...f,Y?max(grain(X,cx)*(1-u)+grain(Y,cy)*u,min(1,7*min(q,1-q))):grain(X,cx)]
    const li=(A,k,c)=>{const v=val(A.light[k],A,A===Y?incoming:T,`${A.w}light.${k}`);return A.still?mix(STILL[k],v,c):v},L=['tone','glow','whiteGlow','exposure'].map(k=>Y?mix(li(X,k,cx),li(Y,k,cy),u):li(X,k,cx));p[26]=L;
    // Row 1.x controls highlight compression in the final additive pass.
    // Row 1.z disables model jitter only for the measured first layer.
    if(X.macro)writeMacroFrame(X,p)
    p[1][0]=cl(Y?mix(li(X,'shoulder',cx),li(Y,'shoulder',cy),u):li(X,'shoulder',cx))
    p[1][1]=cl(Y?mix(li(X,'pointShoulder',cx),li(Y,'pointShoulder',cy),u):li(X,'pointShoulder',cx))
    const co=k=>X.col[k].map((v,j)=>Y?mix(v,Y.col[k][j],u):v);const srgb=v=>v<=0?0:min(1,v**(1/2.2));p[27]=[...co('main').map(srgb),0];p[25]=[...co('second').map(srgb),0]
    const u0=Y?u:0,mo=a=>MODES.map((_,k)=>a.mode===k?1:0),m0=mo(X),m1=mo(Y||X);p[14]=[u0,...m0.map((v,k)=>mix(v,m1[k],u0))];p[18]=[...X.ink.map((v,k)=>srgb(Y?mix(v,Y.ink[k],u):v)),0];groundRows(p,96,X,T);groundRows(p,104,Y||X,incoming);p[13]=[markRows(p,6,X,T),markRows(p,9,Y||X,incoming),g('air'),g('depthTint')];{let k=112;for(const o of over){if(T<o.from||T>=o.to||k>115)continue;const e=min(o.in?cl((T-o.from)/o.in):1,o.out?cl((o.to-T)/o.out):1);p[k++]=[e*val(o.opacity??1,X,T,o.w+'opacity'),o.layer,o.blend,0]}}
    if(finish)finish.rows(p,T,sig)
    for(let k=0;k<TI.length;k++){const q=TI[k];if(T<=q.from||T>=q.to)continue;const m=words.info[k],e=T<q.to-q.out?cl((T-q.from)/q.in):1-cl((T-(q.to-q.out))/q.out);p[23]=[e,(q.x??.5)*W,(q.y??.5)*H,1];p[24]=[m.off,m.n,q.color??.25,q.white??1];p[22]=[m.w/2,m.h/2,q.dark??.85,0]}return p}
  function actAt(T){let i=0;while(i<S.length-1&&T>=S[i+1].from-1e-6)i++;return i}
  const FIXED=[8,11,14,18,24,25,26,27,31,32,33,96,97,98,99,100,101,102,104,105,106,107,108,109,110,112,113,114,115]
  // The GPU interpolates matching rows by slot. Both shutter samples must
  // use the same pair as the resident models, even when the shutter crosses
  // an edge of a dissolve. Keep the earlier time for camera, rig and light.
  function shutter(t,i,active,stats){
    const pr=max(0,t-exposure/fps)
    // Keep an isolated peak on both samples of its own frame, including
    // transitions whose incoming formulas start later than the shutter.
    if(framePeaks.size)exposureTime=t
    try{
      const a=sheet(t,i,stats,active)
      if(!exposure||cuts.some(x=>pr<x-1e-6&&t>=x-1e-6))return [a,a]
      const b=sheet(pr,i,undefined,active)
      for(const k of FIXED)b[k]=a[k]
      return [b,a]
    }finally{exposureTime=null}
  }
  let drawn=0,spent=0
  async function pixels(t,stats){
    t=max(0,min(end-1e-4,t))
    const s=performance.now(),i=actAt(t),active=pair(t,i)
    if(windowPlan.stream)await windowPlan.ensure(...active,windowStart,place,feed,E.writeFree)
    const [b,a]=shutter(t,i,active,stats)
    if(PN.length)await pictures(t,needs(a,t))
    field?.upload(active,fieldBase,E.writeFree,b,a,stats)
    let o=await E.frame(b,a,options(a))
    if(portrait)o=await portrait.draw(o,t,signalsAt(t))
    drawn++;spent+=performance.now()-s
    return o
  }
  const cv=live?null:env.canvas(W,H),g=cv?.getContext('2d'),im=g?.createImageData(W,H);async function frame(t,{stats}={}){if(stats){delete stats.faces;delete stats.fibers;delete stats.elastic}const o=await pixels(t,stats);im.data.set(o);g.putImageData(im,0,0);if(stats){let m=0,hi=0,lo=0;for(let k=0;k<o.length;k+=16){const v=max(o[k],o[k+1],o[k+2]);m+=v;if(v>250)hi++;if(v<6)lo++}const n=o.length/16;Object.assign(stats,{light:m/n/255,clipped:hi/n,black:lo/n,act:actAt(t)})}return cv}
  // how far a frame is from the photograph: 0 different pixels means it is the photograph
  async function fromPhoto(t){if(!ph.data)return null;const o=await pixels(t);let n=0,m=0;for(let k=0;k<o.length;k+=4){const e=max(Math.abs(o[k]-ph.data[k]),Math.abs(o[k+1]-ph.data[k+1]),Math.abs(o[k+2]-ph.data[k+2]));if(e>1)n++;m=max(m,e)}return{different:n,worst:m}}
  // live: the same stage, but acts arrive while it runs. push(act) starts travelling at once; signal(name,value) replaces a signal; heard(t,row) writes the spectrum of the voice (48 bands, then loudness 0-1)
  // Prewarm shaders for both sides of any ongoing travel and the queue.
  let awake=new Set(early)
  async function wake(l,t){
    if(l.every(B=>awake.has(B)))return
    const k=new Set([...early,...S.filter((a,i)=>i===S.length-1||S[i+1].a1>t-6)
      .flatMap(a=>a.layers.map(l=>l.B)),...l])
    await E.wear(codeOf(used.filter(B=>k.has(B))))
    awake=k
  }
  const pantry=liveCache(room),maxLiveBlock=pantry.maxRows
  const name=l=>JSON.stringify([l.B.name,liveGeometry(l),l.set,l.rainMap,l.snowMap])
  const preparedData=l=>pantry.read(name(l),()=>feed(l))
  async function prepare(acts,t){
    const l=acts.flatMap(a=>{
      const b=readAct({...a,from:a.from??0},S.length)
      for(const q of b.layers)q.act=b
      return b.layers
    })
    await wake(l.map(l=>l.B),t)
    for(const q of l)if(q.B.data)await preparedData(q)
  }
  async function push(a,t){
    const s0=performance.now(),at=t
    await prepare([a],t)
    t+=(performance.now()-s0)/1000
    const b=readAct({...a,from:a.from??0},S.length)
    const i=S.length,z=S[i-1],first=max(t+.03,z.a1+.05,z.from+.1),q=b.tr
    if(a.from!==undefined&&q.before>0&&a.from-first<q.seconds*q.before)
      q.seconds=max(.35,min(q.seconds,(a.from-first)/q.before))
    b.from=max(a.from??0,first+q.seconds*q.before)
    if(b.marks.set>=signs?.at.length)throw Error('live: these marks were not declared at the start')
    if(b.ground.kind>=10+ready)throw Error('live: this ground was not declared at the start')
    b.to=end
    const blocks=[]
    for(const l of b.layers){
      l.act=b
      // An earlier entry may have left the bounded cache during prepare().
      blocks.push(l.B.data?await preparedData(l):await feed(l))
    }
    if(i!==S.length)throw Error('live: simultaneous push, retry in sequence')
    const slots=planLiveRows(S,place,at,free/16,blocks,maxLiveBlock)
    // Keep this commit synchronous. Validate timing before the first write.
    S.push(b)
    try{
      arrange()
      for(const [j,slot] of slots.entries())if(slot)E.writeFree(slot[0],blocks[j])
    }catch(error){
      S.pop()
      arrange()
      throw error
    }
    for(const [j,slot] of slots.entries())if(slot)place.set(b.layers[j],slot)
    return {act:i,from:b.from,seconds:b.tr.seconds}
  }
  const ready=grounds.length,row=new Float32Array(NB);function heard(t,bands,loudness,tracks={}){const i=floor(t*60)%(NT-2);for(let k=0;k<NB;k++)row[k]=bands?.[k]??0;E.writeSound(i*NB,row);const l=new Float32Array(4).fill(loudness);E.writeSound(NT*NB+i*4,l);worldTrackNames.forEach((name,k)=>{
    const raw=tracks[name]||0
    const sample=liveMotion?.[k]?liveMotion[k](floor(t*60),raw):raw
    E.writeSound(NT*(NB+4+k)+i,new Float32Array([sample]))
  })}
  function present(t){
    t=max(0,min(end-1e-4,t))
    const i=actAt(t),[b,a]=shutter(t,i,pair(t,i))
    E.present(b,a,options(a))
  }
  return{videoclip:true,modelMemory:{stream:windowPlan.stream,bytes:windowPlan.bytes,total:windowPlan.totalBytes},W,H,fps,end,frames,frame,pixels,fromPhoto,sheet,color,signalsAt,start:t0,spent:()=>+(spent/max(1,drawn)).toFixed(0),pictures:PN,...(live?{push,prepare:(l,t)=>prepare(l,t),present,heard,signal:(k,v)=>{now[k]=v}}:{signal:sig}),acts:S,cuts,sections,signals,hits,sec,titles:TI,bar:bs*per,beats:per,off,worlds:used.map(b=>b.name),async free(){portrait?.free();E.free();for(const q of open.values())try{await q.close?.()}catch{}open.clear()}}}
