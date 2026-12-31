// One private stdio process. Keep only serialized data, never handles to tools,
// mutable recipes, file names to reopen, or paths to on-disk cache entries.
import {randomBytes} from 'node:crypto'
import {pointer,resolve,fitsPath} from './ai-view.js'

const MiB=1024*1024
export function memory({maxBytes=16*MiB,maxEntries=32,ttl=15*60*1000,now=Date.now}={}){
 const entries=new Map()
 let used=0
 function drop(ref){
  used-=entries.get(ref).size
  entries.delete(ref)
 }
 function prune(){
  const time=now()
  for(const [ref,item] of entries)if(time>=item.expires)drop(ref)
 }
 function get(ref){
  prune()
  const item=entries.get(ref)
  if(!item)throw Error('Unknown or expired ref. Use one from this server process or resend args.')
  return item
 }
 function put(tool,args,result,images=[]){
  // Reading one camera must not decode a deferred contact sheet. Likewise
  // a correction only needs the original arguments, never the whole report.
  const input=JSON.stringify(args),output=JSON.stringify(result)
  const size=Buffer.byteLength(input)+Buffer.byteLength(output??'')+
    images.reduce((sum,b)=>sum+Buffer.byteLength(JSON.stringify(b)),0)+Buffer.byteLength(tool)
  const payload={tool,input,output,images}
  if(size>maxBytes)return null
  prune()
  while(entries.size>=maxEntries||used+size>maxBytes)drop(entries.keys().next().value)
  const ref=randomBytes(9).toString('base64url')
  entries.set(ref,{payload,size,expires:now()+ttl})
  used+=size
  return ref
 }
 // Drafts and failed calls have args but no result. Do not silently substitute the input.
 function read(ref){
  const {tool,input,output,images}=get(ref).payload
  const entry={tool,images,get args(){return JSON.parse(input)}}
  if(output!==undefined)Object.defineProperty(entry,'result',{get:()=>JSON.parse(output)})
  return entry
 }
 return {put,read}
}
export function select(entry,input,path=''){
 if(!input&&!Object.hasOwn(entry,'result'))throw Error('No result. Use input:true to inspect the stored arguments.')
 return resolve(input?entry.args:entry.result,path)
}

const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
function apply(root,edit,value){
 const keys=pointer(edit.path)
 if(!keys.length){
  if(edit.remove||!isObject(value))throw Error('The root must be an arguments object')
  return value
 }
 const key=keys.pop()
 let parent=root
 for(const part of keys){
  if((!isObject(parent)&&!Array.isArray(parent))||!Object.hasOwn(parent,part)||
    (Array.isArray(parent)&&part==='length'))throw Error('Missing parent in '+edit.path)
  parent=parent[part]
 }
 if(Array.isArray(parent)){
  if(key==='-'&&!edit.remove)parent.push(value)
  else{
   if(!/^(0|[1-9]\d*)$/.test(key)||Number(key)>=parent.length)throw Error('Use an existing array index or append with /-')
   if(edit.insert)parent.splice(Number(key),0,value)
   else if(edit.remove)parent.splice(Number(key),1)
   else parent[key]=value
  }
 }else{
  if(edit.insert)throw Error('Insert needs an array index')
  if(!isObject(parent))throw Error('Expected object or array at parent of '+edit.path)
  if(edit.remove){
   if(!Object.hasOwn(parent,key))throw Error('Cannot remove missing '+edit.path)
   delete parent[key]
  }else Object.defineProperty(parent,key,{value,writable:true,enumerable:true,configurable:true})
 }
 return root
}

// One common prefix for related changes. Each tuple counts as one ordinary
// edit, even when mixed with copies. Indices refer to the current array.
function* operations(edits){
 let count=0
 for(const edit of edits){
  const {ops,path}=edit
  if(ops!==undefined&&(!Array.isArray(ops)||!ops.length||
     Object.keys(edit).some(k=>k!=='path'&&k!=='ops')))
   throw Error('Use path and a non-empty ops list alone.')
  count+=ops?.length??1
  if(count>40)throw Error('Use at most 40 changes including ops.')
  if(!ops){yield edit;continue}
  if(typeof path!=='string'||!fitsPath(path))throw Error('Use an ops path up to 640 JSON bytes.')
  for(const tuple of ops){
   if(!Array.isArray(tuple)||tuple.length<1||tuple.length>3||
      typeof tuple[0]!=='string'||!tuple[0].startsWith('/')||
      (tuple.length===3&&tuple[2]!=='insert'))
    throw Error('Use ["/key",value], ["/key"] to remove or ["/0",value,"insert"] in ops.')
   const target=path+tuple[0]
   if(!fitsPath(target))throw Error('Combined ops path exceeds 640 JSON bytes.')
   if(tuple.length===1)yield {path:target,remove:true,grouped:true}
   else yield {path:target,value:tuple[1],insert:tuple.length===3,grouped:true}
  }
 }
}

// Edits operate on an isolated copy. No partially applied change reaches a tool.
// Limit expansion by reference before building a large repeated argument tree.
export function prepare(store,{tool,args={},base,edits=[]}){
 let root=edits.length?structuredClone(args):args
 if(base!==undefined){
  const original=store.read(base)
  if(original.tool!==tool)throw Error('base belongs to '+original.tool+'. To copy one value use an edit with from.')
  root={...original.args,...root}
 }
 let copied=0
 const sources=new Map()
 for(const edit of operations(edits)){
  const hasValue=Object.hasOwn(edit,'value'),copy=edit.from!==undefined
  if([hasValue,copy,edit.remove===true].filter(Boolean).length!==1||
    (!copy&&(edit.at!==undefined||edit.input!==undefined)))
   throw Error('Each edit needs exactly one of value, remove:true or from (with optional at and input)')
  let value=edit.value
  if(copy){
   const key=(edit.input?'input:':'result:')+edit.from
   if(!sources.has(key))sources.set(key,select(store.read(edit.from),edit.input))
   value=resolve(sources.get(key),edit.at??'')
   copied+=Buffer.byteLength(JSON.stringify(value))
   if(copied>8*MiB)throw Error('Copy at most 8 MiB per call. Select a smaller field with at.')
  }
  // Later edits may change a nested member of a literal or copied value.
  const isolate=copy||edits.length>1||edit.grouped
  const next=isolate&&value!==null&&typeof value==='object'?structuredClone(value):value
  try{root=apply(root,edit,next)}
  catch(error){
   if(!edit.grouped||error.message.includes(edit.path))throw error
   throw Error(edit.path+': '+error.message)
  }
 }
 return root
}
