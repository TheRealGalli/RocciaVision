// An explicit numeric fragment can move between projects. No file resolver,
// scene research, project identifiers, imported meshes, cues or media travel.
import {recipes} from './archive.js'
import {makeMesh} from './geometry.js'
import {createShader} from './shade.js'
import {poses} from './transforms.js'
import {cameraAt} from './cinema.js'
import {run as strands} from './strands.js'
import {particleCatalog} from '../particles.js'

const check=(v,msg)=>{if(!v)throw Error('Studio recipe: '+msg)}
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
function keys(o,allowed){
 check(record(o)&&Object.keys(o).every(k=>allowed.includes(k)),'unexpected parameter')
}
const id=s=>typeof s==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(s)&&!(s in Object.prototype)
const scalars=v=>Number.isFinite(v)||typeof v==='boolean'||
 Array.isArray(v)&&v.length<=256&&v.every(x=>Number.isFinite(x)||Array.isArray(x)&&x.length===3&&x.every(Number.isFinite))
const fields={
 geometry:'type size radius segments height innerRadius points closed round bevelSegments',
 material:'color metalness roughness emission anisotropy brushed brushAxis',
 light:'position color power',
 motion:'start end offset spin',
 camera:'track',
 strands:'points duration start growth bundles strands samples spread width radius twist speed color endColor intensity pulse frequency',
 environment:'environment ambient'
}
const camera={eye:[0,0,3],target:[0,0,0],up:[0,1,0],fov:42}
function fragment({kind,params}){
 check(typeof kind==='string'&&Object.hasOwn(fields,kind),'unknown kind')
 keys(params,fields[kind].split(' '))
 check(Buffer.byteLength(JSON.stringify(params))<=65536,'parameters exceed 64 KiB')
 let units='m, s, deg',dependencies=[]
 if(kind==='camera'){
  check(Array.isArray(params.track)&&params.track.length<=256,'invalid track')
  for(const key of params.track){
   keys(key,['eye','target','time','fov','up','roll'])
   check(Object.values(key).every(scalars),'numeric keyframes only')
  }
  cameraAt(params.track,0)
 }else if(kind==='environment'){
  check(id(params.environment)&&params.environment!=='model','expected a procedural environment')
  const {parameters}=particleCatalog(null,{controls:params.environment})
  keys(params.ambient,Object.keys(parameters))
  check(Object.values(params.ambient).every(Number.isFinite),'numeric ambient controls only')
  dependencies=['particle_catalog/'+params.environment]
  units='particle_catalog.controls'
 }else{
  for(const [k,v] of Object.entries(params)){
   if(k==='type')check(['box','cylinder','ring','sphere','sweep'].includes(v),'procedural primitives only')
   else if(k==='color'||k==='endColor')check(typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v),'expected #rrggbb')
   else check(scalars(v),'expected numbers')
  }
  if(kind==='geometry')makeMesh(params)
  if(kind==='material')createShader({camera})([0,0,0],[0,0,1],params)
  if(kind==='light')createShader({camera,lights:[params]})
  if(kind==='motion')poses([{id:'part',mesh:'shape',material:'surface',motion:params}],0)
  if(kind==='strands'){
   const {start=0,...layer}=params
   check(Number.isFinite(start)&&start>=0&&start<=300,'invalid start')
   strands({...layer,time:0})
   units='m, s, turns, Hz'
  }
 }
 return {kind,params,units,dependencies,version:1}
}
export function readRecipe(ref){
 keys(ref,['project','name','revision','overrides'])
 const {project,name,revision,overrides={}}=ref
 check(Number.isSafeInteger(revision),'pin recipe revision')
 const {kind,params}=recipes.load(project,name,revision)
 check(record(overrides),'overrides must be an object')
 return fragment({kind,params:{...params,...overrides}})
}
export function saveRecipe({project,name,input,recipe}){
 check((input!==undefined)!==(recipe!==undefined),'choose input or a pinned recipe')
 if(input!==undefined)keys(input,['kind','params'])
 const value=input!==undefined?fragment(input):readRecipe(recipe)
 return {...recipes.save(project,name,value),kind:value.kind}
}
export function applyRecipes(scene,refs){
 check(Array.isArray(refs)&&refs.length<=16,'up to 16 bindings')
 const result=structuredClone(scene)
 for(const {target,...ref} of refs){
  const {kind,params}=readRecipe(ref)
  if(kind==='environment')throw Error('Use readRecipe and pass params to particle_video')
  if(kind==='geometry'||kind==='material'){
   const group=result[kind==='geometry'?'meshes':'materials']??={}
   check(id(target)&&Object.hasOwn(group,target),'select an existing geometry or material')
   group[target]=params
  }else if(kind==='motion'){
   const part=result.instances?.find(i=>i.id===target)
   check(id(target)&&part,'select an explicit instance')
   part.motion=params
  }else{
   check(target===undefined,'unexpected target')
   if(kind==='camera'){
    result.cameraTrack=params.track
    delete result.camera
   }else if(kind==='light')(result.lights??=[]).push(params)
   else (result.strands??=[]).push(params)
  }
 }
 return result
}
