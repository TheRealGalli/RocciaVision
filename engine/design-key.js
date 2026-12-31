import {isProxy} from 'node:util/types'

// Only plain data has a faithful JSON key. Never call a getter or toJSON
// for lookup, or let e.g. an unknown field set to undefined disappear.
export function designKey(design){
 const limit=16384
 let remaining=1024,chars=limit
 function plain(v,depth){
   if(--remaining<0||depth>12)return false
   if(typeof v==='string')return (chars-=v.length)>=0
   if(typeof v==='number')return Number.isFinite(v)&&!Object.is(v,-0)
   if(v===null||typeof v==='boolean')return true
   if(typeof v!=='object'||isProxy(v))return false
   const array=Array.isArray(v)
   if(Object.getPrototypeOf(v)!==(array?Array.prototype:Object.prototype))return false
   if('toJSON' in v)return false
   const keys=Reflect.ownKeys(v)
   const count=array?v.length:keys.length
   if(count>remaining||array&&keys.length!==count+1)return false
   for(let i=0;i<count;i++){
     const k=keys[i]
     if(typeof k!=='string'||(chars-=k.length)<0||array&&k!==String(i))return false
     const d=Object.getOwnPropertyDescriptor(v,k)
     if(!d.enumerable||!Object.hasOwn(d,'value')||!plain(d.value,depth+1))return false
   }
   return true
 }
 if(!plain(design,0))return
 const key=JSON.stringify(design)
 if(Buffer.byteLength(key)<=limit)return key
}
