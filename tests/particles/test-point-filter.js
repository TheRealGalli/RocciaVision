// Keep the GPU's colour, exposure and coverage channels on one footprint.
import assert from 'node:assert/strict'
import {chip,envOf,closeChip} from '../../engine/video.js'
import {openStage} from '../../engine/core/stage.js'

const env=envOf('.')
// Raise individual point power above the adaptive low-light fallback.
const doc={size:[288,320],fps:30,hold:0,duration:3,acts:[{world:'jet',set:{light:2,intensity:3}}]}
for(const bad of [{pointFilter:'blur'},{shutter:1.02},{shutter:null},{shutter:-.1},{staticGrain:'yes'}])
  await assert.rejects(openStage({...doc,...bad},env,{plan:true}),/pointFilter|shutter|staticGrain/)

async function spread(device){
  const grid=128,n=grid**2,N=4*grid
  const base=env.text.base
  const deposit=base.slice(base.indexOf('var<private> rvWriteDepth'),base.indexOf('struct V{'))
  const code=`
const W=${N}u;const H=W;const NP=W*H;const CH=7u;const COLOR=true;
const RV_Z_ENABLED=false;const RV_Z=vec3f(0.,4.,.08);
@group(0) @binding(0) var<storage,read_write> acc:array<atomic<u32>>;
var<private> peso:f32=1.;var<private> own:vec3f;var<private> cop:f32;
${deposit}
@compute @workgroup_size(128)
fn check(@builtin(global_invocation_id) id:vec3u){
 let i=id.x;
 let a=i%128u;let b=i/128u;
 let xy=vec2f(vec2u(a,b));
 own=vec3f(.25,.5,.75);cop=1.;
 let pos=4.*xy+.5+xy/128.;
 rv_spread(pos.x,pos.y,vec3f(1.,.3125,.125),1.);
}`
  const module=device.createShaderModule({code})
  assert.deepEqual((await module.getCompilationInfo()).messages.filter(m=>m.type==='error').map(m=>m.message),[])
  const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'check'}})
  const size=N*N*7*4,U=GPUBufferUsage
  const buffer=device.createBuffer({size,usage:U.STORAGE|U.COPY_SRC})
  const read=device.createBuffer({size,usage:U.COPY_DST|U.MAP_READ})
  try{
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding:0,resource:{buffer}}]})
    const enc=device.createCommandEncoder(),pass=enc.beginComputePass()
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(n/128);pass.end()
    enc.copyBufferToBuffer(buffer,0,read,0,size)
    device.queue.submit([enc.finish()])
    await read.mapAsync(GPUMapMode.READ)
    const data=new Uint32Array(read.getMappedRange())
    const expected=[2048,640,256,512,1024,1536,2048]
    let worst=0,variance=0
    for(let b=0;b<grid;b++)for(let a=0;a<grid;a++){
      let total=new Array(7).fill(0),x=0,y=0,xx=0,yy=0
      for(let j=0;j<4;j++)for(let k=0;k<4;k++){
        const s=((4*b+j)*N+(4*a+k))*7
        const w=data[s]/2048
        for(let l=0;l<7;l++)total[l]+=data[s+l]
        x+=k*w;y+=j*w;xx+=k*k*w;yy+=j*j*w
      }
      assert.deepEqual(total,expected)
      worst=Math.max(worst,Math.hypot(x-.5-a/grid,y-.5-b/grid))
      variance=Math.max(variance,Math.abs(xx-x*x-.25),Math.abs(yy-y*y-.25))
    }
    assert(worst<.002&&variance<.003,'centre '+worst+' variance '+variance)
    console.log('GPU 16,384 phases, 7 channels, max centroid and variance errors',worst,variance)
  }finally{read.unmap();read.destroy();buffer.destroy()}
}

try{
 const {dev,errors}=await chip()
 await spread(dev)
 const make=async options=>{
   const v=await openStage({...doc,...options},env)
   try{
     if(options.staticGrain)assert.equal(v.sheet(1)[0][2],1)
     const a=Buffer.from(await v.pixels(1))
     assert(a.some((x,i)=>i%4!==3&&x>30))
     const b=Buffer.from(await v.pixels(2))
     assert(!a.equals(b))
     assert(a.equals(await v.pixels(1)))
     return a
   }finally{await v.free()}
 }
 const ref=await make({})
 assert(ref.equals(await make({pointFilter:'linear'})))
 const q={staticGrain:true,pointFilter:'quadratic',pointOrder:'balanced'}
 const still=await make({...q,shutter:0})
 const smear=await make({...q,shutter:1})
 assert(!still.equals(smear))
 assert(!ref.equals(await make({pointFilter:'quadratic'})))
 await make({...q,occlusion:{depth:4,threshold:.08}})
 assert.deepEqual(errors,[])
 console.log('GPU jet, shutter, grain, depth and reverse seek OK')
}finally{closeChip()}
