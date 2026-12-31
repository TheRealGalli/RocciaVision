// Check assignments before any point is culled or blended.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'
import {layerCounts,layerQuotas,pointOrderWGSL} from '../../engine/core/particle-order.js'
const env=envOf('.')
const h=env.text.base.match(/^fn h\(.*$/m)[0]
const layers=shares=>shares.map(share=>({share}))
assert.deepEqual(layerCounts(layers([.35]),123),[123])
assert.deepEqual(layerCounts(layers([.25,.25]),123),[31,92])
assert.deepEqual(layerCounts(layers([.15,.22,.63]),123),[18,28,77])
assert.deepEqual(layerQuotas(layers([.33,.67]),100),[33,100])
assert.deepEqual(layerQuotas(layers([.33,.33,.34]),100),[33,66])
await assert.rejects(openStage({acts:[{world:'rain'}],pointOrder:'bad'},env,{plan:true}),/pointOrder/)

async function run(device,W,H){
  const n=W*H
  const cuts=layerQuotas(layers([.187,.344,.469]),n)
  const code=`
const W=${W}u;const H=${H}u;const NP=${n}u;
${h}
${pointOrderWGSL(true)}
@group(0) @binding(0) var<storage,read_write> rows:array<vec4u>;
@compute @workgroup_size(128)
fn check(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;if(i>=NP){return;}
  let slot=rv_quota_layer(i,vec2f(${cuts[0]}.,${cuts[1]}.));
  let rank=rvQuotaRank;
  let row=rv_model_row(i,f32(NP));
  let repeated=rv_model_row(i,997.);
  let next=rv_quota_layer(i,vec2f(f32(NP)));
  let stable=rv_model_row(i,f32(NP));
  rows[i]=vec4u(rank,slot,repeated,select(NP,row,next==0u && stable==row));
}`
  const module=device.createShaderModule({code})
  assert.deepEqual((await module.getCompilationInfo()).messages.filter(m=>m.type==='error').map(m=>m.message),[])
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'check'}})
  const size=n*16,U=GPUBufferUsage
  const buffer=device.createBuffer({size,usage:U.STORAGE|U.COPY_SRC})
  const read=device.createBuffer({size,usage:U.COPY_DST|U.MAP_READ})
  try{
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]})
    const enc=device.createCommandEncoder(),pass=enc.beginComputePass()
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,group)
    pass.dispatchWorkgroups(Math.ceil(n/128))
    pass.end()
    enc.copyBufferToBuffer(buffer,0,read,0,size)
    device.queue.submit([enc.finish()])
    await read.mapAsync(GPUMapMode.READ)
    const data=new Uint32Array(read.getMappedRange())
    const rankSeen=new Uint8Array(n),rowsSeen=new Uint8Array(n)
    const bins=Array.from({length:3},()=>new Uint32Array(997))
    const counts=[0,0,0]
    for(let i=0;i<n;i++){
      const rank=data[i*4],layer=data[i*4+1],small=data[i*4+2],row=data[i*4+3]
      if(rank>=n||rankSeen[rank]++)throw Error('Repeated or invalid rank '+rank)
      if(row>=n||rowsSeen[row]++)throw Error('Repeated, unstable or invalid row '+row)
      if(layer!==(rank<cuts[0]?0:rank<cuts[1]?1:2))throw Error('Incorrect layer at '+i)
      if(small>=997)throw Error('Row out of range')
      bins[layer][small]++
      counts[layer]++
    }
    assert.deepEqual(counts,[cuts[0],cuts[1]-cuts[0],n-cuts[1]])
    for(const samples of bins)assert(Math.max(...samples)-Math.min(...samples)<=1)
  }finally{read.unmap();read.destroy();buffer.destroy()}
}

try{
  const {dev,errors}=await chip()
  await run(dev,264,298)
  await run(dev,1000,1000)
  const testEnv={...env,build:{async cloud(){
    const a=new Float32Array(997*12)
    for(let i=0;i<997;i++)a.set([(i%31-15)*16,(Math.floor(i/31)-16)*16,0,1,0,0,1,0,.4,.7,.9,i%3],12*i)
    return a
  }}}
  const model=share=>({name:'model',share,set:{count:997,scene:'synthetic',dust:0,spin:0}})
  const world=(name,share)=>({name,share})
  const first=[model(.45),world('rain',.35),world('bubbles',.2)]
  const second=[model(.77),world('rain',.23)]
  const doc={size:[264,298],fps:30,hold:0,duration:4,pointOrder:'balanced',
    acts:[{world:first},{world:second,from:2,travel:{seconds:.8}}]}
  const v=await openStage(doc,testEnv)
  try{
    const n=v.W*v.H
    assert.deepEqual(v.sheet(2)[32],[...layerQuotas(first,n),...layerQuotas(second,n)])
    assert.deepEqual(v.sheet(3.9)[32],[...layerQuotas(second,n),n,n])
    const image=Buffer.from(await v.pixels(2))
    assert(image.some((x,i)=>i%4!==3&&x>30))
    await v.pixels(3.5)
    assert(image.equals(await v.pixels(2)))
  }finally{await v.free()}
  assert.deepEqual(errors,[])
  console.log('GPU layer counts, 1,078,672 unique point addresses, shifted cycles and transition replay OK')
}finally{closeChip()}
