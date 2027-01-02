// A scene has one clock, one camera and one opaque depth buffer per sample.
import {makeMesh} from './geometry.js'
import {poses} from './transforms.js'
import {expand} from './pattern.js'
import {cameraAt} from './cinema.js'
import {raster} from './raster.js'
import {createShader} from './shade.js'
import {compose} from './compose.js'
import {downsample,accumulate} from './finish.js'
import {inspect} from './inspect.js'
import {choose} from './adaptive.js'
import {run as strands} from './strands.js'
import {compileRig} from './rig.js'
import {run as audit} from './audit.js'
import {sampler} from './performance.js'
import {readPoints} from './rvp.js'

function check(test,reason){if(!test)throw new Error('vision_studio: '+reason)}
const id=k=>typeof k==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(k)&&!Object.hasOwn(Object.prototype,k)
const array=(a,max)=>Array.isArray(a)&&a.length<=max
const range=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b
function bind(parts,control,lights,time){
  if(!control)return {parts,gain:1}
  const target=control.id
  const values=control.valuesAt(time)
  for(const key of Object.keys(values))if(key.startsWith('light.')){
    const i=Number(key.split('.')[1])
    check(lights[i],'no lamp '+i)
    lights[i]={...lights[i],power:values[key]}
  }
  if(Object.keys(values).some(k=>k==='scale'||k.startsWith('rotation.'))){
    check(parts.some(p=>p.id===target),'performance.id must select an instance')
    parts=parts.map(p=>p.id!==target?p:{...p,
      rotation:(p.rotation??[0,0,0]).map((v,i)=>v+(values['rotation.'+'xyz'[i]]??0)),
      scale:(p.scale??[1,1,1]).map(v=>v*(values.scale??1))})
  }
  return {parts,gain:values['particles.intensity']??1}
}
export function prepare(scene,project){
  const {duration=1,fps=24,instances=[],patterns=[],meshes={},materials={},points=[],lights=[],beam,cameraTrack}=scene
  check(range(duration,.01,300)&&range(fps,1,60),'duration .01..300 s and fps 1..60')
  check(array(instances,16384)&&array(patterns,16384)&&array(points,100000)&&array(lights,16),'invalid array or scene limit')
  check(scene.camera||cameraTrack,'camera or cameraTrack required')
  const parts=patterns.length?[...instances,...expand(patterns,16384-instances.length)]:instances
  const cache=new Map(), unique=new Map()
  // Separate material and transform edits must not allocate duplicate geometry.

  let triangles=0,vertices=0
  for(const part of parts){
    const {mesh:k,material:m}=part
    check(id(k)&&Object.hasOwn(meshes,k),'missing mesh '+k)
    check(id(m)&&Object.hasOwn(materials,m)&&materials[m],'missing material '+m)
    check(!materials[m].transmission,'transmission requires solid_studio')
    if(!cache.has(k)){
      const key=JSON.stringify(meshes[k])
      if(!unique.has(key))unique.set(key,makeMesh(meshes[k]))
      cache.set(k,unique.get(key))
    }
    const mesh=cache.get(k)
    triangles+=mesh.indices.length/3
    vertices+=mesh.positions.length/3
    check(triangles<=2000000&&vertices<=2000000,'expanded geometry exceeds 2 million triangles or vertices')
  }
  const base=scene.rvp?[...points,...readPoints(project,scene.rvp)]:points
  const frozen=scene.rvp?{...scene,points:base}:scene
  if(scene.rvp)delete frozen.rvp
  check(array(scene.strands??[],16),'strands must be an array')
  const layers=[...(scene.strands??[])]
  if(beam){
    check(range(beam.start,0,duration)&&range(beam.end,beam.start,duration)&&beam.end>beam.start,'beam start/end')
    layers.push({points:beam.points,start:beam.start,duration:beam.end-beam.start,
      bundles:4,strands:6,samples:321,radius:.012,spread:.1,width:.024,twist:2.5,
      color:'#6adfff',endColor:'#ff6be0',intensity:3.5,pulse:.75,frequency:2.3})
  }
  check(array(layers,16)&&lights.length+(beam?2:0)<=16,'too many layers or lights')
  let count=base.length
  const ids=new Set(parts.map(p=>p.id))
  for(const {start=0,parent,...layer} of layers){
    check(parent===undefined||ids.has(parent),'unknown strand parent')
    check(range(start,0,duration),'strand start')
    strands({...layer,time:0})
    count+=(layer.strands??4)*(layer.samples??161)*(layer.bundles??3)
  }
  check(count<=100000&&(count||parts.length),'empty scene or >100000 points')
  const totals={instances:parts.length,meshes:unique.size,vertices,triangles,points:count}
  const rig=scene.rig?compileRig(scene.rig,parts):null
  let control
  if(scene.performance){
    const {id,...mapping}=scene.performance
    control={id,...sampler(mapping.av?mapping:{...mapping,duration,fps})}
    check(control.duration===duration&&control.fps===fps,'AV clock differs from scene')
  }
  function pose(time){
    const camera=cameraTrack?cameraAt(cameraTrack,time):scene.camera
    const lamps=lights.slice()
    const driven=bind(rig?rig(time):parts,control,lamps,time)
    if(beam){
      const power=1.6*Math.min(1,Math.max(0,(time-beam.start)/(beam.end-beam.start)))
      lamps.push({position:beam.points[0],color:'#72caff',power},{position:beam.points.at(-1),color:'#ff65cd',power})
    }
    const draws=parts.length?poses(driven.parts,time).map(p=>({...p,mesh:cache.get(p.mesh),material:materials[p.material]})):[]
    return {camera,draws,shade:createShader({camera,lights:lamps,time}),gain:driven.gain}
  }
  function job(settings={}){
    const {width=480,height=360,shutter=.5,time=0,film=false}=settings
    check(range(time,0,duration)&&range(shutter,0,1),'time or shutter out of range')
    check(!film||time===0,'film starts at time 0')
    check(!film||Math.round(duration*fps)>=2,'film must span at least two frames')
    const frames=film?Math.round(duration*fps):1
    const {cost,ss,temporal,profile}=choose({width,height,frames,fps,lights:lights.length+(beam?2:0),instances:parts.length,vertices,triangles,points:count},settings)
    const meta={totals,duration,frames,fps,width,height,time,ss,temporal,shutter,cost,profile}
    if(cost.pass){
      const {camera,draws}=pose(time)
      meta.camera=camera
      if(draws.length)meta.framing=inspect({width,height,camera,draws})
    }
    function sample(t){
      const {camera,draws,shade,gain}=pose(t)
      const size={width:width*ss,height:height*ss,camera}
      // Avoid lighting internal surfaces in dense assemblies. The temporary
      // depth plane is released before compositing and fits its scratch allowance.
      const depthPrepass=cost.work.depthPrepass
      const {rgb,depth,stats}=raster({...size,draws,shade,depthPrepass,background:scene.background??'#070912'})
      let cloud=base
      for(const {start=0,parent,...layer} of layers)if(t>=start){
        if(parent){
          const m=draws.find(d=>d.id===parent).matrix
          layer.points=layer.points.map(([x,y,z])=>[0,1,2].map(j=>m[j]*x+m[j+4]*y+m[j+8]*z+m[j+12]))
        }
        cloud=cloud.concat(strands({...layer,time:t-start}).points)
      }
      if(gain!==1)cloud=cloud.map(p=>({...p,intensity:(p.intensity??1)*gain}))
      const comp=compose({...size,rgb,depth,points:cloud,bloom:scene.bloom??.45,exposure:scene.exposure??0})
      meta.sample={time:t,raster:stats,particles:comp.stats}
      return ss===1?comp.rgba:downsample(comp.rgba,width,height,ss)
    }
    function frame(i=0){
      check(cost.pass,'preflight failed '+cost.reasons.join(', '))
      check(Number.isInteger(i)&&i>=0&&i<frames,'frame index')
      const center=film?Math.min(duration,i/fps):time
      if(temporal===1||!shutter)return sample(center)
      const sum=accumulate(width,height)
      for(let j=0;j<temporal;j++)sum.add(sample(Math.max(0,Math.min(duration,center+((j+.5)/temporal-.5)*shutter/fps))))
      return sum.finish()
    }
    return {meta,frame}
  }
  function auditMotion({radii,steps=24,...options}){
    check(Number.isInteger(steps)&&steps>=1&&steps<=240&&parts.length*(steps+1)<=500000,'motion audit step limit')
    const keys=Object.keys(radii)
    check(keys.length>0&&keys.length<=128,'1..128 world radii required')
    const frames=Array.from({length:steps+1},(_,i)=>{
      const time=duration*i/steps
      const lookup=new Map(pose(time).draws.map(d=>[d.id,d.matrix]))
      return {time,objects:keys.map(id=>{
        const m=lookup.get(id)
        check(m,'unknown audit id '+id)
        return {id,center:[m[12],m[13],m[14]],radius:radii[id]}
      })}
    })
    return audit({...options,frames})
  }
  return {job,scene:frozen,totals,auditMotion}
}
