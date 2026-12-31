// Compile named drawing passes into one native point cloud. Stable part IDs
// are assigned before filtering so an isolated detail keeps its rig.
import {compileParticleMotion} from './core/particle-motion.js'
import {strokeCloud} from './stroke-cloud.js'

const fail=message=>{throw Error('strokeLayers: '+message)}
function fields(value,allowed,where){
 if(!value||typeof value!=='object'||Array.isArray(value))fail(where+' must be an object')
 for(const key of Object.keys(value))if(!allowed.includes(key))fail(where+' unknown field '+key)
}
const style=['width','color','density']
const groupFields=['name','strokes','visible','motion',...style]

export function prepareStrokeLayers(layer,report){
 const source=layer?.source
 if(source?.strokeLayers===undefined)return layer
 fields(source,['strokeLayers','solo'],'source')
 if(layer.set!==undefined&&(!layer.set||typeof layer.set!=='object'||Array.isArray(layer.set)))fail('set must be an object')
 const {strokeLayers:groups,solo}=source
 if(!Array.isArray(groups)||!groups.length||groups.length>64)fail('use 1..64 named layers')
 const ids=new Map(),selected=new Set(),motion=[],strokes=[],hidden=[],info=[]
 let total=0
 for(const [part,g] of groups.entries()){
   fields(g,groupFields,'layer '+part)
   if(typeof g.name!=='string'||!g.name.trim()||g.name!==g.name.trim()||g.name.length>64||ids.has(g.name))
     fail('layer '+part+' needs a unique name of 1..64 characters')
   ids.set(g.name,part)
   if(g.visible!==undefined&&typeof g.visible!=='boolean')fail(g.name+' visible must be boolean')
   if(g.density!==undefined&&(!Number.isFinite(g.density)||g.density<.01||g.density>100))fail(g.name+' density must be 0.01..100')
   if(g.width!==undefined&&(!Number.isFinite(g.width)||g.width<0||g.width>90))fail(g.name+' width must be 0..90')
   if(g.color!==undefined&&(typeof g.color!=='string'||!/^#[0-9a-f]{6}$/i.test(g.color)))fail(g.name+' color must be #rrggbb')
   if(!Array.isArray(g.strokes)||!g.strokes.length)fail(g.name+' needs strokes')
   total+=g.strokes.length
   if(total>512)fail('use up to 512 strokes across layers')
 }
 if(solo!==undefined){
   if(!Array.isArray(solo)||!solo.length||solo.length>groups.length||new Set(solo).size!==solo.length||
     solo.some(key=>!ids.has(key)))fail('solo needs a list of distinct layer names')
 }
 for(const [part,g] of groups.entries()){
   const {name}=g,visible=g.visible!==false&&(!solo||solo.includes(name))
   if(visible)selected.add(name)
   const params=Object.fromEntries(style.filter(k=>g[k]!==undefined).map(k=>[k,g[k]]))
   for(const line of g.strokes){
     if(!line||typeof line!=='object'||Array.isArray(line)||line.part!==undefined)
       fail(name+' needs strokes without part, assigned by layer order')
     const target=visible?strokes:hidden
     target.push({...line,...params,part})
   }
   if(g.motion!==undefined){
     fields(g.motion,['parent','pivot','rotate','shift','scale'],name+'.motion')
     const joint={...g.motion,name,firstPart:part}
     if(joint.parent!==undefined){
       if(!ids.has(joint.parent))fail(name+' unknown parent')
       // A static parent contributes the identity and needs no GPU slot.
       if(groups[ids.get(joint.parent)].motion===undefined)delete joint.parent
     }
     motion.push(joint)
   }
   if(report)info.push({name,part,visible,density:g.density??1,color:g.color??null,width:g.width??null,
     strokes:g.strokes.length,motion:g.motion??null})
 }
 if(!selected.size)fail('no visible layer')
 // Check unused drawing passes too. Visible passes are validated by the
 // normal particles pipeline. Never allocate a second point buffer here.
 if(hidden.length)strokeCloud({strokes:hidden},0)
 const set={...layer.set}
 if(motion.length){
   if(set.motion!==undefined)fail('choose layer motion or set.motion')
   const joints=compileParticleMotion(motion,'strokeLayers.motion')
   // Child first, so an invisible ancestor can in turn require its parent.
   for(let i=joints.length-1;i>=0;i--){
     const {name,parent}=motion[joints[i].id]
     if(parent!==undefined&&selected.has(name))selected.add(parent)
   }
   const active=motion.filter(j=>selected.has(j.name))
   if(active.length)set.motion=active
 }
 if(report)Object.assign(report,{partsByName:Object.fromEntries(ids),strokeLayers:info})
 return {...layer,source:{strokes,coverParts:true},set}
}
