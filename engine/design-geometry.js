// Nominal geometry stays in the design unit until after all constraints and checks.
export function requireDesign(ok,message){
 if(!ok)throw Error('design_3d: '+message)
}
export function fields(obj,allowed,where){
 requireDesign(obj&&typeof obj==='object'&&!Array.isArray(obj),where+' needs an object')
 for(const k of Object.keys(obj))requireDesign(allowed.includes(k),where+' unknown field '+k)
}
export const add=(a,b)=>a.map((v,k)=>v+b[k])
export const sub=(a,b)=>a.map((v,k)=>v-b[k])
export const mul=(a,s)=>a.map(v=>s*v)
export const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0)
export const basis=[[1,0,0],[0,1,0],[0,0,1]]
export function vector(raw,value,where,partial=false){
 requireDesign(Array.isArray(raw)&&raw.length===3,where+' needs XYZ')
 return Array.from(raw,(v,k)=>partial&&v===null?null:value(v,where+'['+k+']'))
}

// Active right-handed rotations about fixed X, Y, Z in that order.
export function orientation(angles){
 const rotate=(a,k)=>{
  const t=(angles[k]%360)*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
  const i=(k+1)%3,j=(k+2)%3,x=a[i],y=a[j]
  a[i]=x*c-y*s
  a[j]=x*s+y*c
 }
 return basis.map(v=>{
  const a=v.slice()
  for(let k=0;k<3;k++)rotate(a,k)
  return a.map(x=>Math.abs(x)<1e-15?0:x)
 })
}
export function localToWorld(axes,v){
 return basis.map((_,k)=>axes.reduce((s,axis,j)=>s+axis[k]*v[j],0))
}
// Support distance from centre along a unit vector, including tilted cylinders.
export function support(part,dir){
 const {size,axes,radius,height}=part
 if(size)return size.reduce((s,L,k)=>s+L*.5*Math.abs(dot(axes[k],dir)),0)
 if(height)return radius*Math.hypot(dot(axes[0],dir),dot(axes[2],dir))+height*.5*Math.abs(dot(axes[1],dir))
 return radius
}

