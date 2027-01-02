import {lstatSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {packHeader,measureParticlePack} from '../particle-pack.js'

const budget=9000,partLimit=4096
function asset(root,file){
  const invalid=()=>{throw Error('Monitor: choose an existing assets/ path to a regular .rvp file without links')}
  if(typeof root!=='string'||!root||typeof file!=='string'||!file.startsWith('assets/')||!file.toLowerCase().endsWith('.rvp')||
      /[\\:\x00-\x1f]/.test(file))invalid()
  const names=file.split('/')
  let path=resolve(root)
  try{
    if(!lstatSync(path).isDirectory())invalid()
    for(const [i,name] of names.entries()){
      if(!name||name==='.'||name==='..')invalid()
      path=join(path,name)
      const st=lstatSync(path)
      if(i===names.length-1 ? !st.isFile() : !st.isDirectory())invalid()
    }
  }catch{invalid()}
  return path
}

const hex=value=>Math.round(value*255).toString(16).padStart(2,'0')
function sample(rows,j,index){
  return {index,part:rows[j+11],position:[rows[j],rows[j+1],rows[j+2]],
    color:'#'+hex(rows[j+8])+hex(rows[j+9])+hex(rows[j+10])}
}

// Uniformly sample the original row numbers, then reserve a representative
// for any missed small part. The full digest, bounds and counts are checked
// in a single streaming pass, including the rows omitted from the preview.
export function sampleCloud(root,file){
  const path=asset(root,file),{count}=packHeader(path)
  const n=Math.min(count,budget),points=[],parts=new Map()
  let next=0
  const meta=measureParticlePack(path,(rows,first)=>{
    for(let j=0;j<rows.length;j+=12){
      const index=first+j/12,id=rows[j+11]
      let part=parts.get(id)
      if(!part&&parts.size<partLimit){
        part={count:0,sum:[0,0,0],first:sample(rows,j,index),seen:false}
        parts.set(id,part)
      }
      if(part){
        part.count++
        for(let i=0;i<3;i++)part.sum[i]+=rows[j+i]
      }
      if(index===next){
        points.push(sample(rows,j,index))
        if(part)part.seen=true
        next=Math.round(points.length*(count-1)/(n-1))
      }
    }
  },{includeIdentity:true})
  if(meta.count!==count)throw Error('Monitor: model changed during preview')
  const missing=[]
  for(const part of parts.values())if(!part.seen)missing.push(part.first)
  if(missing.length){
    const keep=new Set(),spare=[]
    // Replace duplicate representatives only. Preserve both endpoints.
    for(let i=0;i<points.length;i++){
      const p=points[i]
      if(parts.has(p.part)&&!keep.has(p.part)){keep.add(p.part);continue}
      if(i!==0&&i!==points.length-1)spare.push(i)
    }
    for(let i=0;i<missing.length;i++){
      const slot=Math.floor((i+.5)*spare.length/missing.length)
      points[spare[slot]]=missing[i]
    }
    points.sort((a,b)=>a.index-b.index)
  }
  const ids=[...new Set(points.map(p=>p.part))].sort((a,b)=>a-b)
  return {file,count,identity:meta.identity,parts:ids.map(id=>({id,count:parts.get(id)?.count??null})),
    centers:Object.fromEntries([...parts].map(([id,p])=>[id,p.sum.map(v=>v/p.count)])),
    totalParts:meta.parts,points,bounds:meta.bounds,format:meta.format,storage:meta.storage}
}
