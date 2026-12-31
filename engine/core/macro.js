// Measured framing of native points. No scene units or units of mass are
// inferred from an RVP. The authored conversion belongs to this shot.
import {staticReceiver} from './rain-relief.js'
import {motionPoint} from './particle-motion.js'
import {skinKey} from './model-window.js'

const units=['metresPerUnit','widthMetres','distanceMetres']
export function checkMacro(spec,where,resolved=false){
  const fail=reason=>{throw Error(where+'macro: '+reason)}
  if(!spec||typeof spec!=='object'||Array.isArray(spec))fail('expected an object')
  const keys=[...units,'index','part']
  if(resolved)keys.push('position')
  for(const key of Object.keys(spec))if(!keys.includes(key))fail('unknown field '+key)
  for(const key of units)if(!(Number.isFinite(spec[key])&&spec[key]>0))fail(key+' must be positive and finite')
  const {index,part,position}=spec
  if(index!==undefined||part!==undefined){
    if(!Number.isInteger(index)||index<0||index>=1e6||!Number.isInteger(part)||part<0||part>0xffffff)
      fail('provide index (0..999999) and part (0..16777215) together')
    if(resolved&&(!Array.isArray(position)||position.length!==3||!Array.from(position).every(Number.isFinite)))
      fail('expected a resolved RVP position, recompile particle_video')
  }else if(position!==undefined)fail('position needs index and part')
}

// Group checks by geometry key, including a non-macro shot which might load
// the same GPU buffer first. Check again on streaming reloads, never per frame.
export function planMacros(acts,W,H){
  const checks=new Map()
  for(const a of acts){
    const spec=a.macro
    if(spec===undefined)continue
    const fail=reason=>{throw Error(a.w+'macro: '+reason)}
    checkMacro(spec,a.w,true)
    const l=a.layers[0]
    if(l.B.name!=='model'||typeof l.given.scene!=='string'||!/[.]rvp$/i.test(l.given.scene))
      fail('the first layer must be a native RVP model')
    for(const boundary of [a,acts[a.i+1]])if(boundary?.i&&!boundary.tr.cut&&boundary.tr.seconds>0)
      fail('use a cut at both edges of a measured shot')
    if(l.given.motion!==undefined&&!Array.isArray(l.given.motion))fail('use an array of affine joints')
    if(l.given.heatSource?.vapor>0)fail('vapor moves the tracked points')
    const {matrix,count}=staticReceiver(l,fail,{joints:true})
    const {metresPerUnit,widthMetres,distanceMetres,index,part,position=[0,0,0]}=spec
    if(index>=count)fail('index outside the selected count')
    const scale=l.set.size/900*l.com.scale
    const distance=distanceMetres/metresPerUnit*scale
    const lens=W*1080/Math.min(W,H)*(distanceMetres/widthMetres)
    if(!(distance>=16&&distance<=1e6))fail('distance in scene units must be in 16..1000000, adjust size or scale')
    if(!(lens>=1&&lens<=1e6))fail('lens outside 1..1000000, adjust widthMetres or distanceMetres')
    const slot=l.motion?.find(j=>j.first<=part&&part<=j.last)?.slot
    // A single world-lit model already uses a local sheet. Otherwise keep
    // absolute coordinates available to the worlds and supply a second,
    // camera-relative frame for projection and model illumination.
    const localProjection=a.layers.length===1&&Number.isFinite(l.set.worldLight)&&l.set.worldLight>.5
    const origin=[l.com.x,l.com.y,l.com.z]
    const largest=Math.max(...origin.map(Math.abs))
    const step=largest?2**Math.max(-149,Math.floor(Math.log2(largest))-23):0
    const report={...spec,position,positionMetres:position.map(x=>x*metresPerUnit),
      projectionOrigin:origin,translationStepPixels:0,absoluteTranslationStepPixels:step*W*(metresPerUnit/widthMetres)/scale,
      scale,sceneDistance:distance,lens,pixelsPerMillimetre:W/(widthMetres*1000)}
    if(!report.positionMetres.every(Number.isFinite)||!Number.isFinite(report.absoluteTranslationStepPixels)||
       !(report.pixelsPerMillimetre>0&&Number.isFinite(report.pixelsPerMillimetre)))
      fail('dimensions outside numeric range')
    a.macro={matrix,position,slot,distance,lens,localProjection,report}
    if(index!==undefined){
      const key=skinKey(l.given,l.rainMap,l.snowMap)
      if(!checks.has(key))checks.set(key,[])
      checks.get(key).push({index,part,position,fail})
    }
  }
  return (l,buffer)=>{
    if(!checks.size||l.B.name!=='model')return
    const probes=checks.get(skinKey(l.given,l.rainMap,l.snowMap))
    if(!probes)return
    for(const {index,part,position,fail} of probes){
      const off=4+12*index
      if(index>=buffer[0]||buffer[off+11]!==part||position.some((x,i)=>x!==buffer[off+i]))
        fail('RVP point changed, recompile particle_video')
    }
  }
}

// Read the same parent-composed rows as the shader. Position is a point in
// the original model, not the midpoint of a bounding box or a joint pivot.
export function macroCamera({matrix:m,position,slot,distance,lens},p,local=false){
  const [x,y,z]=slot===undefined?position:motionPoint(p,slot,position)
  const at=i=>m[i]*x+m[i+1]*y+m[i+2]*z+(local?0:m[i+3])
  return {x:at(0),y:at(4),z:at(8),distance,lens,focus:distance,shake:0,blur:0}
}

// Keep macroCamera in world space for callers sampling the animation outside
// the renderer. Only the GPU sheet changes origin, on both shutter samples.
export function projectMacro(macro,p){
  if(macro.localProjection)p[36]=[0,0,0,p[36][3]]
  return macroCamera(macro,p,true)
}

// A macro shot cannot blend with another shot. Reuse its unused travel and
// incoming-layer slots, so the two shutter samples stay within the same GPU
// uniform budget. Perform the subtraction here, before conversion to float32.
export function writeMacroFrame(act,p){
  p[5][3]=0
  p[1][2]=1
  if(act.macro.localProjection)return
  p[1][2]=2
  const origin=act.macro.report.projectionOrigin
  const relative=v=>[v[0]-origin[0],v[1]-origin[1],v[2]-origin[2],v[3]]
  const camera=p[2]
  p[29]=camera
  p[30]=relative(p[12])
  p[2]=[camera[0]+origin[0],camera[1]+origin[1],camera[2]+origin[2],camera[3]]
  for(let k=0;k<act.layers.length;k++)p[66+k*10]=relative(p[36+k*10])
}
