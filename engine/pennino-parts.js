// A small, offline 2D assembly layer for Pennino. Local drawings use 100 units
// per module. Sample transforms at film frames, keep original paths editable.
import {sampleInk} from './sources/ink.js'
const check=(v,m)=>{if(!v)throw Error('Pennino parts: '+m)}
const pair=a=>Array.isArray(a)&&a.length===2&&a.every(Number.isFinite)
const round=x=>Math.round(x*10000)/10000
const id=x=>typeof x==='string'&&/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(x)
export function resolvePart(book,name,chain=[]){
 check(id(name)&&Object.hasOwn(book,name)&&!chain.includes(name)&&chain.length<64,'missing or cyclic '+name)
 const item=book[name],base=item.base?resolvePart(book,item.base,[...chain,name]):{}
 return {...base,...item,name,values:{...base.values,...item.values},palette:{...base.palette,...item.palette},
   tags:[...new Set([...(base.tags||[]),...(item.tags||[])])]}
}
// Rank by explicit features. No image recognition or model training.
export function nearestParts(book,tags){
 const wanted=new Set(tags)
 return Object.keys(book).map(name=>{
   const hit=resolvePart(book,name).tags.filter(t=>wanted.has(t))
   return {name,hit,score:hit.length}
 }).filter(r=>r.score).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name))
}

function transform([x,y],a){
 const t=a.r*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
 return [a.x+a.k*(c*x-s*y),a.y+a.k*(s*x+c*y)]
}
function scaledPath(p,k,palette){
 const paint=c=>{
   if(typeof c==='string'&&c.startsWith('@')){
     const color=palette[c.slice(1)]
     check(typeof color==='string','unknown paint '+c)
     return color
   }
   if(Array.isArray(c?.at))return {...c,at:c.at.map(x=>round(k*x)),stops:c.stops.map(([u,v])=>[u,paint(v)])}
   return c
 }
 const q={...p}
 for(const a of ['d','to'])if(p[a])q[a]=scaleCurve(p[a],k)
 for(const a of ['points','target'])if(p[a])q[a]=p[a].map(([x,y,w=1])=>[round(k*x),round(k*y),w])
 for(const a of ['fill','stroke'])if(p[a])q[a]=paint(p[a])
 if(p.width!==undefined||p.stroke||p.points)q.width=k*(p.width??(p.points?3:1))
 return q
}
function scaleCurve(s,k){
 check(typeof s==='string'&&!/[^MLQCZ0-9., +\-\s]/.test(s),'absolute M L Q C Z only')
 return s.replace(/-?(?:\d*\.\d+|\d+\.?\d*)/g,n=>String(round(+n*k)))
}
export function assembleParts({nodes,unit=100,frames,fps,palette={}}){
 check(Number.isFinite(unit)&&unit>0&&Number.isInteger(frames)&&frames>0&&frames<=8192&&Number.isInteger(fps)&&fps>=12&&fps<=60,'scale or timeline')
 check(Array.isArray(nodes)&&nodes.length>0&&nodes.length<=128,'node count')
 const byName=new Map(),layers=[],pins={}
 for(const node of nodes){
   check(id(node.name)&&!byName.has(node.name),'duplicate or invalid name')
   byName.set(node.name,node)
 }
 const done=new Map()
 function solve(n,chain=[]){
   if(done.has(n))return done.get(n)
   check(n&&!chain.includes(n),'missing or cyclic parent')
   const parent=n.parent?byName.get(n.parent):null
   check(!n.parent||parent,'missing parent '+n.parent)
   const prev=parent?solve(parent,[...chain,n]):null
   const at=n.socket?parent?.sockets?.[n.socket]:(n.at??[0,0])
   check(pair(at)&&!(n.at&&n.socket),'choose a single attachment on '+n.name)
   const keys=n.keys??[[0,0,0,0,0]]
   check(keys.length>0&&keys.length<=8192&&keys.every((r,i)=>r.length===5&&r.every(Number.isFinite)&&(!i||r[0]>keys[i-1][0])),'expected ordered [frame,x,y,angle,mix]')
   const k=(prev?.[0].k??unit/100)*(n.scale??1)
   check(Number.isFinite(k)&&k>0,'scale')
   const sequence=Array.from({length:frames},(_,i)=>{
     const [,dx,dy,r,m]=sampleInk(keys,i)
     const [x,y]=transform([at[0]+dx,at[1]+dy],prev?.[i]??{x:0,y:0,k:unit/100,r:0})
     return {x,y,r:r+(prev?.[i].r??0),m,k}
   })
   done.set(n,sequence)
   return sequence
 }
 for(const n of nodes){
   const seq=solve(n),k=seq[0].k
   for(const [key,xy] of Object.entries(n.sockets??{})){
     check(pair(xy)&&id(key),'bad socket')
     pins[n.name+'.'+key]=seq.map(a=>transform(xy,a).map(round))
   }
   if(!n.paths?.length)continue
   const layer={name:n.name,paths:n.paths.map(p=>scaledPath(p,k,palette)),
     pose:seq.map((a,i)=>[i/fps,round(a.x),round(a.y),round(a.r),round(a.m)])}
   if(n.expose)layer.expose=n.expose
   if(n.clip)layer.clip=scaleCurve(n.clip,k)
   if(n.clipTo)layer.clipTo=scaleCurve(n.clipTo,k)
   layers.push(layer)
 }
 return {layers,pins}
}
