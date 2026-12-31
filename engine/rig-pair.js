import fs from 'node:fs'
import {inside} from './scenefile.js'
import {cloudPosePair} from './cloud.js'
import {encodeBlocks,exactUpperBound} from './rvp-codec.js'
import {writeParticleRows} from './particle-pack.js'

export async function rigPair(base,{source,name,from=0,to,count=32768,curves,aliases,path='auto',storage='exact'}={}){
  if(!['exact','raw'].includes(storage))throw Error('rig_pair: storage must be exact or raw for persistent anchors')
  if(typeof name!=='string'||!/^[a-zA-Z0-9_-]{1,60}$/.test(name))
    throw Error('rig_pair: use 1 to 60 letters, digits, - or _ in name')
  const assets=inside(base,'assets','rig_pair')
  const outputs=['a','b'].map(suffix=>'assets/'+name+'-'+suffix+'.rvp')
  for(const file of outputs){
    if(fs.lstatSync(inside(base,file,'rig_pair'),{throwIfNoEntry:false}))
      throw Error('rig_pair: '+file+' already exists. Choose another name')
  }
  const {start,target,via,midpoint,face,seconds,moved,maxTravel,meanTravel}=
    await cloudPosePair(base,source,{from,to,count,curves,aliases,path})
  const files=[]
  if(via){
    const file='assets/'+name+'-mid.rvp'
    if(fs.lstatSync(inside(base,file,'rig_pair'),{throwIfNoEntry:false}))
      throw Error('rig_pair: '+file+' already exists. Choose another name')
    outputs.push(file)
  }
  // An out-and-back motion can use the same cloud at both ends. Compare
  // the complete float payload, including material and normals, without copies.
  const poses=via?[start,target,via]:[start,target]
  const bytesOf=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
  const unique=[],paths=[]
  for(const [i,rows] of poses.entries()){
    const same=storage==='exact'&&unique.find(p=>bytesOf(p.rows).equals(bytesOf(rows)))
    if(!same)unique.push({file:outputs[i],rows})
    paths.push(same?same.file:outputs[i])
  }
  if(fs.statfsSync){
    const disk=fs.statfsSync(assets),available=disk.bavail*disk.bsize
    const raw=unique.length*(48+start.byteLength)
    // Only measure compressed sizes in advance if the raw estimate is tight.
    if(storage==='exact'&&available<unique.length*exactUpperBound(count)){
      if(available<unique.reduce((n,p)=>n+encodeBlocks(undefined,p.rows,storage),0))
        throw Error('rig_pair: insufficient disk space for compressed poses')
    }else if(available<raw)throw Error('rig_pair: insufficient disk space for poses')
  }
  try{
    for(const {file,rows} of unique)files.push(writeParticleRows(base,file,rows,{storage}))
  }catch(error){
    for(const written of files)fs.unlinkSync(inside(base,written.file,'rig_pair'))
    throw error
  }
  const [a,b,mid]=paths
  return {
    source,from,to,seconds,count,...(face?{face}:{}),moved,maxTravel,meanTravel,
    storage,bytes:files.reduce((sum,f)=>sum+f.bytes,0),files,...(mid?{midpoint}:{}),
    shot:{source:a,target:b,count,...(midpoint?.phase!==undefined?{effect:'still'}:{}),
      set:{paired:true,...(mid?{midPose:mid}:{}),...(midpoint?.phase!==undefined?{midAt:midpoint.phase}:{})}},
    ...(moved||midpoint?.maxDeviation>.001||midpoint?.maxNormalChange>.01?{}:{warning:'No measurable displacement. Animation loops at its duration. Check both times.'}),
    next:midpoint?.phase!==undefined?
      'Use this shot in particle_video. Set shot.cue.at to shot.set.midAt to align the intermediate pose with a nearby musical accent.':
      'Use the complete shot in particle_video. Keep the paired files together. Inspect the turn at 25%, 50% and 75%.'
  }
}
