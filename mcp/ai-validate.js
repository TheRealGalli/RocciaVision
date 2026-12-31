// Optional preflight of prepared JSON. No engine function, project directory,
// renderer or service is passed to this module. Only the schema and data.
import {valid} from './stdio.js'
import {bytes,escape} from './ai-view.js'

const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const reject=Symbol('mismatch')
function matches(schema,value){
 const fail=()=>{throw reject}
 try{
  valid(schema,value,'',fail)
  constraints(schema,value,'',fail)
  return true
 }catch(error){
  if(error===reject)return false
  throw error
 }
}

// The transport already checks types, required and unknown fields, enums
// and list lengths. Check further constraints used by Vision registrations
// here only. Existing execution never becomes stricter.
function constraints(sc,value,path,issue){
 if(sc.oneOf&&sc.oneOf.filter(branch=>matches(branch,value)).length!==1)
  issue(path,'Expected exactly one of the declared alternatives')
 if(sc.anyOf&&!sc.anyOf.some(branch=>matches(branch,value)))
  issue(path,'Expected one of the declared alternatives')
 if(sc.not&&matches(sc.not,value))issue(path,'Forbidden combination of fields')
 if(typeof value==='number'){
  if(value<sc.minimum)issue(path,'Minimum '+sc.minimum)
  if(value>sc.maximum)issue(path,'Maximum '+sc.maximum)
  if(value<=sc.exclusiveMinimum)issue(path,'Must exceed '+sc.exclusiveMinimum)
  if(value>=sc.exclusiveMaximum)issue(path,'Must be below '+sc.exclusiveMaximum)
  if(sc.multipleOf&&value%sc.multipleOf!==0)issue(path,'Use a multiple of '+sc.multipleOf)
 }else if(typeof value==='string'){
  if(sc.minLength!==undefined||sc.maxLength!==undefined){
   let length=0
   for(const char of value)length++
   if(length<sc.minLength)issue(path,'Minimum length '+sc.minLength)
   if(length>sc.maxLength)issue(path,'Maximum length '+sc.maxLength)
  }
  if(sc.pattern&&!new RegExp(sc.pattern,'u').test(value))issue(path,'Expected pattern '+sc.pattern)
 }else if(Array.isArray(value)){
  if(value.length>sc.maxItems)return
  // Vision uses uniqueItems for lists of simple IDs.
  if(sc.uniqueItems&&new Set(value).size!==value.length)issue(path,'Use distinct items')
  if(sc.items)value.forEach((v,i)=>constraints(sc.items,v,path+'/'+i,issue))
 }else if(record(value)){
  // Conditional schemas can contain required/properties without a type.
  if(!sc.type&&(sc.required||sc.properties))
   valid({...sc,type:'object',properties:sc.properties??{}},value,path,issue)
  for(const [key,needs] of Object.entries(sc.dependentRequired??{})){
   if(Object.hasOwn(value,key))for(const other of needs){
    if(!Object.hasOwn(value,other))issue(path+'/'+escape(other),'Required with '+key)
   }
  }
  if(!sc.properties&&!record(sc.additionalProperties))return
  for(const key of Object.keys(value)){
   const declared=Object.hasOwn(sc.properties??{},key)
   const child=declared?sc.properties[key]:sc.additionalProperties
   if(!record(child))continue
   const next=path+'/'+escape(key)
   if(!declared)valid(child,value[key],next,issue)
   constraints(child,value[key],next,issue)
  }
 }
}

export function inspectArguments(schema,args,groupErrors=false){
 const errors=[],stop=Symbol('enough')
 let truncated=false,count=0
 function issue(path,message){
  if(count++>=(groupErrors?40:6))throw stop
  const item={path,message}
  if(bytes(item)>620){
   item.message='See vision_help for this field and its constraints.'
   if(bytes(item)>620){delete item.path;item.pathOmitted=true}
  }
  // Keep each JSON Pointer verbatim, including escaped or nonconsecutive
  // list keys. Only combine identical, unabridged diagnostics.
  if(groupErrors&&!item.pathOmitted){
   const group=item.message===message&&errors.find(e=>e.paths&&e.message===message)
   if(group){
    if(bytes(errors)+1+bytes(path)>1600)throw stop
    group.paths.push(path)
    return
   }
   delete item.path
   item.paths=[path]
  }
  if(bytes(errors)+bytes(item)+(groupErrors&&errors.length?1:0)>1600)throw stop
  errors.push(item)
 }
 try{
  valid(schema,args,'',issue)
  constraints(schema,args,'',issue)
 }catch(error){
  if(error!==stop)throw error
  truncated=true
 }
 return {scope:'structure',valid:!errors.length,executed:false,engineChecked:false,
   ...(errors.length?{errors}:{}),...(truncated?{truncated}:{})}
}
