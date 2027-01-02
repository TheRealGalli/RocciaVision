import assert from 'node:assert/strict'
import {makeShader} from '../../engine/solids/shade.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {createGPURenderer} from '../../engine/solids/gpu.js'

const {PI,sin,cos,sqrt} = Math
// White full metal has unit Fresnel and zero diffuse contribution. Evaluate
// an individual incident direction, including the projected cosine.
function ggx(nv,nl,vl,a2) {
  if (nl<=0) return 0
  const nh=(nv+nl)/sqrt(2+2*vl)
  const q=1+(a2-1)*nh*nh
  const smith=nl*sqrt(a2+(1-a2)*nv*nv)+nv*sqrt(a2+(1-a2)*nl*nl)
  return nl*a2/(2*PI*q*q*smith)
}

// Independent midpoint quadrature of a disk facing the surface from unit
// distance. The area to solid-angle Jacobian is cos(theta) / distance².
function reference(vx,nv,lx,ly,nl,radius,a2) {
  let total=0
  const rings=64,sectors=128
  for (let i=0;i<rings;i++) {
    const r=radius*(i+.5)/rings
    const inv=1/sqrt(1+r*r)
    for (let j=0;j<sectors;j++) {
      const t=2*PI*(j+.5)/sectors
      const u=r*cos(t), v=r*sin(t)
      const x=lx+u*(1-lx*lx/(1+nl))-v*lx*ly/(1+nl)
      const z=nl-u*lx-v*ly
      total+=ggx(nv,z*inv,(vx*x+nv*z)*inv,a2)*(2*r/radius)*inv**3
    }
  }
  return total/(rings*sectors)
}
const plane={
  hit:(o,d)=>d[2]<0?{point:[0,0,0],normal:[0,0,1],index:0,t:1}:null,
  occluded:()=>false
}
let cases=0, baseline=0, improved=0, denominator=0
for (const nv of [1,.75,.4]) {
  const vx=sqrt(1-nv*nv), ray=[-vx,0,-nv]
  let before=0,after=0,energy=0
  for (const roughness of [.16,.25]) for (const radius of [.12,.36]) {
    const a2=roughness**4
    for (const across of [false,true]) for (const factor of [-1.6,-1.2,-1,-.8,-.4,0,.4,.8,1,1.2,1.6]) {
      const theta=factor*Math.atan(radius), c=cos(theta), s=sin(theta)
      const lx=-vx*c+(across?0:nv*s),ly=across?s:0,nl=nv*c+(across?0:vx*s)
      if(nl<=0)continue
      const expected=reference(vx,nv,lx,ly,nl,radius,a2)
      const old=ggx(nv,nl,vx*lx+nv*nl,a2+.25*radius*radius/(1+radius*radius))
      const shade=makeShader({
        objects:[{material:'m'}],ambient:0,background:'#000000',
        materials:{m:{roughness,metalness:1,color:'#ffffff',emission:0}},
        lights:[{position:[lx,ly,nl],power:1.01,color:'#ffffff',radius}]
      },plane)
      const current=shade([vx,0,nv],ray,()=>0)[0]
      assert.ok(Number.isFinite(current)&&current>=0)
      before+=Math.abs(expected-old)
      after+=Math.abs(expected-current)
      energy+=expected
      cases++
    }
  }
  assert.ok(after<before*.5,'disk integral should improve each view')
  console.log('N·V',nv,'relative L1 before/after',before/energy,after/energy)
  baseline+=before;improved+=after;denominator+=energy
}
console.log('Disk directions',cases,'aggregate relative L1',baseline/denominator,improved/denominator)

async function compareGPU() {
  let gpu
  try { gpu=await createGPURenderer() }
  catch(e) {
    if(e.code!=='ERR_GPU_UNAVAILABLE')throw e
    console.log('SKIP GPU',e.message)
    return
  }
  try {
    for(const angle of [0,.5,1.15]) {
      const scene=normalizeScene({
        size:[32,24],samples:3,ambient:.01,background:'#000000',
        camera:{eye:[0,0,3],fov:36},
        objects:[{shape:'sphere',size:[1.65,1.65,1.65]}],
        materials:{default:{color:'#ffca77',metalness:1,roughness:.16}},
        lights:[{position:[4*sin(angle),0,4*cos(angle)],power:1,radius:1}]
      })
      const cpu=(await renderCPU(scene)).data,device=(await gpu.render(scene)).data
      let err=0,max=0
      for(let i=0;i<device.length;i++) if(i%4!==3){
        err+=Math.abs(cpu[i]-device[i]);max=Math.max(max,device[i])
      }
      const mae=err/(32*24*3)
      console.log('Metal disk GPU',angle,{mae,max})
      assert.ok(max>80&&mae<.3)
    }
  } finally { gpu.close() }
}
await compareGPU()
