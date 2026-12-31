// Run explicitly with node tests/game/contact-gpu.test.js --gpu.
// A 24-row metric cloud has only corner samples. A small shadow strictly
// inside its face therefore requires the receiver test to run per fragment.
import test from 'node:test'
import assert from 'node:assert/strict'

if(process.argv.includes('--gpu'))test('GPU ground contact, receiver selection, light and cache isolation',async()=>{
  const {withHeavyJob}=await import('../../engine/heavy.js')
  await withHeavyJob('game contact shadows',async()=>{
    const {createRenderer}=await import('../../engine/game/draw.js')
    const {createMap,metricRows,METRIC_KEY}=await import('../../engine/game/map.js')
    const {CONTACT_SIDE:n,CONTACT_FLOATS,createContactMap}=await import('../../engine/game/contact-map.js')
    const {chip,closeChip}=await import('../../engine/video.js')
    const {dev,errors}=await chip()
    let renderer,texture,read
    try{
      const side=64,stride=side*4,format='rgba8unorm'
      renderer=await createRenderer({device:dev,format,maxInstances:4,maxJoints:4})
      renderer.register(METRIC_KEY,metricRows(24,0))
      texture=dev.createTexture({size:[side,side],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
      read=dev.createBuffer({size:stride*side,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})

      const floor={id:'floor',center:[0,-.125,0],dimensions:[4,.25,4],coverage:2}
      const surfaces=item=>createMap([item]).current.instances
      const flat=surfaces(floor)
      const top={position:[0,4,0],pitch:-Math.PI/2,orthoHeight:4}
      const ambient=[.7,.7,.7]
      const light={directional:{intensity:0},sky:ambient,ground:ambient}
      async function render(contactMap,{instances=flat,camera=top,lighting=light}={}){
        const stats=renderer.draw(texture.createView(),side,side,camera,instances,{lighting,contactMap})
        const encoder=dev.createCommandEncoder()
        encoder.copyTextureToBuffer({texture},{buffer:read,bytesPerRow:stride},[side,side])
        dev.queue.submit([encoder.finish()])
        await read.mapAsync(GPUMapMode.READ)
        const pixels=new Uint8Array(read.getMappedRange().slice(0))
        read.unmap()
        return {stats,pixels}
      }
      const at=(frame,x,y,c=0)=>frame.pixels[y*stride+x*4+c]
      const close=(a,b)=>assert.ok(Math.abs(a-b)<=1.1,`pixel ${a} vs ${b}`)
      const metres=i=>(i+.5-side/2)*4/side
      const x=20,z=36,otherX=44,otherZ=24
      const data=new Float32Array(CONTACT_FLOATS),step=4/n,first=-(n-1)*step/2
      // As in the production baker, a new sample may reuse the same storage.
      // The world XZ footprint is asymmetric to catch swapped or flipped axes.
      function stamp(col,row){
        data.fill(0)
        data.set([first,first,step,.8])
        for(let j=0;j<n;j++)for(let i=0;i<n;i++){
          if(Math.abs(first+i*step-metres(col))>.24||Math.abs(first+j*step-metres(row))>.16)continue
          const k=8+2*(j*n+i)
          data[k]=0
          data[k+1]=.75
        }
        return {data,casters:1}
      }
      const bytes=CONTACT_FLOATS*4
      const plain=await render()
      assert.equal(plain.stats.contactBytes,0)
      assert.equal(plain.stats.contactUploadedBytes,0)
      const sample=stamp(x,z)
      const shadow=await render(sample),same=await render(sample)
      assert.equal(shadow.stats.contactBytes,bytes)
      assert.equal(shadow.stats.contactUploadedBytes,bytes)
      assert.equal(same.stats.contactBytes,bytes)
      assert.equal(same.stats.contactUploadedBytes,0)
      assert.equal(shadow.stats.uploadedBytes-same.stats.uploadedBytes,bytes)
      assert.deepEqual(same.pixels,shadow.pixels)
      const full=at(plain,x,z)
      assert.ok(full>100&&full<200)
      close(at(shadow,x,z),full*.4)
      assert.equal(at(shadow,otherX,otherZ),at(plain,otherX,otherZ))
      assert.equal(at(shadow,z,x),at(plain,z,x))

      // Shift the camera 0.5 m, which moves the receiver eight pixels left.
      const offset=await render(sample,{camera:{...top,position:[.5,4,0]}})
      assert.equal(offset.stats.contactUploadedBytes,0)
      close(at(offset,x-8,z),full*.4)
      close(at(offset,x,z),full)
      const perspective={camera:{position:top.position,pitch:top.pitch,fov:2*Math.atan(.5)}}
      const lens=await render(null,perspective),projected=await render(sample,perspective)
      close(at(projected,x,z),at(lens,x,z)*.4)
      assert.equal(at(projected,otherX,otherZ),at(lens,otherX,otherZ))

      // Test both sides of the height tolerance, in metres above the stored Y.
      for(const [dy,receive] of [[-.004,false],[-.002,true],[.029,true],[.031,false],[-1,false],[1,false]]){
        const instances=surfaces({...floor,center:[0,dy-.125,0]})
        const frame=await render(sample,{instances})
        close(at(frame,x,z),full*(receive ? .4 : 1))
      }

      // Point the camera horizontally at a wall. The test pixel is exactly
      // on Y=0 inside the stamp. Only its normal excludes this receiver.
      const wall={instances:surfaces({id:'side',dimensions:[2,2,.25],coverage:2,
        center:[metres(x),0,metres(z)-.125]}),
        camera:{position:[metres(x),.03125,4],orthoHeight:4}}
      const wallBase=await render(null,wall)
      assert.ok(at(wallBase,32,32)>100)
      assert.deepEqual((await render(sample,wall)).pixels,wallBase.pixels)
      const gap={instances:surfaces({...floor,opening:{width:1,height:.25,offset:metres(x)}})}
      const gapBase=await render(null,gap)
      assert.equal(at(gapBase,x,z),0)
      assert.ok(at(gapBase,otherX,otherZ)>100)
      assert.deepEqual((await render(sample,gap)).pixels,gapBase.pixels)

      // Red ambient changes, green emission and blue fog stay untouched.
      const red=[.7,0,0],redLight={...light,sky:red,ground:red}
      const glow={lighting:redLight,instances:surfaces({...floor,emission:.25})}
      const glowBase=await render(null,glow),emitted=await render(sample,glow)
      const green=at(glowBase,x,z,1)
      assert.ok(green>40)
      close(at(emitted,x,z,1),green)
      close(at(emitted,x,z),green+.4*(at(glowBase,x,z)-green))
      const haze={lighting:{...redLight,fog:{start:0,end:8,strength:1,color:[0,0,.7]}}}
      const hazeBase=await render(null,haze),fogged=await render(sample,haze)
      assert.ok(at(hazeBase,x,z,2)>60)
      close(at(fogged,x,z,2),at(hazeBase,x,z,2))
      close(at(fogged,x,z),at(hazeBase,x,z)*.4)

      // A regular RVP instance sharing the same rows and pose is not a
      // metric receiver. This also probes reuse of a former receiver slot.
      const clone={instances:[{...flat[0]}]}
      const unmanaged=await render(null,clone)
      assert.ok(at(unmanaged,x,z)>100)
      assert.deepEqual((await render(sample,clone)).pixels,unmanaged.pixels)

      // The centre lies halfway between four texels. Mixing the heights
      // first would synthesize a surface at zero between two real levels.
      const split=data.slice()
      const i=Math.floor((metres(x)-first)/step),j=Math.floor((metres(z)-first)/step)
      for(let v=j;v<=j+1;v++){
        split[8+2*(v*n+i)]=-1
        split[8+2*(v*n+i+1)]=1
      }
      const noFloor=await render({data:split,casters:1})
      assert.equal(at(noFloor,x,z),full)
      close(at(noFloor,x+1,z),full*.4)
      assert.deepEqual((await render(sample)).pixels,shadow.pixels)

      const moved=stamp(otherX,otherZ)
      const next=await render(moved)
      assert.equal(next.stats.contactUploadedBytes,bytes)
      assert.equal(next.stats.contactBytes,bytes)
      assert.equal(at(next,x,z),full)
      close(at(next,otherX,otherZ),at(plain,otherX,otherZ)*.4)
      assert.equal((await render(moved)).stats.contactUploadedBytes,0)
      // Exercise the real metric baker and verify a removed caster cannot
      // leave an old texture active even if it is still resident on the GPU.
      const bake=createContactMap({span:4,strength:.8})
      const actor={health:1,radius:.25,visual:{key:'probe',position:[metres(x),.25,metres(z)]}}
      const world={camera:top,map:createMap([floor]).current,actors:[actor]}
      const baked=await render(bake(world))
      assert.equal(baked.stats.contactUploadedBytes,bytes)
      assert.ok(at(baked,x,z)<full*.3)
      assert.equal(at(baked,otherX,otherZ),full)
      assert.equal((await render(bake(world))).stats.contactUploadedBytes,0)
      actor.health=0
      const empty=await render(bake(world))
      assert.equal(empty.stats.contactUploadedBytes,0)
      assert.deepEqual(empty.pixels,plain.pixels)
      // A new footprint far from the old one may be uploaded in two
      // ranges. There must be no residual darkness at the old location.
      actor.health=1
      actor.visual.position=[metres(otherX),.25,metres(otherZ)]
      const returned=await render(bake(world))
      assert.ok(returned.stats.contactUploadedBytes>32&&returned.stats.contactUploadedBytes<bytes*.5)
      assert.equal(at(returned,x,z),full)
      assert.ok(at(returned,otherX,otherZ)<full*.3)
      actor.visual.position[2]+=.0625
      const nearby=await render(bake(world))
      assert.ok(nearby.stats.contactUploadedBytes<bytes*.3)
      assert.ok(at(nearby,otherX,otherZ+1)<full*.3)
      assert.equal(at(nearby,x,z),full)
      assert.throws(()=>renderer.draw(texture.createView(),side,side,top,flat,
        {contactMap:{...bake(world),firstRow:-1}}),/contactMap/)
      assert.deepEqual((await render(bake(world))).pixels,nearby.pixels)
      const reset=await render(null)
      assert.equal(reset.stats.contactUploadedBytes,0)
      assert.deepEqual(reset.pixels,plain.pixels)
      assert.deepEqual((await render()).pixels,plain.pixels)
      assert.deepEqual(errors,[])
    }finally{
      read?.destroy()
      texture?.destroy()
      renderer?.destroy()
      closeChip()
    }
  })
})
