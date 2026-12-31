// Shared nominal joint transforms. All positions are in the design unit.
import {add,sub,mul,orientation,localToWorld,requireDesign as check} from './design-geometry.js'
import {designValues} from './design-values.js'

export function poseGrid({samples,progress},name,defaultCount,limit){
 if(progress===undefined){
  const n=samples===undefined?defaultCount:samples
  check(Number.isInteger(n)&&n>=2&&n<=limit,name+'.samples needs 2..'+limit+' poses')
  return Array.from({length:n},(_,i)=>i/(n-1))
 }
 check(samples===undefined&&Array.isArray(progress)&&progress.length>=2&&progress.length<=limit&&
  progress[0]===0&&progress.at(-1)===1&&Array.from(progress).every((p,i)=>Number.isFinite(p)&&(!i||p>progress[i-1])),
  name+'.progress needs 2..'+limit+' increasing values from 0 to 1 instead of samples')
 return progress.slice()
}

// Joints are specified in the rest frame, including a child's pivot. Apply
// the child's rotation and translation first, then its parent's transform.
export function poseAt(layout,nominal,p,label){
 const moved=new Map(),transforms=new Map(),{value}=designValues({p})
 function transform(name){
  if(transforms.has(name))return transforms.get(name)
  const {pivot,angles,travel,drive,parent}=nominal.get(name)
  const weight=value(drive,label+' '+name+' drive (only p and constants)')
  const rotate=mul(angles,weight),shift=mul(travel,weight)
  check([...rotate,...shift].every(x=>Math.abs(x)<=1e9),label+' exceeds numeric range for '+name)
  const t={parent,pivot,axes:orientation(rotate),shift}
  transforms.set(name,t)
  return t
 }
 return name=>{
  if(moved.has(name))return moved.get(name)
  const part=layout.table.get(name).p
  if(!nominal.has(name))return part
  let {center,axes}=part
  for(let key=name;key!==undefined;){
   const t=transform(key)
   center=add(t.pivot,add(t.shift,localToWorld(t.axes,sub(center,t.pivot))))
   axes=axes.map(v=>localToWorld(t.axes,v))
   key=t.parent
  }
  const posed={...part,center,axes}
  moved.set(name,posed)
  return posed
 }
}
