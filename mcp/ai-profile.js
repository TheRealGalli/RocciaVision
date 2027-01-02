// Alternate discovery only. Original names still call the original functions.
// A compact run is one invocation in the regular stdio queue, never a batch.
import {inspectArguments} from './ai-validate.js'
import {compareRuns} from './ai-diff.js'
import {valid} from './stdio.js'
import {helpTool} from './ai-help.js'
import {selection,checkView,columnPage} from './ai-view.js'
import {memory,prepare,select} from './ai-memory.js'

const string={type:'string'},boolean={type:'boolean'}
// Both tools publish the same selectors. Describe them together and keep
// the complete inline schemas for clients that do not resolve references.
const selectors='Use JSON Pointer path or pick list. keys lists field names.'
const page={
 path:string,pick:{type:'array',minItems:1,maxItems:8,items:string},keys:boolean,
 offset:{type:'integer',minimum:0},limit:{type:'integer',minimum:1}
}
const edits={type:'array',minItems:1,maxItems:40,items:{
 type:'object',additionalProperties:false,required:['path'],
 properties:{path:string,value:{},remove:boolean,from:string,at:string,input:boolean,
  ops:{type:'array',minItems:1,maxItems:40,items:{type:'array',items:{},minItems:1,maxItems:3}}}
},description:'40 ordered JSON Pointer edits max. Use value, remove:true, from:ref (optional at/input) or ops under path. ["/x",v] sets, ["/x"] removes, ["/0",v,"insert"] inserts. /- appends.'}
function tool(name,description,properties,required,run,readOnly){
 return {name,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  annotations:{readOnlyHint:readOnly,destructiveHint:!readOnly,openWorldHint:!readOnly},run}
}
const INSTRUCTIONS='Local Vision. Use vision_run tool vision_studio with op plan and guide studio11 for visuals and edits. For Studio use op compare then preflight. Use vision_help for tool names and fields. vision_run executes one tool unless validateOnly:true. Check its permissions and effects first. Use guide with topic start, then particles and direction for 3D. Use section index then a heading. Keep models in 3D. Inspect particle_catalog, preview with vision_preview, save only the chosen particle_video. Check quality and delivery. Keep masters. No external actions without permission. For a correction reuse base with edits. Refs are temporary in this process. See guide ai.'

function textValue(text){
 try{return JSON.parse(text)}catch{return text}
}
// A selective read must not silently mask failed checks or warnings on write.
function notices(result){
 if(!result||typeof result!=='object')return
 const flags={}
 for(const key of ['warnings','issues','errors']){
  if(Array.isArray(result[key])&&result[key].length)flags['/'+key]=result[key].length
 }
 for(const key of ['pass','ok','complete']){
  if(result[key]===false)flags['/'+key]=false
 }
 if(typeof result.quality?.status==='string')flags['/quality/status']=result.quality.status
 if(Object.keys(flags).length)return flags
}
function checkArgs(schema,args){
 const problems=[]
 valid(schema,args,'',(where,reason)=>{
  if(problems.length===6)throw Error(problems.join('\n')+'\nMore fields need correction.')
  problems.push((where||'args').slice(0,120)+': '+(reason.length>180?reason.slice(0,177)+'...':reason))
 })
 if(problems.length)throw Error(problems.join('\n'))
}

