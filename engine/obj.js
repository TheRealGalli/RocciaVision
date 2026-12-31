// Local, static Wavefront surfaces. Return the same primitives as readGlb so
// visibility, texture sampling, lighting and particle generation stay shared.
import fs from 'node:fs'
import path from 'node:path'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {inside} from './scenefile.js'

function contents(file,limit){
 const stat=fs.statSync(file)
 if(!stat.isFile()||stat.size>limit)throw Error(`OBJ: expected a file up to ${limit/1e6} MB: ${path.basename(file)}`)
 return fs.readFileSync(file)
}
function *lines(file,limit,filter){
 const text=contents(file,limit).toString('utf8').replace(/\\\r?\n/g,' ')
 let start=0,line=0
 while(start<text.length){
  let end=text.indexOf('\n',start)
  if(end===-1)end=text.length
  const raw=text.slice(start,end).split('#',1)[0].trim()
  start=end+1;line++
  if(!raw||(filter&&!filter.test(raw)))continue
  if(raw.length>65536)throw Error(`OBJ: line ${line} too long`)
  const [op,...fields]=raw.split(/\s+/)
  yield [op,fields,line]
 }
}
function number(s,line){
 const n=Number(s)
 if(!Number.isFinite(n)||Math.abs(n)>1e12)throw Error(`OBJ: invalid number at line ${line}`)
 return n
}
const triple=(f,line)=>[0,1,2].map(i=>number(f[i],line))
const unit=n=>Math.min(1,Math.max(0,n))
const material=name=>({name,color:[1,1,1,1],metal:0,rough:.6,emit:[0,0,0],alpha:'OPAQUE'})

// The same dependency list is used by the cloud cache even when a sidecar
// hasn't been imported yet. No URLs or absolute paths from an OBJ or MTL.
function libraries(file,base){
 const deps=new Set(),mats=new Map(),libs=new Set()
 function local(parent,ref,allowed){
  const name=ref.replace(/^"(.*)"$/,'$1').replaceAll('\\','/')
  if(!allowed.test(name)||/^(?:\/|\w+:)/.test(name))throw Error(`OBJ: unsupported external file "${name}"`)
  const dep=inside(base,path.resolve(path.dirname(parent),name),'OBJ')
  deps.add(dep)
  if(deps.size>128)throw Error('OBJ: too many material files or textures')
  return dep
 }
 for(const [,names] of lines(file,64e6,/^mtllib\s/)){
  // Multiple libraries or an unquoted filename containing spaces.
  for(const name of names.join(' ').split(/(?<=\.mtl)\s+/i))libs.add(local(file,name,/\.mtl$/i))
 }
 for(const lib of libs){
  if(!fs.existsSync(lib))continue
  let m
  for(const [op,f,line] of lines(lib,2e6)){
   if(op==='newmtl'){m=material(f.join(' '));mats.set(m.name,m)}
   else if(m){
    if(op==='Kd')m.color=[...triple(f,line).map(unit),1]
    if(op==='Ke')m.emit=triple(f,line).map(v=>Math.max(0,v))
    if(op==='Pm')m.metal=unit(number(f[0],line))
    if(op==='Pr')m.rough=unit(number(f[0],line))
    if(op==='map_Kd'&&!f[0]?.startsWith('-'))m.image=local(lib,f.join(' '),/\.(?:png|jpe?g|webp)$/i)
   }
  }
 }
 return {deps,mats}
}
export function objDependencies(file,base){
 if(base===undefined){file=path.resolve(file);base=path.dirname(file)}
 return [...libraries(inside(base,file,'OBJ'),base).deps]
}
async function loadMaps(materials){
 const cache=new Map()
 let pixels=0
 for(const m of materials){
  if(!m.image||!fs.existsSync(m.image))continue
  if(!cache.has(m.image)){
   const raw=contents(m.image,32e6)
   if(raw.length<12||!(raw.readUInt16BE(0)===0xffd8||raw.readUInt32BE(0)===0x89504e47||raw.toString('ascii',8,12)==='WEBP'))
    throw Error(`OBJ: expected PNG, JPEG or WebP for ${path.basename(m.image)}`)
   const im=await loadImage(raw),w=im.width,h=im.height
   pixels+=w*h
   if(!w||!h||pixels>32e6)throw Error('OBJ: reduce texture dimensions (32 megapixels total)')
   const ctx=createCanvas(w,h).getContext('2d')
   ctx.drawImage(im,0,0)
   cache.set(m.image,{w,h,data:ctx.getImageData(0,0,w,h).data})
  }
  m.map=cache.get(m.image)
  delete m.image
 }
}

