// Convert named rest anchors to Vision's existing affine joint format.
// Only the drive belongs to the video. Angles and lengths are design values.
import {parse} from './formula.js'
import {fields,requireDesign as check,vector,add,nativePoint,mul} from './design-geometry.js'

export function designJoints(layout,joints,frame){
 return resolveDesignJoints(layout,joints,frame).motion
}

export function resolveDesignJoints(layout,joints,frame){
 check(Array.isArray(joints)&&joints.length>=1&&joints.length<=32,'expected 1..32 joints')
 const byName=new Map(),nominal=new Map()
 const entries=joints.map(j=>{
  fields(j,['part','pivot','parent','rotate','shift','drive'],'joint')
  const {part,pivot=part,...options}=j
  return {a:part,b:pivot,...options}
 })
 layout.expand(entries,'joints',({a,b,parent,rotate,shift,drive='p'},label,read,i,count)=>{
  const {part}=layout.lookup(a),anchor=layout.lookup(b)
  check(a===part.name&&!byName.has(a)&&byName.size<32,label+' needs a unique part within the 32-joint limit')
  check(rotate!==undefined||shift!==undefined,label+' needs rotate or shift')
  check(typeof drive==='string'&&drive.length<=128,label+' needs a short video expression')
  parse(drive)
  const point=add(anchor.part.center,anchor.offset)
  const pivot=nativePoint(point,frame)
  const joint={name:a,firstPart:part.part,pivot}
  const channel=v=>v===0?0:'('+drive+')*('+v+')'
  const angles=rotate===undefined?[0,0,0]:vector(rotate,read,'rotate')
  const travel=shift===undefined?[0,0,0]:vector(shift,read,'shift')
  if(rotate!==undefined)joint.rotate=angles.map(channel)
  if(shift!==undefined)joint.shift=mul(travel,frame.scale).map(channel)
  if(parent!==undefined){
   check(typeof parent==='string'&&parent.length<=45&&(count||!parent.includes('[*]')),label+' invalid parent')
   joint.parent=parent.replace('[*]','['+i+']')
  }
  byName.set(a,joint)
  nominal.set(a,{pivot:point,angles,travel,drive,parent:joint.parent})
 })
 for(const joint of byName.values()){
  const seen=new Set()
  let j=joint
  while(j.parent!==undefined){
   check(!seen.has(j.name),'joint parent cycle at '+j.name)
   seen.add(j.name)
   check(byName.has(j.parent),'missing parent joint '+j.parent)
   j=byName.get(j.parent)
  }
 }
 return {motion:[...byName.values()],nominal}
}
