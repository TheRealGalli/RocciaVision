// Reusable with any tracker that supplies Contacts-compatible samples.
import {snapshot} from './contacts.js'

const defaults=[
 {name:'turn',point:'primary',property:'x'},
 {name:'tilt',point:'secondary',property:'y',range:[.15,.85]},
 {name:'shape',point:'primary',property:'y',range:[.85,.15]},
 {name:'size',point:'primary',property:'distance',other:'secondary',range:[.08,.72],rest:.65},
 {name:'energy',point:'primary',property:'speed',range:[0,1.8],rest:0,smoothing:.15}
]
const axes={x:0,y:1,z:2}
const id=s=>typeof s==='string'&&s.trim()&&s.length<=96
const within=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
const fail=msg=>{throw Error('signals: '+msg)}
export function validateBindings(bindings=defaults){
 if(!Array.isArray(bindings)||!bindings.length||bindings.length>32)fail('expected 1..32 bindings')
 const seen=new Set(),out=[]
 for(const b of bindings){
  if(!b||typeof b!=='object'||Array.isArray(b))fail('expected binding object')
  const {name,property,point,other,range=[0,1],rest=.5,smoothing=.085}=b
  if(typeof name!=='string'||!/^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(name)||seen.has(name))fail('invalid or duplicate name')
  if(!['x','y','z','distance','speed'].includes(property)||!id(point))fail('invalid property or point')
  if(!Array.isArray(range)||range.length!==2||!within(range[0],-1000,1000)||!within(range[1],-1000,1000)||range[0]===range[1])fail('invalid range')
  if(!within(rest,0,1)||!within(smoothing,0,2))fail('invalid rest or smoothing')
  const binding={name,point,property,range:[...range],rest,smoothing}
  if(property==='distance'){
   if(!id(other)||other===point)fail('distance needs a second point')
   binding.other=other
  }
  if(Object.keys(b).some(k=>!Object.hasOwn(binding,k)))fail('unexpected field')
  seen.add(name)
  out.push(binding)
 }
 return out
}
export class GestureSignals{
 #bindings
 #primary
 #previous
 #time
 #values
 constructor(bindings){
  this.#bindings=validateBindings(bindings)
  this.reset()
 }
 reset(){
  this.#primary=undefined
  this.#previous=new Map()
  this.#time=undefined
  this.#values=Object.create(null)
 }
 update(t,points){
  if(!Number.isFinite(t)||t<0||t<this.#time)fail('invalid time')
  const frame=snapshot(points),dt=t-(this.#time??t),out={}
  const ids=[...frame.keys()]
  const tips=['left-index','right-index'].filter(key=>frame.has(key))
  const sources=tips.length?tips:ids.filter(key=>key.startsWith('cursor-'))
  if(dt>.2+1e-12||!sources.includes(this.#primary))this.#primary=sources[0]
  const secondary=sources.find(source=>source!==this.#primary)
  const keyOf=key=>key==='primary'?this.#primary:key==='secondary'?secondary:key
  for(const {name,property,point,other,rest,range:[a,b],smoothing} of this.#bindings){
   const key=keyOf(point),p=frame.get(key)
   let raw
   if(p){
    if(property==='distance'){
     const q=frame.get(keyOf(other))
     if(q)raw=Math.hypot(p[0]-q[0],p[1]-q[1])
    }else if(property==='speed'){
     const q=this.#previous.get(key)
     if(q&&dt>0&&dt<=.2+1e-12)raw=Math.hypot(p[0]-q[0],p[1]-q[1])/dt
    }else raw=p[axes[property]]
   }
   const target=raw===undefined?rest:Math.min(1,Math.max(0,(raw-a)/(b-a)))
   const alpha=smoothing&&this.#time!==undefined?-Math.expm1(-dt/smoothing):1
   const prev=this.#values[name]??target
   out[name]=prev+(target-prev)*alpha
  }
  this.#previous=frame
  this.#time=t
  this.#values=out
  return {...out}
 }
}
