// Compare two cached JSON snapshots. No tool dispatch, filesystem or image
// access. Order matters for arrays (timelines, poses), not for object keys.
import {select} from './ai-memory.js'
import {budget,bytes,type,fitsPath,escape,size,checkView,resolve} from './ai-view.js'

function location(path,trail){
 for(const key of trail){
  if(String(key).length>640)return {pathOmitted:true}
  path+='/'+escape(String(key))
  if(path.length>640)return {pathOmitted:true}
 }
 return fitsPath(path)?{path}:{pathOmitted:true}
}

// Label an unchanged identity only. A replacement at the same index is
// not evidence that the two records describe the same moving part.
function identity(before,after){
 if(type(before)!=='object'||type(after)!=='object')return
 for(const keys of [['id'],['part'],['a','b'],['name']]){
  if(!keys.every(k=>Object.hasOwn(before,k)))continue
  if(keys.every(k=>Object.hasOwn(after,k)&&before[k]===after[k]&&
     ['number','string','null'].includes(type(before[k]))&&size(before[k],64)<=64))
    return Object.fromEntries(keys.map(k=>[k,before[k]]))
  return
 }
}

function display(row,side,value){
 if(value===undefined)return
 if(size(value,160)<=160){row[side]=value;return}
 const summary={type:type(value)}
 if(Array.isArray(value))summary.total=value.length
 if(typeof value==='string')summary.bytes=Buffer.byteLength(value)
 row[side+'Summary']=summary
}
function change(where,before,after){
 const op=before===undefined?'add':after===undefined?'remove':'replace'
 const row={...where,op}
 display(row,'before',before)
 display(row,'after',after)
 if(typeof before==='number'&&typeof after==='number'&&Number.isFinite(after-before))
  row.delta=after-before
 return row
}

// Keep only the current path. Build pointers and summaries only for visible
// differences. A false return stops traversal as soon as the page is full.
function walk(before,after,trail,emit,record,visit){
 if(visit&&!visit())return false
 if(before===after)return true
 if(trail.length>96)throw Error('Comparison too deep. Select a smaller subtree with path.')
 if(Array.isArray(before)&&Array.isArray(after)){
  const n=Math.min(before.length,after.length)
  for(let i=0;i<n;i++){
   if(!visit&&before[i]===after[i])continue
   trail.push(i)
   const pair=type(before[i])==='object'?[before[i],after[i]]:record
   if(!walk(before[i],after[i],trail,emit,pair,visit))return false
   trail.pop()
  }
  if(Math.abs(before.length-after.length)===1){
   if(visit&&!visit())return false
   trail.push(n)
   const more=emit(before[n],after[n],record)
   trail.pop()
   return more
  }
  if(before.length!==after.length)return emit(before,after,record,true)
 }else if(type(before)==='object'&&type(after)==='object'){
  for(const key in before){
   if(!Object.hasOwn(before,key))continue
   const other=Object.hasOwn(after,key)?after[key]:undefined
   if(!visit&&before[key]===other)continue
   trail.push(key)
   if(!walk(before[key],other,trail,emit,record,visit))return false
   trail.pop()
  }
  for(const key in after)if(Object.hasOwn(after,key)&&!Object.hasOwn(before,key)){
   if(visit&&!visit())return false
   trail.push(key)
   if(!emit(undefined,after[key],record))return false
   trail.pop()
  }
 }else return emit(before,after,record)
 return true
}

function rowFor(path,trail,left,right,record,resize){
 const where=location(path,trail)
 const row=resize?{...where,op:'resize',beforeLength:left.length,afterLength:right.length,
   firstExtra:Math.min(left.length,right.length)}:change(where,left,right)
 if(record)row.item=identity(...record)
 return row
}

function options(numeric){
 if(type(numeric)!=='object'||Object.keys(numeric).some(k=>!['abs','rel','maxNodes'].includes(k)))
  throw Error('Use numeric with abs, rel and optional maxNodes.')
 const {abs,rel,maxNodes=8192}=numeric
 if(![abs,rel].every(v=>Number.isFinite(v)&&v>=0))throw Error('Specify finite non-negative abs and rel. Use zero to disable either.')
 if(!Number.isSafeInteger(maxNodes)||maxNodes<1||maxNodes>32768)throw Error('maxNodes must be an integer from 1 to 32768.')
 return {abs,rel,maxNodes}
}

