// Compact editable strokes. Guides and proof transformations never enter the saved artwork.
import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,ImageData} from '@napi-rs/canvas'
import ink,{sampleInk} from './sources/ink.js'
import {compilePennino,savePennino} from './pennino.js'
import {projection} from './prospettiva.js'
const check=(v,m)=>{if(!v)throw Error('pennino_edit: '+m)}
const brushes={
 grafite:{width:2.1,stroke:'#443c36',alpha:.72,flatness:.82,angle:24},
 china:{width:3.2,stroke:'#201f23',flatness:.62,angle:37},
 sanguigna:{width:3,stroke:'#963b24',flatness:.8,alpha:.72,angle:45},
 pennello:{width:13,stroke:'#192230',flatness:.4,angle:38},
 gesso:{width:4.5,stroke:'#fff8df',flatness:.75,alpha:.87,angle:72},
 guida:{width:1.75,stroke:'#147f99',alpha:.62}
}
const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
function hatch({polygon,angle=45,step=6,width=1,stroke='#462710',alpha=.5}){
 check(Array.isArray(polygon)&&polygon.length>=3&&polygon.length<=160&&polygon.every(pair),'hatch polygon')
 check(Number.isFinite(angle)&&Number.isFinite(step)&&step>=.5&&step<=4096&&Number.isFinite(width)&&width>0&&width<500,'hatch spacing or width')
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 const pts=polygon.map(([x,y])=>[x*c+y*s,y*c-x*s])
 const ys=pts.map(p=>p[1]),Y=Math.max(...ys),start=Math.min(...ys)
 check((Y-start)/step<1600&&ys.every(v=>Math.abs(v)<1e6),'hatch extent')
 const point=(x,y)=>(x*c-y*s).toFixed(2)+' '+(x*s+y*c).toFixed(2)
 let d=''
 for(let y=start+step/2;y<Y;y+=step){
  const cuts=[]
  pts.forEach(([x,v],i)=>{
   const [a,b]=pts[(i+1)%pts.length]
   if((v>y)!==(b>y))cuts.push(x+(a-x)*(y-v)/(b-v))
  })
  cuts.sort((a,b)=>a-b)
  for(let i=0;i<cuts.length-1;i+=2)d+='M'+point(cuts[i],y)+'L'+point(cuts[i+1],y)
  check(d.length<250000,'reduce hatch density')
 }
 check(d.length,'no hatch lines')
 return {d,stroke,width,alpha}
}
function expand(p){
 if(p.hatch)return hatch(p.hatch)
 if(!p.brush)return p
 const {brush,...rest}=p
 check(Object.hasOwn(brushes,brush)&&p.points,'unknown brush or missing points')
 return {...brushes[brush],...rest}
}
const goodName=n=>typeof n==='string'&&/^[a-zA-Z0-9][\w-]{0,59}$/.test(n)
function source(base,n,ext){
 check(goodName(n),'invalid work name')
 const dir=path.join(base,'assets'),f=path.join(dir,n+ext)
 const s=fs.lstatSync(f)
 check(fs.lstatSync(dir).isDirectory()&&s.isFile()&&s.size<=12500000,'local page only')
 return fs.readFileSync(f,'utf8')
}
export async function revise(P,{project,name,page,edits=[],saveAs,frame=0,region,side=512,mirror=false,hide=[],guide,inspect}){
 const base=P.inside(project,'.')
 check(!!name!==!!page,'give name or page')
 const recipe=name?JSON.parse(source(base,name,'.pen.json')):structuredClone(page)
 check(!recipe.reference&&!recipe.grid&&Array.isArray(recipe.layers),'use original editable layers, no embedded reference or grid')
 if(name){
  const src=source(base,name,'.ink.json')
  check((await compilePennino(base,recipe)).content===src,'changed source')
  const work=P.read(project,name)
  check(work.pictures?.page?.ink==='assets/'+name+'.ink.json'&&work.acts?.length===1,'original Pennino page only')
 }
 check(Array.isArray(edits)&&edits.length<=256&&Array.isArray(hide)&&hide.length<=128,'edit count or hidden layers')
 let budget=0
 for(const op of edits){
  const {layer,at,remove=0,paths=[]}=op
  check(typeof layer==='string'&&layer.length>0&&layer.length<=100&&Array.isArray(paths)&&paths.length<=2048,'layer name or paths')
  let hits=recipe.layers.filter(l=>l.name===layer)
  check(hits.length<=1,'ambiguous layer')
  const l=hits[0]??{name:layer,paths:[]}
  if(!hits.length)recipe.layers.push(l)
  const start=at??l.paths.length
  check(Number.isInteger(start)&&Number.isInteger(remove)&&remove>=0&&start>=0&&start+remove<=l.paths.length,'edit range')
  const expanded=paths.map(p=>{
    const v=expand(p);budget+=v.d?.length??0;check(budget<4000000,'edit too large');return v
  })
  l.paths.splice(start,remove,...expanded)
 }
 const {drawing,video,distances}=await compilePennino(base,recipe)
 check(Number.isInteger(frame)&&frame>=0&&frame<video.duration*video.fps&&Number.isInteger(side)&&side>=96&&side<=1600,'frame or side')
 const [w,h]=video.size,rect=region??[0,0,w,h]
 check(Array.isArray(rect)&&rect.length===4&&rect.every(Number.isFinite),'region')
 const [x,y,r,s]=rect,t=frame/video.fps
 check(x>=0&&y>=0&&r>=1&&s>=1&&x+r<=w&&y+s<=h,'outside frame')
 const [,cx,cy,width,roll]=sampleInk(drawing.camera,t,true)
 const a=roll*Math.PI/180,u=(x+r/2-w/2)*width/w,v=(y+s/2-h/2)*width/w
 drawing.camera=[[t,cx+u*Math.cos(a)-v*Math.sin(a),cy+v*Math.cos(a)+u*Math.sin(a),width*r/w,roll,0]]
 for(const n of hide)check(drawing.layers.some(l=>l.name===n),'unknown hidden layer')
 drawing.layers=drawing.layers.filter(l=>!hide.includes(l.name))
 if(guide){
   const {xy,rings}=projection({...guide,size:video.size,side:192})
   const lines=[...(guide.edges??[]).map(([i,j])=>[xy[i],xy[j]]),...rings]
   drawing.layers.push({paths:lines.map(pts=>({d:'M'+pts.map(([x,y])=>x+' '+y).join('L'),stroke:'#0083ac99',width:1.8}))})
 }
 const W=Math.max(1,Math.round(side*r/Math.max(r,s))),H=Math.max(1,Math.round(side*s/Math.max(r,s)))
 const stage=await ink.open({ink:drawing},{W,H,base}),canvas=createCanvas(W,H),g=canvas.getContext('2d')
 try{g.putImageData(new ImageData(new Uint8ClampedArray(await stage.frame(t)),W,H),0,0)}finally{await stage.close()}
 if(mirror){const tmp=createCanvas(W,H);tmp.getContext('2d').drawImage(canvas,0,0);g.clearRect(0,0,W,H);g.translate(W,0);g.scale(-1,1);g.drawImage(tmp,0,0);g.resetTransform()}
 const info={size:[W,H],page:video.size,region:rect,mirror,frame,layers:recipe.layers.map(l=>[l.name,l.paths.length]),distances}
 if(inspect){
   const l=recipe.layers.find(l=>l.name===inspect.layer),start=inspect.at??0,n=inspect.count??1
   check(l&&Number.isInteger(start)&&start>=0&&Number.isInteger(n)&&n>=1&&n<=16&&start+n<=l.paths.length,'inspect range')
   info.selection=l.paths.slice(start,start+n)
   check(JSON.stringify(info.selection).length<=30000,'selection too large')
 }
 if(saveAs){
   check(goodName(saveAs),'saveAs')
   const saved=await savePennino(P,project,saveAs,recipe)
   info.saved=saved.name;info.tracking=saved.tracking
 }
 return {info,canvas}
}
