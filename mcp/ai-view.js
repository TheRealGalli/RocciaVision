// One page of a JSON result, measured before the outer MCP text envelope.
// Offsets count entries in arrays/objects and Unicode code points in text.
const budget=2048, maxPath=640
const bytes=v=>Buffer.byteLength(JSON.stringify(v))
const type=v=>v===null?'null':Array.isArray(v)?'array':typeof v
const fitsPath=s=>s.length<=maxPath&&bytes(s)-2<=maxPath
const escape=s=>s.replaceAll('~','~0').replaceAll('/','~1')

export function pointer(path){
 if(typeof path!=='string'||path!==''&&(!path.startsWith('/')||/~(?![01])/.test(path)))
   throw Error('Use a JSON Pointer such as /timeline/0. Escape ~ as ~0 and / as ~1.')
 return path===''?[]:path.slice(1).split('/').map(k=>k.replaceAll('~1','/').replaceAll('~0','~'))
}

export function resolve(value,path,optional=false){
 return resolveKeys(value,pointer(path),optional)
}
function resolveKeys(value,keys,optional){
 for(const key of keys){
   if(Array.isArray(value)&&!/^(0|[1-9]\d*)$/.test(key)){
     if(optional)return undefined
     throw Error('Use a zero-based array index such as /timeline/0.')
   }
   if(value===null||typeof value!=='object'||!Object.hasOwn(value,key)){
     if(optional)return undefined
     throw Error('Path not found. Read the parent to see its keys and size.')
   }
   value=value[key]
 }
 return value
}

// In fracture reports a part list is one cell. Bound it before walking
// any elements. Keep objects and all other lists behind the omitted marker.
const partCount=32,partMax=0xffffff
const partBytes=bytes(Array(partCount).fill(partMax))
const partList=v=>Array.isArray(v)&&v.length<=partCount&&
 v.every(id=>Number.isInteger(id)&&id>=0&&id<=partMax)

// A projected list always has a header, even on a single page.
export function columnPage(value,{path='',columns,offset=0,limit=64}){
 checkView({offset,limit})
 if(limit>64)throw Error('Use 1–64 rows per page.')
 if(typeof path!=='string'||!fitsPath(path))throw Error('Use a list path within 640 JSON bytes.')
 if(!Array.isArray(columns)||!columns.length||columns.length>8||new Set(columns).size!==columns.length||
    columns.some(s=>typeof s!=='string'||!s.length||s.length>512)||bytes(columns)>512)
  throw Error('Use 1–8 distinct non-empty column pointers within 512 JSON bytes.')
 const fields=columns.map(c=>({keys:pointer(c),
  parts:path.endsWith('/breaks')&&(c==='/sourceParts'||c==='/parts')}))
 const list=resolve(value,path)
 if(!Array.isArray(list))throw Error('columns needs a list at path.')
 if(offset&&offset>=list.length)throw Error('offset outside list. Total: '+list.length)
 const page={path,columns:['#',...columns],total:list.length,offset,value:[]}
 // Reserve the largest possible cursor and index. Set a stable cell limit
 // using the header, never the space remaining at the bottom of a page.
 let left=budget-bytes({page:{...page,offset:list.length}})-24
 const lists=fields.filter(f=>f.parts).length
 const scalarBytes=left-16-lists*(partBytes+1)
 const cap=Math.min(256,Math.floor(scalarBytes/Math.max(1,fields.length-lists))-1)
 let i=offset
 for(;i<list.length&&i-offset<limit;i++){
  const row=[i]
  for(const {keys,parts} of fields){
   const cell=resolveKeys(list[i],keys,true)
   if(cell===undefined)row.push({missing:true})
   else if(parts&&partList(cell))row.push(cell)
   else if((cell!==null&&typeof cell==='object')||size(cell,cap)>cap)row.push({omitted:true})
   else row.push(cell)
  }
  const cost=bytes(row)+(i>offset?1:0)
  if(cost>left)break
  page.value.push(row)
  left-=cost
 }
 if(i<list.length)page.next=i
 return {page}
}

// Stop as soon as the child cannot fit. Never stringify a whole dense
// simulation, guide or deeply nested recipe just to obtain a short page.
function size(v,left,depth=0){
 if(left<1||depth>80)return Infinity
 if(typeof v==='string'&&v.length>left)return Infinity
 if(v===null||typeof v!=='object')return bytes(v)
 const array=Array.isArray(v)
 if(array&&v.length*2>left)return Infinity
 let used=2
 for(const key in v){
   if(!Object.hasOwn(v,key))continue
   if(used>2)used++
   if(!array){
     if(key.length>left-used)return Infinity
     used+=bytes(key)+1
   }
   used+=size(v[key],left-used,depth+1)
   if(used>left)return Infinity
 }
 return used
}

function describe(v,path,key){
 const pointer=key.length>maxPath?null:path+'/'+escape(key)
 if(!pointer||!fitsPath(pointer))return {type:type(v),error:'Path too long. Request the full result.'}
 const out={path:pointer,type:type(v)}
 if(Array.isArray(v))out.total=v.length
 if(out.type==='object'){
   for(const k of ['warnings','errors','issues']){
     if(Object.hasOwn(v,k)&&Array.isArray(v[k])&&v[k].length)out[k]=v[k].length
   }
   for(const k of ['id','name','title']){
     if(Object.hasOwn(v,k)&&['string','number'].includes(typeof v[k])&&size(v[k],72)<=72){
       out[k]=v[k]
       break
     }
   }
 }
 return out
}