export function aiProfile(tools,txt,store=memory()){
 const byName=new Map(tools.map(t=>[t.name,t]))
 const help=helpTool(tools,txt)
 const get=tool('vision_get','Read result by ref (input:true for args). '+selectors+
  ' full skips paging. image index starts at 0. compare takes earlier ref (12 changes max). Use page.next or next as offset.',
  {ref:string,input:boolean,...page,full:boolean,image:{type:'integer',minimum:0},
   columns:{type:'array',items:string,minItems:1,maxItems:8,
    description:'Scalar or break part IDs per row. # is index. Up to 64 rows.'},compare:string,
   numeric:{type:'object',additionalProperties:false,required:['abs','rel'],
    description:'With compare, ignore gaps <= max(abs, rel * max(|a|,|b|)). Check complete.',
    properties:{abs:{type:'number',minimum:0},rel:{type:'number',minimum:0},maxNodes:{type:'integer',minimum:1,maximum:32768}}}},['ref'],a=>{
   if(a.columns!==undefined){
    if(Object.keys(a).some(k=>!['ref','input','path','columns','offset','limit'].includes(k)))
     throw Error('Use columns with ref, optional input, path, offset and limit only.')
    return [txt(columnPage(select(store.read(a.ref),a.input),a))]
   }
   if(a.compare!==undefined)return [txt(compareRuns(store,a))]
   if(a.numeric!==undefined)throw Error('Use numeric only with compare.')
   const entry=store.read(a.ref)
   if(a.image!==undefined){
    if(Object.keys(a).some(k=>!['ref','image'].includes(k))||!entry.images[a.image])throw Error('Use ref and an available deferred image index only.')
    return [entry.images[a.image]]
   }
   checkView(a)
   return [txt(selection(select(entry,a.input),a))]
  },true)
 const run=tool('vision_run','Run one tool. May write files or access services. base reuses input by ref. args replaces top-level fields before edits. Returns ref. '+selectors+
  ' deferImages delays images until vision_get. validateOnly checks structure without execution and allows groupErrors (40 paths max).',
  {tool:string,args:{type:'object'},base:string,edits,...page,deferImages:boolean,
   groupErrors:boolean,validateOnly:boolean},['tool'],async a=>{
   const target=byName.get(a.tool)
   if(!target)throw Error('Unknown tool. Use vision_help with query or omit query for names.')
   if(a.validateOnly!==undefined&&typeof a.validateOnly!=='boolean')throw Error('Use validateOnly:true or false.')
   if(a.groupErrors!==undefined&&(!a.validateOnly||typeof a.groupErrors!=='boolean'))
    throw Error('Use boolean groupErrors only with validateOnly:true.')
   if(a.validateOnly){
    // Exit before tool dispatch. Store only input, even for an invalid draft.
    if(Object.keys(a).some(k=>!['tool','args','base','edits','validateOnly','groupErrors'].includes(k)))
     throw Error('validateOnly accepts tool, args, base, edits and groupErrors. Read the draft with vision_get input:true.')
    const args=prepare(store,a)
    const report=inspectArguments(target.inputSchema,args,a.groupErrors)
    const ref=store.put(target.name,args)
    if(!ref)throw Error('Draft exceeds memory budget. No tool was executed.')
    return [txt({tool:target.name,ref,...report})]
   }
   checkView(a)
   const args=prepare(store,a)
   let blocks
   try{
    checkArgs(target.inputSchema,args)
    blocks=await target.run(structuredClone(args))
   }catch(error){
    const ref=store.put(target.name,args)
    const retry=ref?'base="'+ref+'"':'Resend args (too large for memory)'
    throw Error((error?.message||String(error))+'\n'+retry+' · vision_help tool="'+target.name+'"')
   }
   const texts=blocks.filter(b=>b.type==='text').map(b=>textValue(b.text))
   const result=texts.length===1?texts[0]:texts
   const images=a.deferImages?blocks.filter(b=>b.type==='image'):[]
   const ref=store.put(target.name,args,result,images)
   // Large results stay intact. Never report a successful write as failed or
   // force the client to repeat a side effect to recover a missing field.
   if(!ref)return [txt({ref:null,reason:'Over memory budget. Original content follows.'}),...blocks]
   const summary={ref}
   if(images.length)summary.images=images.length
   if(a.path||a.pick||a.keys||a.offset||a.limit)summary.notices=notices(result)
   try{Object.assign(summary,selection(result,a))}
   catch(error){summary.viewError=error.message+' Use vision_get with this ref.'}
   return [txt(summary),...blocks.filter(b=>b.type!=='text'&&(!a.deferImages||b.type!=='image'))]
  },false)
 const published=[help,run,get]
 return {INSTRUCTIONS,published,callable:[...published,...tools]}
}
