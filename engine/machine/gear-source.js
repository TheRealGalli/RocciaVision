import {gearCloud} from './gear-cloud.js'
import {gearMesh} from './mesh.js'
import {check,keys} from './runtime.js'

export function gearSource(source,count){
 keys(source,['gears'])
 keys(source.gears,['mesh','thickness','boreA','boreB','scale'])
 const {mesh,...options}=source.gears
 return gearCloud(gearMesh(mesh),{...options,count})
}

export function gearVideo(input,model,result){
 keys(model,['thickness','boreA','boreB','scale'])
 const {drive,geometry}=input
 const {frames,final,maxTravel}=result
 check(frames.length<=4096&&final.time<=900&&maxTravel<Math.PI,'reduce steps or sample more frequently for gear video')
 const source={gears:{mesh:{...geometry,torque:drive.torque},...model}}
 gearSource(source,100)
 const offset=result.geometry.centerDistance*model.scale/2
 const times=frames.map(f=>f.time)
 const fps=Math.max(1,Math.min(480,drive.hz/drive.every))
 const motion=[1,2].map(firstPart=>{
  const x=firstPart===1?-offset:offset
  const poses=frames.map(f=>{
   const a=f['angle'+firstPart]/2
   return [x,0,0,0,0,Math.sin(a),Math.cos(a)]
  })
  return {firstPart,rigid:{fps,times,poses}}
 })
 return {video:{source,set:{motion}},final,energy:result.energy,
  warnings:['Visual profiles are nominal. Backlash and flank compliance are lumped at the base radii.']}
}