export function view(value,{path='',offset=0,limit=Number.MAX_SAFE_INTEGER}={}){
 if(!Number.isSafeInteger(offset)||offset<0)throw Error('offset must be a non-negative integer.')
 if(!Number.isSafeInteger(limit)||limit<1)throw Error('limit must be a positive integer.')
 if(typeof path==='string'&&!fitsPath(path))throw Error('Path exceeds 640 JSON bytes. Request the full result.')
 const v=resolve(value,path),kind=type(v)
 const array=kind==='array',object=kind==='object',text=kind==='string'
 // Keep diagnostics visible when a report ends with warnings after many fields.
 let keys=object?Object.keys(v):null
 const page={path,type:kind,total:array?v.length:object?keys.length:text?0:1,offset,
   value:array?[]:object?{}:text?'':v,complete:false}
 // Reserve the largest possible cursor and text length before filling the page.
 let left=budget-bytes(page)-48
 let i=offset
 if(text){
   // Ordinary BMP text (including guides in Italian) needs no cursor scan.
   // For supplementary characters count code points without allocating an array.
   const pairs=/[\ud800-\udbff][\udc00-\udfff]/.test(v)
   let start=offset
   page.total=v.length
   if(pairs){
     let count=0
     for(let j=0;j<v.length;j+=v.codePointAt(j)>0xffff?2:1){
       if(count++===offset)start=j
     }
     page.total=count
   }
   for(const char of v.slice(start)){
     if(i-offset>=limit)break
     left-=bytes(char)-2
     if(left<0)break
     page.value+=char
     i++
   }
 }else if(object||array){
   if(object){
     const first=['warnings','errors','issues','warning','error','ok','complete','saved','file','job','status']
     const front=first.filter(k=>Object.hasOwn(v,k))
     if(front.length)keys=front.concat(keys.filter(k=>!first.includes(k)))
   }
   for(;i<page.total&&i-offset<limit;i++){
     const key=array?String(i):keys[i],child=v[key]
     const overhead=(i>offset?1:0)+(array?0:key.length>left?Infinity:bytes(key)+1)
     const cost=overhead+size(child,left-overhead)
     if(cost<=left){
       if(array&&page.omitted)break
       if(array)page.value.push(child)
       else Object.defineProperty(page.value,key,{value:child,enumerable:true,writable:true,configurable:true})
       left-=cost
     }else{
       // Arrays contain only a contiguous slice or a list of child pointers.
       // Never represent an omitted item by a fabricated null.
       if(array&&page.value.length)break
       const ref=describe(child,path,key),cost=bytes(ref)+(page.omitted?1:13)
       if(cost>left)break
       page.omitted??=[]
       page.omitted.push(ref)
       left-=cost
     }
   }
 }else i=1
 if(offset>0&&offset>=page.total)throw Error('offset outside value. Total: '+page.total)
 if(i<page.total)page.next=i
 page.complete=offset===0&&i===page.total&&!page.omitted
 return page
}

// Validate syntax before a potentially effectful call. A well-formed path
// may still be absent in its result. That is a view issue, never a retry.
export function checkView({path,offset,limit,pick,keys,full}){
 if(path!==undefined)pointer(path)
 if(offset!==undefined&&(!Number.isSafeInteger(offset)||offset<0))throw Error('Use offset >= 0.')
 if(limit!==undefined&&(!Number.isSafeInteger(limit)||limit<1))throw Error('Use limit >= 1.')
 if(full&&(offset!==undefined||limit!==undefined||keys))throw Error('Use full without offset, limit or keys.')
 if(pick){
  if(path!==undefined||offset!==undefined||limit!==undefined||keys||full)
   throw Error('Use pick alone without path, offset, limit, keys or full.')
  if(pick.length<1||pick.length>8||new Set(pick).size!==pick.length||bytes(pick)>512)
   throw Error('Use 1–8 distinct JSON Pointers within 512 JSON bytes.')
  for(const key of pick)pointer(key)
 }
}

// Several small observations in one round trip. Unlike nesting a synthetic
// object under view(), all returned pointers still address the actual result.
export function selection(value,options){
 const {path='',pick,full,keys}=options
 if(pick){
  const out={values:{},missing:[],omitted:[]}
  let left=budget-bytes(pick)-bytes(out)-16
  for(const key of pick){
   // An empty event list is normal. Unlike a single path, pick can report
   // missing members directly, preserving zero, false and explicit null.
   const child=resolve(value,key,true)
   if(child===undefined){out.missing.push(key);continue}
   const cost=size(child,left)+1
   if(cost>left)out.omitted.push(key)
   else{
    out.values[key]=child
    left-=cost
   }
  }
  if(!out.missing.length)delete out.missing
  if(!out.omitted.length)delete out.omitted
  return out
 }
 if(full)return {value:resolve(value,path)}
 let page
 if(keys){
  const object=resolve(value,path)
  if(type(object)!=='object')throw Error('keys needs an object.')
  page=view(Object.keys(object),{offset:options.offset,limit:options.limit})
  // These offsets refer to the index of names, not the original object.
  if(page.omitted)throw Error('Key too long. Use full without keys.')
 }else page=view(value,options)
 return page.complete?{value:page.value}:{page}
}

// Comparisons and ordinary views share the same JSON budget and path rules.
export {budget,bytes,type,fitsPath,escape,size}
