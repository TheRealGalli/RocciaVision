import rain from './core/worlds/rain.js'
import {compileWetSource} from './core/wet-source.js'

// Authoring helper. Input metres, seconds, +Y up, wind toward +X/+Z.
// Frame conventions match createUnits(). The frame is fixed and upright.
// Output shot is a fragment for particle_video. Supply a model source separately.
function fields(x, keys, label) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) throw TypeError(label+' must be an object')
  for (const k of Object.keys(x)) if (!keys.includes(k)) throw TypeError('unknown '+label+'.'+k)
}
function number(x, name, lo=-1e30, hi=1e30) {
  if (!Number.isFinite(x) || x<lo || x>hi) throw RangeError(name+' outside '+lo+'..'+hi)
  return x
}
function vector(v, n, name) {
  if (!Array.isArray(v) || v.length!==n) throw TypeError(name+' needs '+n+' coordinates')
  for(let i=0;i<n;i++) number(v[i],name+'['+i+']')
  return v
}
export function localFrame(frame) {
  fields(frame,['scale','position','yaw','roll','pitch'],'frame')
  const s=number(frame.scale,'frame.scale',1e-30)
  const {position=[0,0,0],yaw=0,pitch=0,roll=0}=frame
  if(pitch!==0 || roll!==0) throw RangeError('horizontal frame required')
  const [ox,oy,oz]=vector(position,3,'frame.position')
  number(yaw,'frame.yaw')
  const c=Math.cos(yaw), b=Math.sin(yaw)
  const xz=(x,z)=>[(c*x+b*z)/s,(-b*x+c*z)/s]
  function point(p, name) {
    const [x,y,z]=vector(p,3,name)
    const [u,v]=xz(x-ox,z-oz)
    return [u,(y-oy)/s,v].map(t=>number(t,name))
  }
  return {s,position,xz,point}
}

export function rainMetres(input) {
  fields(input,['frame','floorY','height','speed','gravity','wind','width','depth',
    'roof','runoff','sphere','wetSource','model'],'rain')
  const {s,position,xz,point}=localFrame(input.frame)
  const length=(x,k,lo,hi)=>number(number(x,k)/s,k+' in rain units',lo,hi)
  const native=name=>rain.set[name][0]
  const [wind,windZ]=input.wind===undefined?[native('wind'),native('windZ')]:xz(...vector(input.wind,2,'wind'))
  const floorY=input.floorY===undefined?native('floorY'):number((number(input.floorY,'floorY')-position[1])/s,'floorY in rain units',-3000,3000)
  const param=(name,lo,hi)=>input[name]===undefined?native(name):length(input[name],name,lo,hi)
  const height=param('height',50,6000)
  const ambient={floorY,height,speed:param('speed',40,4000),
    gravity:param('gravity',100,8000),
    wind:number(wind,'wind in rain units',-2400,2400),
    windZ:number(windZ,'windZ in rain units',-2400,2400)}
  ambient.width=param('width',100,9000)
  ambient.depth=param('depth',100,8000)
  const shot={environment:'rain',ambient}
  const warnings=[]
  const {roof,sphere,wetSource:source,model}=input
  if(input.runoff!==undefined&&input.runoff!==0){
    if(roof===undefined||sphere!==undefined)throw Error('runoff requires a roof without a sphere')
    ambient.runoff=length(input.runoff,'runoff',120,6000)
    if(source!==undefined)warnings.push('Runoff lands on the floor only. The wet mask covers direct rain.')
  }
  const top=floorY+height
  const f32=Math.fround
  const top32=f32(f32(floorY)+f32(height))
  if(roof!==undefined) {
    fields(roof,['center','radius','width','depth'],'roof')
    const [roofX,roofY,roofZ]=point(roof.center,'roof.center')
    if(!(f32(roofY)>f32(floorY) && f32(roofY)<=top32)) throw RangeError('roof must be above floor and at or below emitter')
    const disk=roof.radius!==undefined
    if(disk && (roof.width!==undefined || roof.depth!==undefined))
      throw TypeError('choose disk radius or rectangle width and depth')
    const roofRadius=disk?length(roof.radius,'roof.radius',1,4500):length(roof.width,'roof.width',2,9000)/2
    const roofDepth=disk?0:length(roof.depth,'roof.depth',2,9000)/2
    Object.assign(ambient,{roofX,roofY:Math.min(roofY,top),roofZ,roofRadius,roofDepth})
  }
  if(sphere!==undefined) {
    fields(sphere,['center','radius'],'sphere')
    const [sphereX,sphereY,sphereZ]=point(sphere.center,'sphere.center')
    const sphereRadius=length(sphere.radius,'sphere.radius',1,4000)
    if(sphereY+sphereRadius<=floorY || sphereY-sphereRadius>=top)
      throw RangeError('sphere outside open fall interval')
    Object.assign(ambient,{sphereX,sphereY,sphereZ,sphereRadius})
    if(sphereY+sphereRadius>=top) warnings.push('Some drops may originate inside the sphere and be discarded.')
    if(source!==undefined) warnings.push('Sphere affects rain only. wetSource has no spherical occlusion.')
  }
  if(source===undefined) {
    if(model!==undefined) throw TypeError('model requires wetSource')
    return {shot,warnings}
  }

  fields(source,['centerXZ','radius','from','duration','soak','halfLife'],'wetSource')
  if(model!==undefined) fields(model,['position','size'],'model')
  const [x,y,z]=model?.position===undefined?[0,0,0]:point(model.position,'model.position')
  const size=model?.size===undefined?900:length(model.size,'model.size',1,1e30)
  // C[k] is the rest position before size/900 and layer translation.
  const k=900/size
  const rest=(a,b,c)=>[(a-x)*k,(b-y)*k,(c-z)*k]
  const [cx,cz]=source.centerXZ===undefined?[position[0],position[2]]:vector(source.centerXZ,2,'wetSource.centerXZ')
  const [u,v]=xz(cx-position[0],cz-position[2])
  const wetSource={center:rest(u,top,v),wind:[wind*k,windZ*k],speed:ambient.speed*k,gravity:ambient.gravity*k}
  if(source.radius!==undefined) wetSource.radius=number(source.radius,'wetSource.radius')/s*k
  for(const name of ['from','duration','soak','halfLife']) {
    if(source[name]!==undefined) wetSource[name]=source[name]
  }
  if(roof!==undefined) {
    const center=rest(ambient.roofX,ambient.roofY,ambient.roofZ)
    if(f32(center[1])<=f32((floorY-y)*k)) throw RangeError('shelter collapses onto floor in rest coordinates')
    wetSource.shelter={center,
      radius:ambient.roofRadius*k,depth:ambient.roofDepth*k}
  }
  compileWetSource(wetSource) // Keep validation + defaults owned by the model compiler.
  shot.set={x,y,z,size,spin:0,wet:1,wetSource}
  return {shot,warnings}
}
