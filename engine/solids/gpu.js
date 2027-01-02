import {regionBounds} from './cpu-raster.js'
import {pack} from './gpu-pack.js'
import {shader} from './gpu-shader.js'

const unavailable = (message,cause) =>
  Object.assign(new Error('solids GPU: '+message,{cause}),{code:'ERR_GPU_UNAVAILABLE'})

// A renderer owns its device and performs one render at a time. Capture
// asynchronous driver errors rather than returning an apparently black image.
async function checked(device,job) {
  device.pushErrorScope('out-of-memory')
  device.pushErrorScope('internal')
  device.pushErrorScope('validation')
  let result, failure
  try { result = await job() }
  catch (error) { failure = error }
  const errors = await Promise.all([device.popErrorScope(),device.popErrorScope(),device.popErrorScope()])
  if (failure) throw failure
  for (const error of errors) if (error) throw new Error('solids GPU: '+error.message)
  return result
}

async function draw(device,pipeline,api,scene,check,region) {
  const {x,y,width,height}=regionBounds(scene.size,region)
  const {uniforms,solids,nodes,lamps,pattern} = pack(scene)
  const [stride,,samples,,lightCount] = uniforms
  const pixels = width*height
  const data = new Uint8ClampedArray(pixels*4)
  // At most 6 MiB of tile buffers, even for a 4096² frame. Bound the number
  // of paths in flight to avoid long waits on cancel and driver watchdogs.
  const complexity = (1+lightCount)*Math.sqrt(scene.objects.length)
  const paths = Math.max(2048,Math.floor(2097152/complexity))
  const limit = Math.min(262144,pixels,paths)
  // Start each cropped tile on a row boundary. The camera and hash still
  // use the original full-resolution pixel index on every invocation.
  const cropped=width!==stride
  const capacity = cropped?Math.max(1,Math.floor(limit/width))*width:limit
  const batch = Math.max(1,Math.min(16,Math.floor(paths/capacity)))
  const film = new Float32Array(uniforms.buffer)
  if(cropped)film[27]=width
  const usage = api.GPUBufferUsage
  const buffers = []
  function buffer(size,flags,input) {
    const b = device.createBuffer({size,usage:flags})
    buffers.push(b)
    if (input) device.queue.writeBuffer(b,0,input)
    return b
  }
  try {
    const config = buffer(uniforms.byteLength,usage.UNIFORM|usage.COPY_DST)
    const inputs = [solids,nodes,lamps,pattern].map(x=>buffer(x.byteLength,usage.STORAGE|usage.COPY_DST,x))
    const accum = buffer(capacity*16,usage.STORAGE)
    const rgba = buffer(capacity*4,usage.STORAGE|usage.COPY_SRC)
    const stage = buffer(capacity*4,usage.MAP_READ|usage.COPY_DST)
    const group = device.createBindGroup({
      layout:pipeline.getBindGroupLayout(0),
      entries:[config,...inputs,accum,rgba].map((buffer,binding)=>({binding,resource:{buffer}}))
    })
    for (let offset=0;offset<pixels;offset+=capacity) {
      const n = Math.min(capacity,pixels-offset)
      uniforms.set([y*stride+x+(cropped?offset/width*stride:offset),n],6)
      for (let s=0;s<samples;s+=batch) {
        check()
        const end = Math.min(samples,s+batch)
        film.set([s,end],25)
        device.queue.writeBuffer(config,0,uniforms)
        const encoder = device.createCommandEncoder()
        const pass = encoder.beginComputePass()
        pass.setPipeline(pipeline)
        pass.setBindGroup(0,group)
        pass.dispatchWorkgroups(Math.ceil(n/64))
        pass.end()
        if (end===samples) encoder.copyBufferToBuffer(rgba,0,stage,0,n*4)
        device.queue.submit([encoder.finish()])
        if (end!==samples) await device.queue.onSubmittedWorkDone()
      }
      await stage.mapAsync(api.GPUMapMode.READ,0,n*4)
      try {
        check()
        data.set(new Uint8Array(stage.getMappedRange(0,n*4)),offset*4)
      } finally { stage.unmap() }
    }
    return {width,height,data}
  } finally { for (const b of buffers) b.destroy() }
}

// Keep native Dawn lazy and isolated. No global installation of WebGPU names,
// no shared state with the particle renderer and no implicit software adapter.
export async function createGPURenderer({signal}={}) {
  signal?.throwIfAborted()
  if (process.env.VISIONS_GPU==='0') throw unavailable('disabled by VISIONS_GPU')
  let native, gpu, device
  try {
    native = await import('webgpu')
    gpu = native.create([])
    const adapter = await gpu.requestAdapter({powerPreference:'high-performance'})
    if (!adapter || adapter.info?.isFallbackAdapter) throw new Error('no hardware adapter')
    device = await adapter.requestDevice()
  } catch (error) {
    throw unavailable(error.message,error)
  }
  let failure, busy=false
  device.lost.then(info=>{failure=new Error('solids GPU: device lost '+info.message)})
  function close() {
    if (gpu) device.destroy()
    gpu = null // release Dawn's event loop binding even when the owner retains the renderer
  }
  try {
    signal?.throwIfAborted()
    const pipeline = await checked(device,async()=>{
      const module = device.createShaderModule({code:shader,label:'Roccia solids'})
      const info = await module.getCompilationInfo()
      const errors = info.messages.filter(m=>m.type==='error')
      if (errors.length) throw new Error(errors.map(m=>'WGSL '+m.lineNum+': '+m.message).join('\n'))
      return device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}})
    })
    signal?.throwIfAborted()
    async function render(scene,{signal,region}={}) {
      if(Object.values(scene.materials).some(m=>m.transmission>0))
        throw unavailable('Transmission requires CPU')
      function check() {
        signal?.throwIfAborted()
        if (!gpu) throw new Error('solids GPU: renderer closed')
        if (failure) throw failure
      }
      check()
      if (busy) throw new Error('solids GPU: renderer busy')
      busy = true
      try {
        const image = await checked(device,()=>draw(device,pipeline,native.globals,scene,check,region))
        check()
        return image
      } finally { busy = false }
    }
    return {render,close}
  } catch (error) {
    close()
    throw error
  }
}

export async function renderGPU(scene,options={}) {
  const renderer = await createGPURenderer(options)
  try { return await renderer.render(scene,options) }
  finally { renderer.close() }
}