const isName=n=>typeof n==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(n)&&!(n in Object.prototype)
const allowed=['name','part','size','radius','height','innerRadius','rotate','at','color','metal','anchors','repeat','density']
const ends={left:[0,-1],right:[0,1],bottom:[1,-1],top:[1,1],back:[2,-1],front:[2,1]}
function solid(raw,name,part,value,axes){
 const {color='#e0e0e0',metal=.35,rotate=[0,0,0],anchors={}}=raw
 const p={name,part,color,metal:value(metal,name+'.metal'),axes:axes??orientation(vector(rotate,value,name+'.rotate'))}
 requireDesign(typeof color==='string'&&/^#[a-f0-9]{6}$/i.test(color)&&p.metal>=0&&p.metal<=1,name+' needs #RRGGBB and metal 0..1')
 if(raw.density!==undefined){
  p.density=value(raw.density,name+'.density')
  requireDesign(p.density>0,name+' needs positive density in kg/m³')
 }
 let half
 if(raw.size!==undefined){
  requireDesign(raw.radius===undefined&&raw.height===undefined&&raw.innerRadius===undefined,name+' use size alone for a box')
  p.size=vector(raw.size,value,name+'.size')
  requireDesign(p.size.every(v=>v>0),name+' needs positive lengths')
  half=mul(p.size,.5)
 }else{
  p.radius=value(raw.radius,name+'.radius')
  requireDesign(p.radius>0,name+' needs a positive radius')
  half=Array(3).fill(p.radius)
  if(raw.height!==undefined){
   p.height=value(raw.height,name+'.height')
   p.innerRadius=value(raw.innerRadius===undefined?0:raw.innerRadius,name+'.innerRadius')
   requireDesign(p.height>0&&p.innerRadius>=0&&p.innerRadius<p.radius,name+' needs positive height and 0 <= innerRadius < radius')
   half[1]=p.height/2
  }else requireDesign(raw.innerRadius===undefined,name+' a bore needs height')
 }
 const offsets=new Map([['center',[0,0,0]]])
 for(const [key,[k,sign]] of Object.entries(ends))offsets.set(key,mul(p.axes[k],half[k]*sign))
 requireDesign(anchors&&typeof anchors==='object'&&!Array.isArray(anchors)&&Object.keys(anchors).length<=16,name+' needs up to 16 named anchors')
 for(const [key,v] of Object.entries(anchors)){
  requireDesign(isName(key)&&!offsets.has(key),name+' invalid or reserved anchor '+key)
  offsets.set(key,localToWorld(p.axes,vector(v,value,name+'.anchors.'+key)))
 }
 return {p,offsets}
}

export function designLayout(parts,value){
 requireDesign(Array.isArray(parts)&&parts.length>=1&&parts.length<=256,'expected 1..256 parts')
 const ids=new Set(),counts=new Map(),table=new Map(),equations=[]
 function insert(raw,read,i,count,axes){
  const {name,part=table.size-i}=raw
  if(!i){
   requireDesign(isName(name)&&!counts.has(name),'invalid or duplicate part name '+name)
   requireDesign(Number.isInteger(count)&&count>=0&&table.size+(count||1)<=256,'expected 1..256 parts after repeat')
   counts.set(name,count)
  }
  requireDesign(Number.isInteger(part),'part must be an integer ID')
  const id=part+i,key=count?name+'['+i+']':name
  requireDesign(Number.isInteger(id)&&id>=0&&id<=0xffffff&&!ids.has(id),'invalid or duplicate part ID for '+key)
  ids.add(id)
  const item=solid(raw,key,id,read,axes)
  table.set(key,item)
  return item.p
 }
 for(const raw of parts){
  fields(raw,allowed,'part')
  const {name,repeat}=raw
  const n=repeat===undefined?1:value(repeat,name+'.repeat')
  requireDesign(Number.isInteger(n)&&n>=1&&n<=256,'expected 1..256 parts after repeat')
  for(let i=0;i<n;i++){
   const read=repeat===undefined?value:(raw,where)=>value(raw,where,{i})
   const key=insert(raw,read,i,repeat===undefined?0:n).name
   if(raw.at!==undefined)vector(raw.at,read,key+'.at',true).forEach((delta,axis)=>{
    if(delta!==null)equations.push({a:key,b:null,axis,delta,label:key+'.at.'+'xyz'[axis]})
   })
  }
 }
 function lookup(ref){
  requireDesign(typeof ref==='string'&&ref.length<=90,'expected a part or part.anchor')
  const [name,key='center',...extra]=ref.split('.'),item=table.get(name)
  requireDesign(item&&!extra.length&&item.offsets.has(key),'unknown part or anchor '+ref)
  return {part:item.p,offset:item.offsets.get(key)}
 }
 // A wildcard zips two equal runs, or pairs a run with a single component.
 function expand(list,where,visit){
  requireDesign(Array.isArray(list)&&list.length<=512,where+' needs up to 512 entries')
  let total=0
  for(const [j,rule] of list.entries()){
   const {a,b}=rule||{}
   let count
   for(const ref of [a,b]){
    requireDesign(typeof ref==='string'&&ref.length<=90,where+' needs a and b')
    if(!ref.includes('[*]'))continue
    const n=counts.get(ref.split('[*]')[0])
    requireDesign(n&&(!count||count===n),where+' needs matching repeated parts for '+ref)
    count=n
   }
   total+=count||1
   requireDesign(total<=2048,'too many expanded '+where)
   for(let i=0;i<(count||1);i++){
    const label=where+'['+j+']'+(count?'#'+i:'')
    const read=(raw,key)=>value(raw,label+'.'+key,count?{i}:{})
    visit({...rule,a:a.replace('[*]','['+i+']'),b:b.replace('[*]','['+i+']')},label,read,i,count||0)
   }
  }
 }
 function constrain(r,label,read){
  fields(r,['a','b','axes','offset'],label)
  const {axes='xyz',offset=[0,0,0]}=r
  requireDesign(typeof axes==='string'&&/^[xyz]{1,3}$/.test(axes)&&new Set(axes).size===axes.length,label+' invalid axes')
  const a=lookup(r.a),b=lookup(r.b)
  const d=vector(offset,read,'offset')
  for(let axis=0;axis<3;axis++){
   if(!axes.includes('xyz'[axis])){
    requireDesign(d[axis]===0,label+' offset outside chosen axes')
    continue
   }
   equations.push({a:a.part.name,b:b.part.name,axis,delta:d[axis]+b.offset[axis]-a.offset[axis],label})
  }
 }
 return {table,equations,lookup,expand,constrain,insert}
}

export function designBounds(parts){
 const lo=[Infinity,Infinity,Infinity],hi=mul(lo,-1)
 for(const p of parts)for(let k=0;k<3;k++){
  const h=support(p,basis[k])
  lo[k]=Math.min(lo[k],p.center[k]-h)
  hi[k]=Math.max(hi[k],p.center[k]+h)
 }
 return {lo,hi,size:sub(hi,lo)}
}

export function designFrame(bounds,unit,frame,value){
 const {lo,hi,size}=bounds
 let center=mul(add(lo,hi),.5),span=Math.max(...size)
 if(frame!==undefined){
  fields(frame,['center','span'],'frame')
  center=vector(frame.center,value,'frame.center')
  span=value(frame.span,'frame.span')
 }
 requireDesign(span>0&&Number.isFinite(900/span),'invalid frame span')
 const scale=900/span
 requireDesign([lo,hi].every(v=>sub(v,center).every(x=>Math.abs(x*scale)<=900+1e-9)),'outside ±900, enlarge frame.span or adjust frame.center')
 return {center,span,scale,metresPerUnit:{mm:.001,cm:.01,m:1}[unit]/scale}
}
export const nativePoint=(point,frame)=>mul(sub(point,frame.center),frame.scale)
export function nativePart(p,frame){
 const out={...p,center:nativePoint(p.center,frame)}
 if(p.size)out.size=mul(p.size,frame.scale)
 else{
  out.radius=p.radius*frame.scale
  if(p.height){
   out.height=p.height*frame.scale
   out.innerRadius=p.innerRadius*frame.scale
  }
 }
 return out
}
