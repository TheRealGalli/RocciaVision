// node tests/core/test-depth-light.js   One compute invocation, no image or video output.
import assert from 'node:assert/strict'
import {depthLightWGSL} from '../../engine/core/depth-light.js'

assert.deepEqual([...depthLightWGSL.matchAll(/\bfn (\w+)\(/g)].map(m=>m[1]),
  ['rlNormal','rlLight','rlAir','rlProject'])
assert.doesNotMatch(depthLightWGSL,/@(group|binding)|textureLoad|var<|\$|\bpp?\(/)

const webgpu = await import('webgpu').catch(error=>{
  if(error.code!=='ERR_MODULE_NOT_FOUND') throw error
})
const gpu = webgpu?.create([])
const adapter = await gpu?.requestAdapter()
if(!adapter){
  console.log('✓ Depth-light interface. Skipped WGSL execution, no WebGPU adapter.')
}else{
  const device = await adapter.requestDevice()
  try {
    const code = depthLightWGSL + `
@group(0) @binding(0) var<storage, read_write> rows: array<vec4f, 10>;
@compute @workgroup_size(1)
fn check(){
  let f = rlNormal(vec2f(0));
  let lamp = vec3f(0, 0, 2);
  rows[0] = vec4f(f, rlAir(0, 2));
  rows[1] = vec4f(rlNormal(vec2f(1, -2)), rlAir(2, 0.5));
  rows[2] = vec4f(rlLight(f, lamp, 0), rlAir(-1, 2));
  rows[3] = vec4f(rlLight(f, -lamp, 0), rlAir(2, -1));
  rows[4] = vec4f(rlLight(f, lamp, 1), rlAir(4, 0.5));
  rows[5] = vec4f(rlProject(vec3f(-4, 1, 0), 8), 0);
  rows[6] = vec4f(rlProject(vec3f(-4, 1, 4), 8), 0);
  rows[7] = vec4f(rlProject(vec3f(-4, 1, -8), 8), 0);
  rows[8] = vec4f(rlProject(vec3f(-4, 1, 8), 8), 0);
  rows[9] = vec4f(rlLight(vec3f(0), vec3f(0), 2), rlProject(vec3f(0,0,7.99), 8).z);
}`
    const module=device.createShaderModule({code})
    const info=await module.getCompilationInfo()
    assert.deepEqual(info.messages.filter(m=>m.type==='error').map(m=>m.message),[])
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'check'}})
    const {GPUBufferUsage:U,GPUMapMode:M}=webgpu.globals,size=10*16
    const buffer=device.createBuffer({size,usage:U.STORAGE|U.COPY_SRC})
    const result=device.createBuffer({size,usage:U.MAP_READ|U.COPY_DST})
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]})
    const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,group)
    pass.dispatchWorkgroups(1)
    pass.end()
    encoder.copyBufferToBuffer(buffer,0,result,0,size)
    device.queue.submit([encoder.finish()])
    await result.mapAsync(M.READ)
    const rows=new Float32Array(result.getMappedRange())
    assert.ok(rows.every(Number.isFinite))
    const near=(i,values)=>values.forEach((v,j)=>assert.ok(Math.abs(rows[4*i+j]-v)<1e-5,'row '+i+' channel '+j))
    near(0,[0,0,1,1])
    const k=1/Math.sqrt(6)
    near(1,[-k,2*k,k,Math.exp(-1)])
    near(2,[1.13,1.02,.92,1])
    near(3,[.13,.165,.23,1])
    near(4,[.293,.2559,.2162,Math.exp(-2)])
    near(5,[-4,1,1])
    near(6,[-8,2,2])
    near(7,[-2,.5,.5])
    near(8,[0,0,0])
    assert.equal(rows[39],64)
    result.unmap()
    console.log('✓ Depth normals, warm key, cool fill, occlusion, haze and perspective on WebGPU')
  } finally { device.destroy() }
}
