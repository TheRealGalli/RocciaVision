// One synthetic native row. Read back the centroid at five sub-tick poses
// and compare it to an analytical circle. No image or model is written.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../../engine/game/world.js'
import {createRenderer} from '../../engine/game/draw.js'

if(process.argv.includes('--gpu'))test('GPU visual RVP orbit follows the shortest local arc, including backward sampling',async()=>{
  const {withHeavyJob}=await import('../../engine/heavy.js')
  await withHeavyJob('game pose interpolation',async()=>{
    const {chip,closeChip}=await import('../../engine/video.js')
    const {dev,errors}=await chip()
    let renderer,texture,read
    try{
      const n=128,stride=n*4,format='rgba8unorm'
      renderer=await createRenderer({device:dev,format,maxInstances:2,maxJoints:2})
      renderer.register('pin',new Float32Array([400,0,0,1,0,0,1,0,1,1,1,7]))
      texture=dev.createTexture({size:[n,n],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
      read=dev.createBuffer({size:stride*n,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
      const dt=1/120
      const w=createWorld({poseInterpolation:true,boxes:[{min:[-10,-1,-10],max:[10,0,10]}],
        actors:[{key:'pin',size:6,scale:.002,position:[0,0,-2],motion:[{name:'pin',firstPart:7}],
          poses:[{driver:'cycle',period:dt*2,pose:{pin:{rotate:[0,0,120]}}}]}]}).advance(dt)
      const camera={position:[0,.9,0],orthoHeight:4},saved=w.actors[1].rig.matrices.slice()
      let midpoint
      for(const alpha of [0,.25,.5,.75,1,.5]){
        const stats=renderer.draw(texture.createView(),n,n,camera,w.frame(alpha).instances)
        assert.equal(stats.joints,1)
        const encoder=dev.createCommandEncoder()
        encoder.copyTextureToBuffer({texture},{buffer:read,bytesPerRow:stride},[n,n])
        dev.queue.submit([encoder.finish()])
        await read.mapAsync(GPUMapMode.READ)
        const pixels=new Uint8Array(read.getMappedRange())
        let x=0,y=0,count=0
        for(let i=0;i<n;i++)for(let j=0;j<n;j++){
          if(!pixels[i*stride+j*4])continue
          x+=j+.5;y+=i+.5;count++
        }
        if(alpha===.5){
          if(midpoint)assert.deepEqual(pixels,midpoint)
          else midpoint=pixels.slice()
        }
        read.unmap()
        const angle=alpha*2*Math.PI/3
        assert.ok(count>0)
        assert.ok(Math.hypot(x/count-64-25.6*Math.cos(angle),y/count-64+25.6*Math.sin(angle))<1)
        assert.deepEqual(w.actors[1].rig.matrices,saved)
      }
      assert.equal(w.clock.tick,1)
      assert.deepEqual(errors,[])
    }finally{read?.destroy();texture?.destroy();renderer?.destroy();closeChip()}
  })
})
