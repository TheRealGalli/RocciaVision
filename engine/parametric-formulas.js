// One short-lived compiler per surface and parameter binding, including
// a separate one for the reference chart. Only pass validated sources.
import {fn,parse,vars} from './formula.js'

function invariant(evaluate){
 // Keep the first use at its original location. Unused material channels
 // and unsampled surfaces must not force evaluation or change diagnostics.
 let ready=false,value
 return (u,v)=>{
   if(!ready){value=evaluate(u,v);ready=true}
   return value
 }
}

export function surfaceFormulas(args,values,validate){
 const compiled=new Map()
 return src=>{
   const known=compiled.get(src)
   if(known)return known
   const tree=parse(src)
   validate(tree)
   const f=fn(src,args),bound=values.length?f.bind(null,...values):f
   const names=vars(tree)
   const result=names.has('u')||names.has('v')?bound:invariant(bound)
   compiled.set(src,result)
   return result
 }
}
