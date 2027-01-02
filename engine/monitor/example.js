// Explicit "make editable" action. The browser and the saved work share the
// same geometry, point order and part ids. No media or external asset imports.
import fs from 'node:fs'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import {exampleCloud} from '../../live/monitor/example.js'
import {writeParticleRows} from '../particle-pack.js'
import {compileParticleVideo} from '../particle-video.js'
import {validateSequence} from './sequence.js'
import {saveDraft} from './store.js'

const model='assets/planetario.rvp',draft='montaggio'
const works={
 alba:[['Sole di filigrana','still','locked'],['Aurora','split','dolly']],
 orbita:[['Anello di Atlante','ring','orbit'],['Vespero','scatter','crane']]
}

function rowsOf({points,count,parts}){
 const rows=new Float32Array(count*12)
 // Normals point outwards from each body's own centre, including moons.
 const centers=new Map(parts.map(({id})=>[id,[0,0,0]]))
 for(const p of points){
  const center=centers.get(p.part)
  for(let i=0;i<3;i++)center[i]+=p.position[i]
 }
 for(const {id,count} of parts){
  const center=centers.get(id)
  for(let i=0;i<3;i++)center[i]/=count
 }
 for(const {index,position,part,color} of points){
  const center=centers.get(part)
  const normal=position.map((v,i)=>v-center[i]),length=Math.hypot(...normal)
  const rgb=parseInt(color.slice(1),16)
  rows.set([...position,1,...normal.map(v=>v/length),.25,
   (rgb>>16)/255,((rgb>>8)&255)/255,(rgb&255)/255,part],index*12)
 }
 return rows
}

export async function createExample(P,{fixed=false}={}){
 let created=false
 const project='orbita-'+randomBytes(8).toString('hex')
 try{
  const cloud=exampleCloud(),rows=rowsOf(cloud)
  const home=P.HOME
  if(!path.isAbsolute(home))throw Error()
  fs.mkdirSync(home,{recursive:true})
  if(!fs.lstatSync(home).isDirectory())throw Error()
  const root=path.join(fs.realpathSync(home),project)
  // Reserve the project before creating any files. Never adopt an existing
  // directory, even when two users make an example at the same time.
  fs.mkdirSync(root,{mode:0o700})
  created=true
  for(const name of ['assets','out','versions'])fs.mkdirSync(path.join(root,name))
  const write=(file,data)=>fs.writeFileSync(path.join(root,file),data,{flag:'wx'})
  const parts=cloud.parts.map(({id})=>id+' · '+cloud.partNames[id])
  write('NOTES.md','# Planetario\n\n'+parts.join('\n\n')+'\n')
  const {count}=writeParticleRows(root,model,rows)
  const size=[960,540],fps=24
  for(const [name,acts] of Object.entries(works)){
   const shots=acts.map(([name,effect,camera],i)=>({
    name,source:model,count,from:i*2,material:'original',effect,camera
   }))
   // Only the stock effects are used. Do not load presets from other projects.
   const {data}=await compileParticleVideo(root,root,{video:{size,fps,duration:4},shots})
   write(name+'.json',JSON.stringify(data,null,2)+'\n')
  }
  const shots=['alba','orbita','alba','orbita'].map((work,i)=>({
   id:'s'+(i+1),work,first:i<2?0:48,frames:48,off:false
  }))
  const sequence=validateSequence({schema:'roccia.monitor/1',fps,size,fixed,shots})
  saveDraft(root,draft,0,sequence)
  return {project,work:'alba',draft,model}
 }catch{
  throw Error(created?'Monitor · Esempio incompleto. I file già creati sono conservati in '+project+'.':
   'Monitor · Impossibile creare il progetto di esempio. Verifica la cartella dei progetti.')
 }
}
