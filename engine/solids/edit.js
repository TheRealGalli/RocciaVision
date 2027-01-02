import {types} from 'node:util'
import {normalizeScene} from './schema.js'
import {sceneAt} from './motion.js'
import {exposureTime} from './camera-check.js'
import {list, number} from './schema-values.js'
import {record,staticEdits} from './bindings.js'
import {run as plan} from '../toolkit/revision.js'

function array(v,lo,hi,key){
  if(types.isProxy(v))throw TypeError('Expected JSON for '+key)
  return list(v,lo,hi,'edit.'+key)
}

// Capture only bounded JSON data before the asynchronous revision read.
// This also protects direct JS callers who reuse their local request object.
function field(v){
  if(typeof v==='number'||typeof v==='string')return v
  const vec=array(v,2,3,'vector')
  if(!vec.every(Number.isFinite))throw TypeError('edit: expected a numeric vector')
  return vec.slice()
}

function snapshot(edit){
  if('set' in edit){
    edit.set=record(edit.set,'edit.set')
    for(const key of Object.keys(edit.set))edit.set[key]=field(edit.set[key])
  }
  edit.removeTracks='removeTracks' in edit?array(edit.removeTracks,1,64,'removeTracks').slice():[]
  let remaining=65536
  edit.tracks='tracks' in edit?array(edit.tracks,1,64,'tracks').map(raw=>{
    const track=record(raw,'edit.tracks entry',['path','keys','ease'])
    track.keys=array(track.keys,1,Math.min(remaining,18001),'keys').map(pair=>{
      const [time,value]=array(pair,2,2,'key')
      return [number(time,0,300,'edit.key time'),field(value)]
    })
    remaining-=track.keys.length
    return track
  }):[]
}

// The revision is mandatory. A concurrent save must never silently change
// the source between a dry run, a preview and the final append.
export async function applyEdit(store,input){
  const edit=record(input,'edit',['revision','set','tracks','removeTracks'])
  const basedOn=number(edit.revision,1,999999,'edit.revision',true)
  if(!('set' in edit||'tracks' in edit||'removeTracks' in edit))
    throw TypeError('edit needs set, tracks or removeTracks')
  snapshot(edit)
  const before=normalizeScene(await store.load(basedOn))
  const tracks=new Map(before.tracks.map(t=>[t.path,t]))
  const changed=new Set()
  for(const path of edit.removeTracks){
    if(!tracks.delete(path))throw TypeError('edit.removeTracks: unknown or repeated track')
    changed.add(path)
  }
  for(const track of edit.tracks){
    if(typeof track.path!=='string'||changed.has(track.path))
      throw TypeError('edit.tracks: missing, repeated or removed path')
    if(!('ease' in track)&&tracks.has(track.path))track.ease=tracks.get(track.path).ease
    tracks.set(track.path,track)
    changed.add(track.path)
  }
  const next=[...tracks.values()]
  const scene='set' in edit ? staticEdits(before,edit.set,next) : normalizeScene({...before,tracks:next})
  return {scene,before,basedOn,unchanged:JSON.stringify(before)===JSON.stringify(scene)}
}

export function editImpact({scene:after,before},{seconds=0,temporal=1,shutter=.5}){
  number(temporal,1,8,'temporal',true)
  number(shutter,0,1,'shutter')
  number(seconds,0,after.duration,'seconds')
  // A requested still can fall between the film samples checked by validate.
  // Never reject a repair just because the original camera was singular.
  const samples=shutter?temporal:1
  for(let k=0;k<samples;k++)
    sceneAt(after,exposureTime(seconds,k,samples,shutter,after.fps,after.duration))
  // The timeline is independent of the still time. Beyond the original cut
  // no older photo or viewpoint at this time can be assumed to exist.
  const newTime=seconds>before.duration
  let report
  try { report=plan({before,after,seconds:newTime?0:seconds,temporal,shutter}) }
  catch(e){
    if(!(e instanceof RangeError && e.message.startsWith('camera @ ')))throw e
    return {unavailable:true,reason:'Source revision: '+e.message}
  }
  const {solids,geometry,timeline:{frames},output}=report
  return {model:newTime?'regenerate':solids.model,photo:newTime?'regenerate':solids.photo,
    ...(newTime?{newTime:true}:{}),film:output.action,seconds,temporal,shutter,
    changedGeometry:geometry.regenerate.length,frames:frames.count,regenerate:frames.regenerate.slice(0,32),
    truncated:frames.regenerate.length>32}
}
