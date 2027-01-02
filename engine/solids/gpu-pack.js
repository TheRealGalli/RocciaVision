// Fixed binary ABI for gpu-shader.js. Keep the scene in camera-relative
// coordinates so a large translation does not quantize a small assembly.
import {prepare} from './geometry.js'
import {linearRGB} from './shade.js'
import {samplePattern, cameraBasis} from './cpu-camera.js'

const kinds = {sphere:0, cylinder:1, box:2, capsule:3, torus:4}

// Pre-order BVH with a skip link after each subtree. One primitive per
// leaf avoids running distance iterations for nearby but disjoint parts.
// Indices up to 1023 are exact in the w components of these two vec4s.
function hierarchy(items) {
  const tree = new Float32Array((2*items.length-1)*8)
  let cursor = 0
  function visit(group) {
    const start = cursor
    cursor += 8
    const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity]
    for (const q of group) {
      for (let k=0;k<3;k++) {
        const pad = 1e-6*(Math.abs(q.center[k])+q.a+q.b+q.c)
        lo[k] = Math.min(lo[k],q.lo[k]-pad)
        hi[k] = Math.max(hi[k],q.hi[k]+pad)
      }
    }
    const leaf = group.length===1
    if (!leaf) {
      const extents = hi.map((x,k)=>x-lo[k])
      const axis = extents.indexOf(Math.max(...extents))
      group.sort((a,b)=>a.center[axis]-b.center[axis])
      const mid = group.length >>> 1
      visit(group.slice(0,mid))
      visit(group.slice(mid))
    }
    tree.set([...lo,cursor/8,...hi,leaf ? group[0].index : -1],start)
  }
  visit(items)
  return tree
}

export function pack(scene) {
  const {size:[w,h],samples,seed,camera,objects,lights,materials} = scene
  if (![w,h].every(n=>Number.isInteger(n) && n>0 && n<=4096) ||
      !Array.isArray(objects) || !objects.length || objects.length>512 ||
      !Array.isArray(lights) || lights.length>16)
    throw new RangeError('solids GPU: scene exceeds bounds')
  const pattern = samplePattern(samples)
  const {forward,right,up,step} = cameraBasis(camera,w,h)
  const relative = p => p.map((v,k)=>v-camera.eye[k])
  const solids = new Float32Array(objects.length*28)
  const nodes = hierarchy(objects.map((object,i)=>{
    const q = prepare({...object,center:relative(object.center)},i)
    const {color,roughness,metalness,emission} = materials[object.material]
    solids.set([...q.center,kinds[q.shape],q.a,q.b,q.c,q.r,
      ...q.m.slice(0,3),0,...q.m.slice(3,6),0,...q.m.slice(6),0,
      ...linearRGB(color),roughness**2,metalness,emission,0,0],28*i)
    return q
  }))
  const active = lights.filter(l=>l.power>0)
  const lamps = new Float32Array(Math.max(1,active.length)*8)
  active.forEach(({position,radius,color,power},i)=>{
    lamps.set([...relative(position),radius,...linearRGB(color).map(x=>x*power),0],8*i)
  })
  const uniforms = new Uint32Array(28)
  uniforms.set([w,h,samples,seed,active.length,nodes.length/8])
  new Float32Array(uniforms.buffer).set([...forward,step,...right,camera.aperture,
    ...up,camera.focus,...linearRGB(scene.background),scene.ambient,2**scene.exposure],8)
  return {uniforms,solids,nodes,lamps,pattern}
}
