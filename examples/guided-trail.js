// node examples/guided-trail.js prints the arguments for particle_video.
// A carriage presses a narrow groove into a ramp as it slides downhill.
import {pathToFileURL} from 'node:url'
import {slopeCatalog} from '../engine/slope-catalog.js'

export const ride={
  profile:[[0,1.8],[18,-1.8]],line:[[0,0],[6,-1.3],[12,1.3],[18,0]],
  speed:4,duration:2.5,friction:.06,carve:.025,times:[0,1,2,2.5],
  posePath:{metresPerUnit:.02,origin:[0,0,-450],count:48,span:.2,radius:20}
}
// 18 metres = 900 local units. Keep the same centre, scale and UV addresses
// for the untouched surface and the pressed one. Positive Y points up.
const bed=depth=>({
  params:{depth},referenceParams:{depth:0},
  parametric:[{position:['6*v-3','1.8-3.6*u-depth','18*u-9'],part:1,color:'#f2b352'}]
})
export const track=slopeCatalog(ride)
export const recipe={
  project:'studio',name:'guided-trail',direction:'manual',
  video:{size:[720,720],duration:track.clipDuration,fps:24,hold:0},
  shots:[{source:bed(0),target:bed(.12),count:16384,effect:'still',
    camera:'locked',motion:{turn:28,tilt:48},
    set:{paired:true,posePath:track.posePath,morph:'p',spin:0,dust:0,twoSided:1}}]
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href)
  process.stdout.write(JSON.stringify(recipe,null,2)+'\n')