function index(s,length,line){
 const n=Number(s),i=n<0?length+n:n-1
 if(!Number.isInteger(n)||i<0||i>=length)throw Error(`OBJ: index "${s}" out of range at line ${line}`)
 return i
}
function normal(v){
 const len=Math.hypot(...v)
 return len?v.map(x=>x/len):null
}
function cross(a,b,c){
 const [x,y,z]=b.map((v,i)=>v-a[i]),[u,v,w]=c.map((n,i)=>n-a[i])
 return [y*w-z*v,z*u-x*w,x*v-y*u]
}
// Ear clipping on the dominant projection avoids filling the gaps of
// concave outlines. Keep input winding, corner UVs and explicit normals.
function triangles(corners,line){
 if(corners.length===3)return [corners]
 if(corners.length<3||corners.length>512)throw Error(`OBJ: expected 3–512 corners at line ${line}`)
 const total=[0,0,0]
 for(let i=2;i<corners.length;i++){
  const n=cross(corners[0].p,corners[i-1].p,corners[i].p)
  for(let k=0;k<3;k++)total[k]+=n[k]
 }
 const abs=total.map(Math.abs),axis=abs.indexOf(Math.max(...abs)),sign=Math.sign(total[axis])
 const x=(axis+1)%3,y=(axis+2)%3
 const side=({p:a},{p:b},{p:c})=>sign*((b[x]-a[x])*(c[y]-a[y])-(c[x]-a[x])*(b[y]-a[y]))
 const result=[]
 while(corners.length>3){
  const len=corners.length
  for(let i=0;i<len;i++){
   const a=corners[(i+len-1)%len],b=corners[i],c=corners[(i+1)%len]
   if(side(a,b,c)<=0)continue
   if(corners.some(q=>q!==a&&q!==b&&q!==c&&side(a,b,q)>=0&&side(b,c,q)>=0&&side(c,a,q)>=0))continue
   result.push([a,b,c]);corners.splice(i,1);break
  }
  if(len===corners.length)throw Error(`OBJ: cannot triangulate face at line ${line}`)
 }
 return [...result,corners]
}

export async function readObj(file,base){
 if(base===undefined){file=path.resolve(file);base=path.dirname(file)}
 file=inside(base,file,'OBJ')
 const {mats}=libraries(file,base)
 const positions=[],colors=[],normals=[],uvs=[],parts=new Map(),materials=[],byMaterial=new Map()
 // Missing normals are flat by default. Smooth groups average area vectors
 // at a shared position, even across a UV seam or a material boundary.
 const groups=new Map()
 let object='',group='',name='',count=0,active,smooth=null
 function primitive(){
  const key=JSON.stringify([object,group])
  if(!parts.has(key))parts.set(key,{name:[object,group].filter(Boolean).join('/')||'mesh',prims:new Map()})
  const prims=parts.get(key).prims
  if(!byMaterial.has(name))byMaterial.set(name,materials.push(mats.get(name)||material(name))-1)
  if(!prims.has(name))prims.set(name,{pos:[],nor:[],tri:[],uv:[],col:[],material:byMaterial.get(name)})
  return prims.get(name)
 }
 for(const [op,f,line] of lines(file,64e6)){
  if(op==='v'){
   positions.push(triple(f,line))
   colors.push(f.length>=6?triple(f.slice(3),line).map(unit):null)
  }
  if(op==='vt')uvs.push([number(f[0],line),1-number(f[1]??0,line)])
  if(op==='vn')normals.push(normal(triple(f,line)))
  if(op==='o'||op==='g'||op==='usemtl')active=null
  if(op==='o'){object=f.join(' ');group=''}
  if(op==='g')group=f.join(' ')
  if(op==='usemtl')name=f.join(' ')
  if(op==='s'){
   const key=f[0]==='on'?'1':f[0]
   if(key&&key!=='0'&&key!=='off'&&!groups.has(key))groups.set(key,new Map())
   smooth=groups.get(key)
  }
  if(op!=='f')continue
  const corners=f.map(token=>{
   const [v,t,n,extra]=token.split('/')
   if(extra!==undefined)throw Error(`OBJ: invalid face at line ${line}`)
   const i=index(v,positions.length,line)
   return {i,p:positions[i],c:colors[i],uv:t?uvs[index(t,uvs.length,line)]:null,n:n?normals[index(n,normals.length,line)]:null}
  })
  for(const face of triangles(corners,line)){
   const area=cross(...face.map(q=>q.p)),fallback=normal(area)
   if(!fallback)continue
   if(++count>500000)throw Error('OBJ: reduce mesh to 500000 triangles or fewer')
   const prim=active??=primitive()
   for(const q of face){
    prim.tri.push(prim.tri.length)
    if(smooth&&!q.n){
     if(!smooth.has(q.i))smooth.set(q.i,{sum:[0,0,0],corners:[]})
     const {sum,corners}=smooth.get(q.i)
     for(let k=0;k<3;k++)sum[k]+=area[k]
     corners.push(prim.nor,prim.nor.length)
    }
    prim.pos.push(...q.p);prim.nor.push(...(q.n||fallback))
    if(q.c&&!prim.col.length)prim.col=Array(3*(prim.tri.length-1)).fill(1)
    if(q.uv&&!prim.uv.length)prim.uv=Array(2*(prim.tri.length-1)).fill(0)
    if(q.c||prim.col.length)prim.col.push(...(q.c||[1,1,1]))
    if(q.uv||prim.uv.length)prim.uv.push(...(q.uv||[0,0]))
   }
  }
 }
 if(!count)throw Error('OBJ: no surface triangles')
 positions.length=colors.length=normals.length=uvs.length=0
 for(const vertices of groups.values())for(const {sum,corners} of vertices.values()){
  const n=normal(sum)
  if(n)for(let j=0;j<corners.length;j+=2){
   const nor=corners[j],offset=corners[j+1]
   for(let k=0;k<3;k++)nor[offset+k]=n[k]
  }
 }
 groups.clear()
 const meshes=[...parts.values()].map(({name,prims})=>({name,prims:[...prims.values()].map(p=>({
  material:p.material,pos:Float32Array.from(p.pos),nor:Float32Array.from(p.nor),tri:Uint32Array.from(p.tri),
  col:p.col.length?Float32Array.from(p.col):null,uv:p.uv.length?Float32Array.from(p.uv):null
 }))}))
 const nodes=meshes.map(({name},mesh)=>({name,mesh,parent:-1,t:[0,0,0],r:[0,0,0,1],s:[1,1,1]}))
 await loadMaps(materials)
 return {nodes,meshes,materials,seconds:0,images:[]}
}
