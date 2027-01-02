// Retouch the complete source, including rows omitted from the monitor sample.
// Keep the original point IDs and all attributes. A positive uniform scale
// and a translation leave the unit normals unchanged.
import fs from 'node:fs'
import path from 'node:path'
import {randomBytes} from 'node:crypto'
import {packHeader,visitParticlePack,publishExclusive} from '../particle-pack.js'
import {particleEncoder} from '../rvp-codec.js'

const check=(ok,message)=>{if(!ok)throw Error('Monitor · '+message)}
const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false})
function source(root,model){
 const invalid='Scegli un modello RVP originale dalla cartella assets.'
 check(typeof root==='string'&&root&&stat(path.resolve(root))?.isDirectory()&&
  typeof model==='string'&&/^assets\/[^./\\:\x00-\x1f][^/\\:\x00-\x1f]*\.rvp$/i.test(model)&&
  model.startsWith('assets/'),invalid)
 const folder=path.join(fs.realpathSync(root),'assets')
 check(stat(folder)?.isDirectory(),invalid)
 const file=path.join(folder,path.basename(model)),info=stat(file)
 check(info?.isFile()&&info.nlink===1,invalid)
 check(packHeader(file).count<=1_000_000,'Limite di un milione di punti per il ritocco.')
 return file
}

export function retouch(root,{model,part,identity:expected,scale=1,dx=0,dy=0,dz=0}={}){
 const offset=[dx,dy,dz]
 check(Number.isInteger(part)&&part>=0&&part<=0xffffff,'Seleziona una parte.')
 check(Number.isFinite(scale)&&scale>=.1&&scale<=3,'Scegli una scala tra 10% e 300%.')
 check(offset.every(v=>Number.isFinite(v)&&Math.abs(v)<=1800),'Spostamento fuori scala.')
 const unchanged='Nessun punto spostato. Cambia la scala o la posizione.'
 check(scale!==1||offset.some(v=>v!==0),unchanged)

 // Two bounded passes keep memory independent of point count. Compare the
 // validated identities before the new file becomes visible to the project.
 const file=source(root,model),center=[0,0,0]
 let selected=0
 const {identity,count}=visitParticlePack(file,undefined,rows=>{
  for(let i=0;i<rows.length;i+=12)if(rows[i+11]===part){
   selected++
   for(let k=0;k<3;k++)center[k]+=rows[i+k]
  }
 })
 if(expected!==undefined)check(identity===expected,'La geometria è cambiata. Riapri il modello prima di salvarne una copia.')
 check(selected,'Parte assente dal modello.')
 for(let k=0;k<3;k++)center[k]/=selected
 const name='ritocco-'+randomBytes(10).toString('hex')+'.rvp'
 const changed='Modello modificato nel frattempo. Riaprilo e riprova.'
 check(source(root,model)===file,changed)
 publishExclusive(path.join(path.dirname(file),name),fd=>{
  const encoder=particleEncoder(fd,count,'raw')
  let moved=false
  const next=visitParticlePack(file,undefined,rows=>{
   for(let i=0;i<rows.length;i+=12)if(rows[i+11]===part){
    for(let k=0;k<3;k++){
     const v=rows[i+k]
     const value=Math.fround(v+(scale-1)*(v-center[k])+offset[k])
     check(Math.abs(value)<=900,'La parte supera i limiti del modello (±900). Riduci scala o spostamento.')
     if(value!==v){rows[i+k]=value;moved=true}
    }
   }
   encoder.write(rows)
  })
  check(next.identity===identity,changed)
  check(moved,unchanged)
  encoder.finish()
 })
 return {model:'assets/'+name,count}
}
