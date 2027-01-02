// Read-only preview. Only P.songs() can nominate a project and a ready
// version. A browser supplies an opaque catalogue ID, never a path.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'

const info=file=>fs.lstatSync(file,{throwIfNoEntry:false})
const directory=file=>info(file)?.isDirectory()
function regular(file){
 const stat=info(file)
 return stat?.isFile()&&stat.nlink===1
}
const label=s=>typeof s==='string'&&s.trim()&&s.length<=255&&!/[\x00-\x1f\x7f/\\]/.test(s)
const formats=['mix.wav','mix.flac','mix.mp3','mix.m4a']

function projectRoot(song){
 const {folder,name}=song
 if(typeof folder!=='string'||!path.isAbsolute(folder)||!label(name)||path.basename(folder)!==name)return
 // Check every directory from progetti onward, including nested collections.
 const parts=folder.split(path.sep),base=parts.indexOf('progetti')
 if(base<0||parts.length-base<2||parts.length-base>4)return
 let dir=folder
 for(let i=parts.length-1;i>=base;i--){
  if(!directory(dir))return
  dir=path.dirname(dir)
 }
 if(!regular(path.join(folder,'project.json'))||!directory(path.join(folder,'arrangements'))||
    !directory(path.join(folder,'renders')))return
 return fs.realpathSync(folder)
}

function* catalogue(P,wanted){
 let songs
 try{songs=P.songs()}catch(error){
  // Audio is optional. A missing explicit library must never trigger a
  // fallback search. Keep ambiguous and incomplete installations visible.
  if(process.env.ROCCIA_MUSIC_DIR&&error?.message?.startsWith('ROCCIA_MUSIC_DIR is '))return
  throw Error('Monitor · Verifica la cartella di Roccia Audio')
 }
 for(const song of songs){
  if(!Array.isArray(song.ready)||!song.ready.length)continue
  let root
  try{root=projectRoot(song)}catch{continue}
  if(!root)continue
  for(const version of song.ready){
   if(typeof version!=='string'||!/^v[1-9]\d*$/.test(version))continue
   const id=createHash('sha256').update(root).update('\0'+version).digest('hex').slice(0,32)
   if(wanted&&id!==wanted)continue
   const dir=path.join(root,'renders',version)
   try{
    if(!regular(path.join(root,'arrangements',version+'.json'))||!directory(dir))continue
    for(const format of formats){
     const file=path.join(dir,format),stat=info(file)
     if(!stat?.isFile()||stat.nlink!==1||!stat.size)continue
     const project=song.name,title=label(song.title)?song.title:project
     yield {row:{id,title,project,version},file}
     break
    }
   }catch{continue} // A project may disappear between discovery and the request.
  }
 }
}

export function listAudio(P){
 return Array.from(catalogue(P),entry=>entry.row)
}

export function audioFile(P,id){
 if(typeof id==='string'&&/^[a-f0-9]{32}$/.test(id)){
  for(const entry of catalogue(P,id))return entry.file
 }
 throw Error('Monitor · Mix non disponibile per questa versione')
}
