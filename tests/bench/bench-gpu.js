// Offline frame-time probe, never saves a scene, frame or asset.
// node tests/bench/bench-gpu.js path/to/model.rvp [width height pointBudget]
// Includes CPU control, poses, visibility, uploads, command submission and a
// GPU queue fence per frame. Excludes desktop compositing, VSync and readback.
import {withHeavyJob} from '../../engine/heavy.js'
import {readParticles} from '../../engine/particle-pack.js'
import {chip,closeChip} from '../../engine/video.js'
import {createRenderer,GAME_FRAME_FLOATS} from '../../engine/game/draw.js'
import {createMotion,createRig} from '../../engine/game/animation.js'
import {createMotor} from '../../engine/game/movement.js'
import {distribution} from '../../engine/game/clock.js'

const [file,w='1280',h='720',limit='250000']=process.argv.slice(2)
const width=Number(w),height=Number(h),pointBudget=Number(limit)
if(!file||!file.toLowerCase().endsWith('.rvp')||![width,height].every(x=>Number.isSafeInteger(x)&&x>=128&&x<=4096)||
   !Number.isSafeInteger(pointBudget)||pointBudget<16||pointBudget>1000000)
  throw Error('node tests/bench/bench-gpu.js model.rvp [width height pointBudget]')

const warmup=30, samples=120, count=16, maxInstances=24,maxJoints=32
await withHeavyJob('game offscreen WebGPU',async()=>{
  const rows=readParticles(file,32768)
  const {dev:device,errors}=await chip()
  let renderer,target
  try{
    const format='bgra8unorm'
    renderer=await createRenderer({device,format,maxInstances,maxJoints,pointBudget})
    const meta=renderer.register('source',rows)
    const extent=Math.max(meta.radius,1)
    target=device.createTexture({size:[width,height],format,usage:GPUTextureUsage.RENDER_ATTACHMENT})
    const view=target.createView(),camera={position:[0,0,0],fov:1.26}
    const instances=[],layers=[{pose:{part:{rotate:[0,0,0]}}}]
    for(let i=0;i<count;i++){
      const instance={key:'source',scale:1.2/extent,size:i%8===0?2:1,
        position:[(i%4-1.5)*2.5,(Math.floor(i/4)-1.5)*2.2,-8-(i%3)*.65]}
      if(i%4===0)instance.rig=createRig([{name:'part',firstPart:rows[11]}])
      if(i%8===3)instance.impact={radius:extent,impulse:.7*extent,gravity:2*extent,floor:-extent,cell:extent*.04}
      instances.push(instance)
    }
    const floor=[{id:1,min:[-10,-1,-10],max:[10,0,10]}]
    const motor=createMotor(),motion=createMotion()
    const input={x:0,z:0,yaw:0}
    const elapsed=[],encoding=[],points=[],vertices=[],uploads=[],calls=[]
    await device.queue.onSubmittedWorkDone()
    for(let frame=0;frame<warmup+samples;frame++){
      const start=performance.now(),t=frame/60
      for(let j=0;j<2;j++){
        input.x=.23*Math.cos(4*t)
        input.yaw=.12*Math.sin(3*t)
        motor.step(1/120,input,floor)
        const offset=motion.step(1/120,{velocity:motor.velocity,grounded:motor.grounded,
          yaw:input.yaw,fire:j===0&&frame%5===0})
        camera.yaw=input.yaw+offset.yaw;camera.pitch=offset.pitch;camera.roll=offset.roll
        for(let k=0;k<3;k++)camera.position[k]=motor.position[k]+offset.offset[k]
      }
      for(let i=0;i<count;i++){
        const s=instances[i]
        s.yaw=.38*Math.sin(t*2+i)
        if(s.rig){
          layers[0].pose.part.rotate[2]=30*Math.sin(t*4+i)
          s.rig.sample(layers)
        }
        if(s.impact)s.impact.age=(.2+t+i*.33)%1.3
      }
      const stats=renderer.draw(view,width,height,camera,instances)
      const submitted=performance.now()
      await device.queue.onSubmittedWorkDone()
      const complete=performance.now()
      if(errors.length)throw Error(errors.join('\n'))
      if(frame<warmup)continue
      elapsed.push(complete-start);encoding.push(submitted-start)
      points.push(stats.points);vertices.push(stats.vertices)
      uploads.push(stats.uploadedBytes);calls.push(stats.drawCalls)
    }
    const range=a=>({min:Math.min(...a),max:Math.max(...a)})
    const modelBytes=meta.bytes,transformBytes=(GAME_FRAME_FLOATS+32*maxInstances+16*maxJoints)*4
    console.log(JSON.stringify({
      run:'WebGPU offscreen with one completion fence per frame',
      size:[width,height],warmup,samples,pointBudget,instances:count,rigged:4,impacts:2,discs:2,
      sourceRows:meta.count,points:range(points),vertices:range(vertices),drawCalls:range(calls),
      frameMs:distribution(elapsed),over16_67ms:elapsed.filter(x=>x>16.67).length,
      cpuToSubmitMs:distribution(encoding),
      bytes:{modelBytes,transformBytes,colorAndDepthEstimate:width*height*8,
        inactiveShadowBytes:48,estimatedGpuTotal:modelBytes+transformBytes+width*height*8+48,uploadPerFrame:range(uploads)}
    },null,2))
  }finally{target?.destroy();renderer?.destroy();closeChip()}
})
