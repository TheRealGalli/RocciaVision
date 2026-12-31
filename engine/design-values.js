// Nominal dimensions share Vision's grammar. Walk the parsed tree directly
// so a nested length() visits each argument once and no JS is generated.
import {goodName,parse,vars} from './formula.js'

const mod=(a,b)=>a-b*Math.floor(a/b)
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))
const functions={
 sin:Math.sin,cos:Math.cos,tan:Math.tan,asin:Math.asin,acos:Math.acos,atan:Math.atan,atan2:Math.atan2,
 abs:Math.abs,min:Math.min,max:Math.max,pow:Math.pow,sqrt:Math.sqrt,exp:Math.exp,log:Math.log,
 floor:Math.floor,ceil:Math.ceil,round:Math.round,fract:x=>x-Math.floor(x),mod,sign:Math.sign,
 clamp,mix:(a,b,t)=>a+(b-a)*t,step:(a,x)=>x<a?0:1,length:Math.hypot,
 smooth:(a,b,x)=>{
  const t=clamp((x-a)/(b-a),0,1)
  return t*t*(3-2*t)
 }
}
const operators={
 '+':(x,y)=>x+y,'-':(x,y)=>x-y,'*':(x,y)=>x*y,'/':(x,y)=>x/y,'%':mod,
 '<':(x,y)=>+(x<y),'>':(x,y)=>+(x>y),'<=':(x,y)=>+(x<=y),'>=':(x,y)=>+(x>=y)
}
const record=o=>o!==null&&typeof o==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(o))
function fail(where,msg){throw Error('design_3d: '+where+': '+msg)}
function bounded(n,where){
 if(!Number.isFinite(n)||Math.abs(n)>1e9)fail(where,'expected a finite value within ±1e9')
 return n
}

function expression(raw,where){
 let tree
 try{tree=parse(raw)}catch(e){fail(where,e.message)}
 let count=0
 function visit(t){
  if(++count>96)fail(where,'formula too complex (maximum 96 nodes)')
  switch(t.k){
   case 'num':
    if(!Number.isFinite(t.v))fail(where,'non-finite literal')
    break
   case 'var':break
   case 'neg':visit(t.a);break
   case 'bin':visit(t.a);visit(t.b);break
   case 'if':visit(t.c);visit(t.a);visit(t.b);break
   case 'call':
    if(!Object.hasOwn(functions,t.n))fail(where,t.n+'() is unavailable for dimensions')
    t.a.forEach(visit)
    break
   default:fail(where,'unsupported expression')
  }
 }
 visit(tree)
 return {tree,names:vars(tree)}
}

function evaluate(tree,params,i,where){
 function read(t){
  let x
  switch(t.k){
   case 'num':return t.v
   case 'var':return t.n==='i'?i:params[t.n]
   case 'neg':return -read(t.a)
   case 'if':return read(t.c)>.5?read(t.a):read(t.b)
   case 'bin':x=operators[t.o](read(t.a),read(t.b));break
   case 'call':x=functions[t.n](...t.a.map(read));break
  }
  if(!Number.isFinite(x))fail(where,'non-finite result at '+(t.o||t.n+'()'))
  return x
 }
 return bounded(read(tree),where)
}

export function designValues(input={}){
 if(!record(input)||Object.keys(input).length>64)fail('params','expected an object with at most 64 parameters')
 const keys=Object.keys(input)
 for(const name of keys){
  goodName(name,'design_3d: params')
  if(name==='i')fail('params.i','i is reserved for repetition')
 }
 const params={},path=[],cache=new Map()
 function resolve(name,where){
  if(Object.hasOwn(params,name))return
  if(!keys.includes(name))fail(where,'unknown parameter '+name)
  if(path.includes(name))fail(where,'dependency cycle '+[...path,name].join(' -> '))
  path.push(name)
  params[name]=value(input[name],'params.'+name)
  path.pop()
 }
 function value(raw,where='value',locals={}){
  if(typeof raw==='number')return bounded(raw,where)
  if(typeof raw!=='string'||raw.length>256)fail(where,'expected a number or a formula up to 256 characters')
  let parsed=cache.get(raw)
  if(!parsed){
   parsed=expression(raw,where)
   if(cache.size<256)cache.set(raw,parsed)
  }
  // Each compilation owns its parameter values and this bounded cache.
  // A successful evaluation without a repetition index is fixed here.
  if(Object.hasOwn(parsed,'fixed'))return parsed.fixed
  // Check names on both sides of a conditional, but evaluate only the chosen side.
  let index
  for(const name of parsed.names){
   if(name!=='i')resolve(name,where)
   else{
    if(!record(locals)||!Object.hasOwn(locals,'i')||!Number.isSafeInteger(locals.i)||locals.i<0)
     fail(where,'i requires a non-negative integer repetition index')
    index=locals.i
   }
  }
  const result=evaluate(parsed.tree,params,index,where)
  if(!parsed.names.has('i'))parsed.fixed=result
  return result
 }
 for(const name of keys)resolve(name,'params')
 return {params:Object.freeze(params),value}
}
