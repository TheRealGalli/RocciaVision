import {focusRows} from './view-lod.js'
import {encodeBlocks,checkStorage} from './rvp-codec.js'
import {createCanvas} from '@napi-rs/canvas'
import {measureParticlePack,packHeader,readParticlePack,writeParticleRows} from './particle-pack.js'
import {plyBytes,writePackPly,writePointPly} from './ply.js'
import {inside} from './scenefile.js'
import {openVideo} from './video.js'
const check=(v,m)=>{if(!v)throw Error('Vision: '+m)}
// Distribute remaining samples by each part's cumulative share, keeping a minimum of one.
function subset(rows,count,size){
 const parts=new Map(),N=rows.length/12
 for(let j=11;j<rows.length;j+=12){
   const id=rows[j]
   const part=parts.get(id)
   if(part)part.total++
   else parts.set(id,{total:1,index:0,selected:0})
 }
 let n=0
 const assign=x=>Math.round(x*(count-size)/(N-size))
 for(const p of parts.values()){
   p.keep=1+assign(n+p.total-1)-assign(n)
   n+=p.total-1
 }
 // The input is a private read. Compact it forwards without ever writing
 // over an unread row, and carry the last rounded quota for each part.
 const out=rows.subarray(0,count*12)
 let k=0
 for(let j=0;j<rows.length;j+=12){
   const p=parts.get(rows[j+11])
   const next=Math.round(++p.index*p.keep/p.total)
   if(next===p.selected)continue
   p.selected=next
   if(k!==j)rows.copyWithin(k,j,j+12)
   k+=12
 }
 check(k===out.length,'sample allocation')
 return out
}

export function reduceCloud(base,{file,count,saveAs,format='rvp',storage='raw',views,size}){
 check(format==='rvp'||format==='ply','format must be rvp or ply')
 check(typeof file==='string'&&/^assets\/[\w-]+\.rvp$/.test(file),'expected assets/name.rvp')
 checkStorage(storage)
 check(format!=='ply'||storage==='raw','storage applies only to RVP models')
 check(views!==undefined||size===undefined,'size requires views')
 const input=inside(base,file)
 const fixed=views===undefined&&storage==='raw'
 const exchange=fixed&&format==='ply'&&saveAs!==undefined?packHeader(input):null
 const direct=exchange&&(count===undefined||count===exchange.count)
 if(saveAs!==undefined)check(typeof saveAs==='string'&&/^[a-zA-Z0-9][\w-]{0,59}$/.test(saveAs),'new model name')
 // A full PLY exchange and fixed-width estimates validate every row
 // without retaining the source. Reductions still use a private buffer.
 const data=direct?writePackPly(base,saveAs,input,exchange.count):
   fixed&&saveAs===undefined?measureParticlePack(input):readParticlePack(input)
 const {rows,parts,count:N,bytes:originalBytes}=data
 if(format==='ply'&&count===undefined)count=N
 check(Number.isSafeInteger(count)&&count>=100&&count<=N,'count must be 100..source count')
 check(count===N||parts<=65536,'too many parts for a reduction')
 check(count>=parts,'count smaller than number of parts')
 // A dry run performs the same selection, including its visibility checks.
 const selection=views===undefined?null:focusRows(rows,count,views,size,{inPlace:true})
 const out=selection?selection.rows:
   count<N&&(storage!=='raw'||saveAs!==undefined)?subset(rows,count,parts):rows
 const bytes=format==='ply'?plyBytes(count):storage==='raw'?48+count*48:
   saveAs===undefined?encodeBlocks(undefined,out,storage):undefined
 const result={original:N,count,parts,bytes,...(storage==='raw'?{}:{storage}),originalBytes,paired:false,format,indices:count===N?'preserved':'reassigned'}
 if(selection){
   result.viewSelection={projected:selection.projected,reserved:selection.parts,ranked:selection.ranked,
     fallback:count-selection.parts-selection.ranked}
 }
 if(saveAs!==undefined){
   if(format==='ply')result.saved=data.saved??writePointPly(base,saveAs,out)
   else{
     const pack=writeParticleRows(base,'assets/'+saveAs+'.rvp',out,{storage})
     result.saved=pack.file
     result.bytes=pack.bytes
   }
 }
 return result
}
export function draftSettings(original,side=512){
 const d=structuredClone(original)
 check(Array.isArray(d.acts)&&!d.finish&&!d.partMap,'use sheet for multi-shot films, final passes or exact part maps')
 check(Number.isInteger(side)&&side>=256&&side<=2160,'side 256..2160')
 const [w,h]=d.size??[1080,1350]
 const k=Math.min(1,Math.max(side/Math.max(w,h),256/Math.min(w,h)))
 d.size=[8*Math.round(w*k/8),2*Math.round(h*k/2)]
 return d
}
export async function proof(P,{project,name,side,times,poster}){
 return proofFrames(P.inside(project,'.'),P.load(project,name),{side,times,poster})
}
export async function proofFrames(base,original,{side,times,poster,sample,volatile=false}){
 const d=draftSettings(original,side)
 const start=performance.now(),stage=await openVideo(d,base,{volatile})
 try{
   let image
   const {W,H,end,fps}=stage
   times??=[0,end/2,Math.max(0,end-1/fps)]
   check(Array.isArray(times)&&times.length>0&&times.length<=12&&times.every(t=>Number.isFinite(t)&&t>=0&&t<end),'1..12 times in seconds before the end')
   const cols=Math.min(3,times.length),rows=Math.ceil(times.length/cols)
   const k=Math.min(1,1600/(W*cols),1400/(H*rows)),w=Math.floor(W*k),h=Math.floor(H*k)
   const canvas=createCanvas(w*cols,(h+20)*rows),g=canvas.getContext('2d')
   g.fillStyle='#141820';g.fillRect(0,0,canvas.width,canvas.height);g.fillStyle='#f8edd5';g.font='12px monospace'
   for(let i=0;i<times.length;i++){
     const x=i%cols*w,y=Math.floor(i/cols)*(h+20)
     const stats=sample?{}:undefined
     const frame=await stage.frame(times[i],{stats})
     if(sample)sample(frame,stats,times[i])
     if(i===poster)image=frame.toBuffer('image/jpeg',92)
     g.drawImage(frame,x,y,w,h)
     g.fillText(times[i].toFixed(3)+'s',x+5,y+h+14)
   }
   const [ow,oh]=original.size??[1080,1350]
   return {canvas,...(image?{poster:image}:{}),info:{original:[ow,oh],rendered:[W,H],times,pixelRatio:+(W*H/(ow*oh)).toFixed(4),elapsedMs:Math.round(performance.now()-start),note:'Composition preview. Confirm fine marks, cropping and timing at final size.'}}
 }finally{await stage.free()}
}
