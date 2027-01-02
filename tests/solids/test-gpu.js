import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {pack} from '../../engine/solids/gpu-pack.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {createGPURenderer, renderGPU} from '../../engine/solids/gpu.js'

const scene = normalizeScene({
  size:[47,35], samples:4, seed:0xffffffff, camera:{eye:[0,1.3,5],aperture:.04,focus:5},
  lights:[{position:[3,4,3],radius:.9},{position:[-2,2,2],radius:0,power:25,color:'#b3d3fc'}],
  objects:[
    {shape:'sphere',center:[-1.6,0,0],size:[.8,1.5,.9],rotation:[25,0,-12]},
    {shape:'torus',center:[-.5,0,0],size:[1.2,.3,1.2],rotation:[55,0,0],material:'gold'},
    {shape:'cylinder',center:[.53,0,0],size:[.55,1.4,.65],rotation:[0,12,24]},
    {shape:'capsule',center:[1.45,0,0],size:[.68,1.4,.68],material:'gold'},
    {shape:'box',size:[4.8,.4,2.4],center:[0,-.96,0],round:.15},
    {shape:'box',size:[6,.1,3],center:[0,-1.22,0]}
  ],
  materials:{gold:{color:'#fed030',roughness:.16,metalness:.95}}
})
const {nodes, uniforms} = pack(scene)
assert.equal(nodes.length,8*(2*scene.objects.length-1))
assert.deepEqual(Array.from(uniforms.slice(0,6)),[47,35,4,0xffffffff,2,11])
assert.equal(nodes[3],11)
assert.throws(()=>pack({...scene,size:[4097,16]}),/bounds/)
const signal = AbortSignal.abort()
await assert.rejects(renderGPU(scene,{signal}),{name:'AbortError'})
const old = process.env.VISIONS_GPU
try {
  process.env.VISIONS_GPU='0'
  await assert.rejects(renderGPU(scene),{code:'ERR_GPU_UNAVAILABLE'})
} finally {
  if (old===undefined) delete process.env.VISIONS_GPU
  else process.env.VISIONS_GPU=old
}

async function compare(gpu,input,name) {
  const {width,height,data} = await gpu.render(input)
  assert.deepEqual([width,height],input.size)
  assert.ok(data instanceof Uint8ClampedArray)
  assert.equal(data.length,width*height*4)
  const cpu = await renderCPU(input)
  let sum=0,large=0,max=0
  for (let i=0;i<data.length;i++) {
    if (i%4===3) { assert.equal(data[i],255); continue }
    const error = Math.abs(data[i]-cpu.data[i])
    sum+=error
    max=Math.max(max,error)
    if (error>5) large++
  }
  const n=width*height*3
  console.log(name,{mae:sum/n,max,large})
  assert.ok(sum/n<.35 && large/n<.005)
  return data
}

async function run() {
  let gpu
  try { gpu=await createGPURenderer() }
  catch (error) {
    if (error.code!=='ERR_GPU_UNAVAILABLE') throw error
    console.log('SKIP',error.message)
    return
  }
  try {
    await assert.rejects(gpu.render(scene,{signal}),{name:'AbortError'})
    const controller = new AbortController()
    const pending = gpu.render(scene,{signal:controller.signal})
    const duplicate = gpu.render(scene)
    controller.abort()
    await Promise.all([assert.rejects(pending,{name:'AbortError'}),assert.rejects(duplicate,/busy/)])
    await assert.rejects(gpu.render({...scene,samples:257}),/samples/)
    const first = await compare(gpu,scene,'solids')
    assert.deepEqual((await gpu.render(scene)).data,first)
    await assert.rejects(gpu.render(scene,{region:{x:1,y:0,width:47,height:1}}),/region/)
    async function checkRegion(s,full,region) {
      const {x,y,width,height}=region
      const crop=await gpu.render(s,{region})
      assert.deepEqual([crop.width,crop.height],[width,height])
      for(let j=0;j<height;j++){
        const a=((j+y)*s.size[0]+x)*4
        assert.deepEqual(crop.data.subarray(j*width*4,(j+1)*width*4),full.subarray(a,a+width*4))
      }
    }
    await checkRegion(scene,first,{x:46,y:34,width:1,height:1})
    await checkRegion(scene,first,{x:0,y:13,width:47,height:20})
    await checkRegion(scene,first,{x:7,y:8,width:29,height:24})
    // Cross multiple row-aligned tile boundaries and a short last row group.
    const tiled=normalizeScene({size:[539,519],samples:1,objects:[{}]})
    await checkRegion(tiled,(await gpu.render(tiled)).data,{x:4,y:3,width:529,height:509})
    await compare(gpu,normalizeScene({size:[19,17],lights:[],samples:17,
      ambient:0,materials:{default:{emission:.5,color:'#ab3301'}},
      objects:[{shape:'box',rotation:[6,5,4]}]}),'multi-pass')
    await compare(gpu,normalizeScene({size:[33,25],samples:1,
      camera:{eye:[0,0,0],target:[0,0,-1]},exposure:-.7,
      materials:{default:{roughness:0,metalness:1}},
      objects:[{shape:'sphere',size:[4,3,3]},{shape:'torus',center:[0,0,-1],rotation:[90,0,0]}]
    }),'inside')
    await compare(gpu,normalizeScene({size:[35,29],samples:3,
      camera:{eye:[800000,0,3],target:[800000,0,0]},lights:[{position:[800001,2,3]}],
      objects:[{shape:'torus',center:[800000,0,0],size:[1.9,.05,1.9],rotation:[80,30,0]}]
    }),'translated thin ring')
    const base=normalizeScene({size:[48,32],samples:4,
      objects:[{id:'ring',shape:'torus'}],
      tracks:[{path:'objects.ring.rotation',keys:[[0,[0,0,0]],[1,[75,0,0]]]}]
    })
    const before=await compare(gpu,sceneAt(base,0),'ring at 0 s')
    const after=await compare(gpu,sceneAt(base,1),'ring at 1 s')
    assert.notDeepEqual(before,after)
  } finally { gpu.close() }
  await assert.rejects(gpu.render(scene),/closed/)
  const single = normalizeScene({size:[16,16],samples:1,objects:[{shape:'sphere'}]})
  await compare({render:renderGPU},single,'single frame')
}
await run()