// Unlike the exact pager, finish the bounded pass after the visible page
// fills. Count only differences and retain just the first largest gap.
function numericPage(before,after,{path='',offset=0,limit=5},{abs,rel,maxNodes}){
 const counts={number:0,within:0,structure:0,boolean:0,string:0}
 const changes=[],trail=[]
 let visited=0,seen=0,max=null,maxTrail,largest=0,halfGap=0
 function visit(){
  if(visited===maxNodes)return false
  visited++
  return true
 }
 function emit(left,right,record,resize=false){
  let kind='structure'
  if(typeof left==='number'&&typeof right==='number'){
   const absolute=Math.abs(right-left),scale=Math.max(Math.abs(left),Math.abs(right))
   const overflow=!Number.isFinite(absolute)
   const relative=overflow?Math.abs(right/scale-left/scale):absolute/scale
   const within=absolute<=abs||relative<=rel
   // Two finite numbers of opposite signs can overflow on subtraction.
   const half=overflow?Math.abs(right/2-left/2):0
   if(absolute>largest||half>halfGap){
    largest=absolute
    halfGap=half
    maxTrail=trail.slice()
    max={absolute:overflow?null:absolute,relative,within,...(overflow?{overflow:true}:{})}
   }
   if(within){counts.within++;return true}
   kind='number'
  }else if(typeof left===typeof right&&['string','boolean'].includes(typeof left))kind=typeof left
  counts[kind]++
  if(seen++>=offset&&changes.length<limit)
   changes.push({...rowFor(path,trail,left,right,record,resize),kind})
  return true
 }
 const complete=walk(before,after,trail,emit,undefined,visit)
 if(offset&&offset>=seen)throw Error(complete?'offset outside changes. Total: '+seen:
  'offset outside the scanned portion. Narrow path or increase maxNodes.')
 if(max)Object.assign(max,location(path,maxTrail))
 const out={same:seen?false:complete?true:null,complete,visited,counts,max,changes}
 if(!complete)out.stop='maxNodes'
 if(offset+changes.length<seen)out.next=offset+changes.length
 // The maximum may be discovered after the page filled. Make room for it
 // without losing the next readable offset or replacing a real path.
 while(bytes(out)>budget&&changes.length>1){
  changes.pop()
  out.next=offset+changes.length
 }
 if(bytes(out)>budget){
  const {kind,path:at,op}=changes[0]
  changes[0]={kind,op,path:at,detailsOmitted:true}
 }
 return out
}

export function compareRuns(store,a){
 const {path='',offset=0,limit=5,input}=a
 if(a.pick!==undefined||a.keys||a.full||a.image!==undefined)
  throw Error('Use compare with ref, optional input, path, offset, limit or numeric.')
 checkView(a)
 const numeric=a.numeric===undefined?null:options(a.numeric)
 if(limit>12)throw Error('Compare 1–12 changes at a time.')
 if(!fitsPath(path))throw Error('Comparison path exceeds 640 JSON bytes.')
 function read(key){
  try{return store.read(a[key])}
  catch{throw Error(key+': unknown or expired reference. Both revisions must be in this process.')}
 }
 const old=read('compare'),current=a.ref===a.compare?old:read('ref')
 function snapshot(entry,label){
  if(!input&&!Object.hasOwn(entry,'result'))throw Error(label+': no result. Use input:true to compare arguments.')
  return resolve(select(entry,input),path,true)
 }
 const before=snapshot(old,'compare'),after=current===old?before:snapshot(current,'ref')
 if(before===undefined&&after===undefined)throw Error('Path missing in both revisions. Check the parent with vision_get.')
 if(numeric)return numericPage(before,after,a,numeric)
 const out={same:true,changes:[]},trail=[]
 let seen=0
 function emit(left,right,record,resize=false){
  if(seen++<offset)return true
  out.same=false
  if(out.changes.length>=limit){
   out.next=seen-1
   return false
  }
  const row=rowFor(path,trail,left,right,record,resize)
  // Reserve the cursor even on pages of very long escaped pointers.
  out.changes.push(row)
  if(bytes({...out,next:seen})>budget){
   out.changes.pop()
   out.next=seen-1
   return false
  }
  return true
 }
 walk(before,after,trail,emit)
 if(offset&&seen<=offset)throw Error('offset outside changes. Total: '+seen)
 return out
}
