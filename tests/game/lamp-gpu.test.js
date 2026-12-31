// Explicit opt-in only. Run with node tests/game/lamp-gpu.test.js --gpu.
// The sole draw instance is a synthetic RVP row. Map boxes enter only the
// shadow bakers, so a black pixel cannot come from a wall hiding the marker.
import test from 'node:test'
import assert from 'node:assert/strict'

if(process.argv.includes('--gpu'))test('GPU point shadows, metric edits, independent lamp and sun caches',async()=>{
  const {withHeavyJob}=await import('../../engine/heavy.js')
  await withHeavyJob('game lamp shadows',async()=>{
    const {createRenderer}=await import('../../engine/game/draw.js')
    const {createLampMaps,LAMP_FLOATS}=await import('../../engine/game/lamp.js')
    const {createSunMap,SUN_FLOATS}=await import('../../engine/game/sun.js')
    const {createMap}=await import('../../engine/game/map.js')
    const {chip,closeChip}=await import('../../engine/video.js')
    const {dev,errors}=await chip()
    let renderer,texture,read
    try{
      const side=64,stride=side*4,format='rgba8unorm'
      renderer=await createRenderer({device:dev,format,maxInstances:1,maxJoints:1,maxBytes:48})
      renderer.register('probe',new Float32Array([0,0,0,1,0,0,1,0,1,1,1,0]))
      const probe=[{key:'probe',position:[0,0,-6],size:8}]
      texture=dev.createTexture({size:[side,side],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
      read=dev.createBuffer({size:stride*side,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
      const black=[0,0,0],dark={sky:black,ground:black,directional:{intensity:0}}
      const red={position:[0,0,-2],radius:8,color:[1,0,0]}
      const blue={position:[3,0,-2],radius:8,color:[0,0,1]}
      const wall={center:[0,-.5,-4],dimensions:[6,3,.2]}
      const map=createMap([{id:'wall',...wall}])
      const setWall=set=>map.edit([{id:'wall',set}])
      const frame=(lighting,sunSettings)=>{
        const bake=createLampMaps(lighting)
        const sun=createSunMap(sunSettings,lighting)
        return async(x=0)=>{
          const camera={orthoHeight:4,position:[x,0,0]}
          const stats=renderer.draw(texture.createView(),side,side,camera,probe,{
            lighting,lampMaps:bake?.(map.current),shadows:sun?.(map.current)
          })
          assert.equal(stats.visible,1)
          assert.equal(stats.drawCalls,1)
          assert.equal(stats.points,1)
          const encoder=dev.createCommandEncoder()
          encoder.copyTextureToBuffer({texture},{buffer:read,bytesPerRow:stride},[side,side])
          dev.queue.submit([encoder.finish()])
          await read.mapAsync(GPUMapMode.READ)
          const pixels=new Uint8Array(read.getMappedRange().slice(0))
          read.unmap()
          const k=(side/2)*stride+(side/2-x*side/camera.orthoHeight)*4
          const rgb=[pixels[k],pixels[k+1],pixels[k+2]]
          return {pixels,rgb,bytes:stats.uploadedBytes}
        }
      }
      const bytes=LAMP_FLOATS*4
      const plain=frame({...dark,points:[red]})
      const baseline=await plain()
      const [r]=baseline.rgb
      assert.ok(r>50&&r<250)
      assert.deepEqual(baseline.rgb,[r,0,0])
      const off=frame({...dark,points:[{...red,shadow:0}]})
      const disabled=await off()
      assert.deepEqual(disabled.pixels,baseline.pixels)
      assert.equal(disabled.bytes,baseline.bytes)

      // No allocation or submission for a missing/mismatched depth map.
      // Subsequent renders must still work with the same renderer.
      const direct={...dark,points:[{...red,shadow:1}]}
      const depth=createLampMaps(direct)(map.current)
      const rejected=lampMaps=>assert.throws(()=>renderer.draw(texture.createView(),side,side,
        {orthoHeight:4},probe,{lighting:direct,lampMaps}),/lampMaps/)
      rejected(undefined)
      rejected([{...depth[0],position:[1,0,-2]}])
      rejected([{...depth[0],radius:7}])
      rejected([{...depth[0],data:new Float32Array(2)}])
      assert.deepEqual((await plain()).pixels,baseline.pixels)
      const single=frame(direct)
      const first=await single(),cached=await single()
      assert.deepEqual(first.rgb,black)
      assert.deepEqual(cached.pixels,first.pixels)
      assert.equal(first.bytes-cached.bytes,bytes)
      assert.equal(cached.bytes,baseline.bytes)
      setWall({tint:[.4,.7,.9]})
      assert.equal((await single()).bytes,cached.bytes)
      const half=await frame({...dark,points:[{...red,shadow:.5}]})()
      assert.ok(Math.abs(half.rgb[0]-r/2)<=1)
      assert.deepEqual(half.rgb.slice(1),[0,0])
      assert.deepEqual((await off()).pixels,baseline.pixels)
      assert.deepEqual((await single()).rgb,black)

      // In the plane of the wall, the rays cross at x=0 and x=1.5 m.
      setWall({opening:{width:1.2,height:2.7}})
      const open=await single()
      assert.equal(open.bytes,first.bytes)
      assert.deepEqual(open.pixels,baseline.pixels)
      setWall({opening:{offset:1.5}})
      const shifted=await single()
      assert.equal(shifted.bytes,first.bytes)
      assert.deepEqual(shifted.rgb,black)
      assert.deepEqual((await single(1)).rgb,black)
      map.edit([{id:'wall',remove:true}])
      const removed=await single()
      assert.equal(removed.bytes,first.bytes)
      assert.deepEqual(removed.pixels,baseline.pixels)

      const both=frame({...dark,points:[{...red,shadow:1},{...blue,shadow:1}]})
      const free=await both()
      const b=free.rgb[2]
      assert.ok(b>30&&b<250)
      assert.deepEqual(free.rgb,[r,0,b])
      assert.equal(free.bytes-(await both()).bytes,2*bytes)
      map.edit([{id:'wall',add:{...wall,opening:{width:1.2,height:2.7}}}])
      const redOnly=await both()
      assert.deepEqual(redOnly.rgb,[r,0,0])
      assert.equal(redOnly.bytes,free.bytes)
      setWall({opening:{offset:1.5}})
      const blueOnly=await both()
      assert.deepEqual(blueOnly.rgb,[0,0,b])
      assert.equal(blueOnly.bytes,free.bytes)
      assert.deepEqual((await both(1)).rgb,blueOnly.rgb)
      // This edit touches only the red lamp's sphere of influence.
      map.edit([{id:'side',add:{center:[-7,0,-2],dimensions:[.4,.4,.4]}}])
      const unrelated=await both()
      assert.deepEqual(unrelated.pixels,blueOnly.pixels)
      assert.equal(unrelated.bytes-baseline.bytes,bytes)
      assert.equal((await both()).bytes,baseline.bytes)

      // The blue lamp reaches the +Z side of the wall at an oblique angle.
      // Its own receiver must not occlude it. Test the second lamp slot in
      // isolation, including the case where the first slot has no map.
      const blueShadow=frame({...dark,points:[red,{...blue,shadow:1}]})
      setWall({opening:null})
      const blockedBlue=await blueShadow()
      assert.deepEqual(blockedBlue.rgb,[r,0,0])
      assert.equal(blockedBlue.bytes-baseline.bytes,bytes)
      setWall({center:[0,-.5,-6.1]})
      assert.deepEqual((await blueShadow()).pixels,free.pixels)

      // Green sunlight travels diagonally above the low wall. A separate
      // overhead solid blocks the sun without affecting the blue ray.
      setWall({center:wall.center,opening:{width:1.2,height:2.7,offset:1.5}})
      const lighting={...dark,directional:{direction:[0,1,1],color:[0,1,0]},
        points:[{...red,shadow:1},{...blue,shadow:1}]}
      const sunlight=frame(lighting,{span:10,center:[0,-5],strength:1})
      const day=await sunlight(),again=await sunlight()
      assert.ok(day.rgb[1]>60)
      assert.deepEqual(day.rgb,[0,day.rgb[1],b])
      assert.deepEqual(day.pixels,again.pixels)
      assert.equal(day.bytes-again.bytes,SUN_FLOATS*4+2*bytes)
      map.edit([{id:'shade',add:{center:[0,1,-5],dimensions:[1,.4,.5]}}])
      assert.deepEqual((await sunlight()).pixels,blueOnly.pixels)
      assert.deepEqual((await plain()).pixels,baseline.pixels)
      assert.deepEqual((await off()).pixels,baseline.pixels)
      assert.deepEqual((await both()).pixels,blueOnly.pixels)
      // A single large tangent splat spans the entire projected slit.
      // All four corners are dark. Only a fragment test can recover the
      // illuminated centre and resolve the two edges of the aperture.
      probe[0]={key:'probe',position:[0,0,-6],scale:.002,coverage:1}
      setWall({opening:{width:.38,offset:0}})
      const strip=await single()
      const at=(result,x)=>result.pixels[side/2*stride+(side/2+x)*4]
      assert.ok(at(strip,0)>50)
      for(const x of [-11,11])assert.equal(at(strip,x),0)
      setWall({opening:{offset:.34}})
      const moved=await single()
      assert.equal(at(moved,0),0)
      assert.ok(at(moved,11)>50)
      assert.equal(at(moved,-11),0)
      assert.deepEqual(errors,[])
    }finally{
      read?.destroy()
      texture?.destroy()
      renderer?.destroy()
      closeChip()
    }
  })
})
