import test from 'node:test'
import assert from 'node:assert/strict'
import {createDrawPlan,createRenderer,GAME_FRAME_FLOATS,validateSky,packDrawInstances} from '../../engine/game/draw.js'

const assets=new Map([['a',{id:1,count:1024,radius:.4}],['b',{id:2,count:128,radius:.25}]])
const at=(x,y,z,key='a')=>({key,position:[x,y,z]})
const plan=createDrawPlan()
test('camera convention and conservative visibility',()=>{
  const poses=[at(0,0,-2),at(0,0,2),at(2,0,0),at(0,2,0)]
  const visible=(c)=>plan(assets,640,480,c,poses).items.map(x=>x.instance)
  assert.deepEqual(visible({}),[poses[0]])
  assert.deepEqual(visible({yaw:Math.PI/2}),[poses[2]])
  assert.deepEqual(visible({pitch:Math.PI/2}),[poses[3]])
  assert.deepEqual(visible({yaw:Math.PI}),[poses[1]])
  assert.deepEqual(visible({near:3}),[])
  assert.deepEqual(visible({far:1}),[])
  const edge=[at(1.7,0,-500),at(1,0,-500)]
  assert.equal(plan(assets,100,100,{orthoHeight:2},edge).stats.visible,1)
  assert.equal(plan(assets,100,100,{},edge).stats.visible,2)
  assert.equal(plan(assets,100,100,{},[{...at(0,0,2),impact:{age:.3}}]).stats.visible,1)
  assert.throws(()=>visible({yaw:NaN}))
  assert.throws(()=>plan(assets,100,100,{},[at(0,0,-2,'absent')]))
})
test('point budgets include every visible instance when feasible, quantised LOD batches',()=>{
  const group=[at(0,0,-2),at(0,0,-2,'b'),at(0,0,-2),at(0,0,20)]
  const run=(pointBudget)=>plan(assets,640,480,{},group,{pointBudget})
  assert.deepEqual(run(10000).stats,{visible:3,culled:1,points:2176,requested:2176,dropped:0,drawCalls:2})
  assert.equal(run(2).stats.dropped,1)
  assert.equal(run(3).stats.points,3)
  for(let n=4;n<2300;n+=11){
    const {items,stats}=run(n)
    assert.ok(stats.points<=n)
    assert.ok(items.every(item=>item.count>=1&&item.count<=item.asset.count))
  }
  assert.ok(plan(assets,100,100,{},[at(0,0,-35)]).stats.points<1024)
  assert.equal(createDrawPlan({maxInstances:1})(assets,640,480,{},group).stats.dropped,2)
  assert.throws(()=>run(0))
})
test('light controls validate ranges, position and sunlight direction before upload',()=>{
  const inspect=lighting=>plan(assets,100,100,{position:[4,5,6]},[],{lighting}).frame
  const scene=inspect({directional:{direction:[0,5,0]},points:[{position:[4,7,9],radius:2}]})
  assert.equal(scene.length,GAME_FRAME_FLOATS)
  assert.deepEqual([...scene.slice(24,27)],[0,1,0])
  assert.deepEqual([...scene.slice(44,48)],[0,2,3,.25])
  assert.equal(inspect({points:[{position:[0,0,0],shadow:.5}]})[39],1)
  assert.equal(inspect({points:[{position:[0,0,0]}]})[39],0)
  assert.deepEqual([...inspect({}).slice(21,24)],[0,0,0])
  for(const options of [
    {directional:{direction:[0,0,0]}},{directional:{intensity:17}},{sky:[1,-1,1]},
    {ground:[0,1,NaN]},{fog:{start:3,end:3}},{fog:{strength:1.01}},
    {points:[{}, {}, {}]},{points:[{}]},{points:[{position:[0,0,0],radius:0}]},
    {points:[{position:[0,0,Infinity]}]},{points:[{position:[1,2,3],color:[1,1]}]},
    {points:[{position:[1,2,3],intensity:NaN}]},
    ...[-1,1.1,null,true,NaN].map(shadow=>({points:[{position:[0,0,0],shadow}]}))
  ])assert.throws(()=>inspect(options),/lighting/)
})
test('sky accepts only finite normalized colours and valid world sun directions',()=>{
  const sky={sunDirection:[0,0,-8],sunRadius:.01}
  assert.equal(validateSky(sky),sky)
  assert.equal(validateSky(undefined),undefined)
  const {frame,stats}=plan(assets,120,100,{},[],{sky})
  assert.deepEqual([...frame.slice(72,75)],[0,0,-1])
  assert.equal(stats.drawCalls,1)
  assert.equal(stats.points,0)
  for(const bad of [false,null,[],{unknown:1},{horizon:[0,1.1,0]},{zenith:[0,-1,0]},
    {sunColor:[0,0,Infinity]},{sunRadius:NaN},{sunRadius:2},{sunRadius:0},
    {sunDirection:[0,0,0]},{sunDirection:[1,0]},{sunDirection:[1e20,0,0]}]){
    assert.throws(()=>validateSky(bad),/sky/)
  }
})
test('part hits reserve rig slots, omit detached records and keep the latest on overflow',()=>{
  const rig={ranges:new Uint32Array([1,1]),matrices:new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0])}
  const a={...at(0,0,-2),impact:{age:.9},partImpacts:[
    {id:0,age:.5},{id:4,age:.25},{id:12,age:.125},{id:5,age:.0625},
    {id:7,age:1},{id:9,age:0}],broken:[{id:7,at:0}],time:1}
  const b={...at(0,0,-2),rig}
  const data=new Float32Array(64),bones=new Float32Array(64)
  const {items,stats}=plan(assets,640,480,{},[a,b])
  assert.equal(packDrawInstances(items,data,bones,stats),4)
  assert.equal(stats.joints,2)
  assert.equal(stats.partImpacts,2)
  assert.equal(stats.droppedPartImpacts,2)
  assert.equal(data[24],-2)
  assert.equal(data[25],2)
  assert.equal(data[32+17],1)
  assert.equal(bones[12],7)
  assert.equal(bones[16+12],1)
  assert.equal(bones[32+12],5)
  assert.equal(bones[32+4],.0625)
  assert.equal(bones[48+12],12)
  assert.equal(bones[48+4],.125)
  assert.equal(packDrawInstances(items,data,bones.subarray(0,32),stats),2)
  assert.equal(stats.droppedPartImpacts,4)
  assert.equal(stats.partImpacts,0)
  assert.equal(data[24],0)
  a.partImpacts=[]
  packDrawInstances(items,data,bones,stats)
  assert.equal(data[24],Math.fround(.9))
  a.impact.age=-1
  packDrawInstances(items,data,bones,stats)
  assert.equal(data[24],0)
})
test('part hits validate IDs and conservatively retain displaced points',()=>{
  const inspect=partImpacts=>plan(assets,640,480,{},[{...at(0,0,2),partImpacts}])
  assert.equal(inspect([{id:0xffffff,age:.1}]).stats.visible,1)
  assert.equal(inspect([{id:1,age:-.1}]).stats.visible,0)
  for(const list of [{},[{id:1},{id:1}],[{id:-1}],[{id:1.5}],[{id:0x1000000}],
    [{id:1,age:Infinity}],Array.from({length:9},(_,id)=>({id}))])
    assert.throws(()=>inspect(list),/partImpacts/)
})
test('only native metric rows and immutable components can skip joint storage',async()=>{
  const {createMap,METRIC_KEY}=await import('../../engine/game/map.js')
  const [box]=createMap([{id:'b',center:[0,0,-2],dimensions:[.001,2.4,1.3],coverage:1.2}]).current.instances
  const model={id:1,count:511,radius:780,pairs:true}
  const registry=new Map([[METRIC_KEY,model]])
  const data=new Float32Array(32),bones=new Float32Array(16)
  const run=(o,options={})=>{
    const {items,stats}=plan(registry,640,480,{},[o],options)
    assert.equal(items.length,1)
    packDrawInstances(items,data,bones,stats)
    return [stats.inlineExtents,stats.joints,data[18],data[23],data[24]]
  }
  assert.deepEqual(run(box),[1,0,0,-2,0])
  assert.deepEqual([...data.slice(25,28)],box.dimensions.map(Math.fround))
  assert.deepEqual(run(box,{metricExtent:false}),[0,1,1,-1,0])
  assert.deepEqual([bones[0],bones[5],bones[10]],[data[25],data[26],data[27]])
  assert.deepEqual(run(box,{facePairs:false}),[1,0,0,-2,0])
  assert.deepEqual(run({...box}),[0,1,1,0,0])
  assert.deepEqual(run({...box,impact:{age:.5,radius:6}}),[0,1,1,6,.5])
  assert.deepEqual(run(box),[1,0,0,-2,0])
  model.pairs=false
  assert.deepEqual(run(box),[0,1,1,-1,0])
})
test('copied components leave joint capacity for actors and timed part hits',async()=>{
  const {createMap,METRIC_KEY}=await import('../../engine/game/map.js')
  const m=createMap([{id:'wall',center:[0,0,-2],dimensions:[4,4,.2],opening:{width:1,height:3}}])
  m.edit({transform:{ids:['wall'],translate:[0,0,-2],copy:{prefix:'b-'}}})
  const actor={...at(0,0,-3),rig:m.current.instances[0].rig,partImpacts:[{id:2,age:.5}]}
  const registry=new Map([...assets,[METRIC_KEY,{id:3,count:512,radius:780,pairs:true}]])
  const list=[...m.current.instances,actor]
  const data=new Float32Array(32*list.length),bones=new Float32Array(32)
  const run=options=>{
    const {items,stats}=plan(registry,640,480,{orthoHeight:5},list,options)
    packDrawInstances(items,data,bones,stats)
    return stats
  }
  assert.throws(()=>run({metricExtent:false}),/joint capacity/)
  const stats=run({})
  assert.equal(stats.inlineExtents,6)
  assert.equal(stats.joints,1)
  assert.equal(stats.partImpacts,1)
  assert.equal(stats.droppedPartImpacts,0)
  assert.equal(bones[28],2)
  assert.equal(bones[20],.5)
})
// No user files. A pair of synthetic RVP rows is sufficient to check colour,
// depth, pose, projection, resize and displacement through the real pipeline.
if(process.argv.includes('--gpu'))test('GPU native RVP, depth, camera, rig and fracture',async()=>{
  const {withHeavyJob}=await import('../../engine/heavy.js')
  await withHeavyJob('game draw',async()=>{
    const {chip,closeChip}=await import('../../engine/video.js')
    const {dev,errors}=await chip()
    let renderer,texture,read
    try{
      const format='rgba8unorm'
      renderer=await createRenderer({device:dev,format,maxInstances:16,maxJoints:3,maxBytes:96})
      const rows=new Float32Array([0,0,0,1,0,0,1,0,1,1,1,7])
      renderer.register('a',rows)
      renderer.register('b',rows)
      assert.throws(()=>renderer.register('c',rows),/budget/)
      assert.throws(()=>renderer.register('a',rows),/duplicate/)
      read=dev.createBuffer({size:512*128,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST})
      async function render(list,camera={orthoHeight:4},side=128,lighting,sky,shadows,extra){
        texture?.destroy()
        texture=dev.createTexture({size:[side,side],format,usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC})
        const stats=renderer.draw(texture.createView(),side,side,camera,list,{lighting,sky,shadows,...extra})
        const e=dev.createCommandEncoder()
        e.copyTextureToBuffer({texture},{buffer:read,bytesPerRow:512},[side,side])
        dev.queue.submit([e.finish()])
        await read.mapAsync(GPUMapMode.READ)
        const pixels=new Uint8Array(read.getMappedRange().slice(0))
        read.unmap()
        let x=0,y=0,count=0
        for(let i=0;i<side;i++)for(let j=0;j<side;j++){
          const idx=512*i+j*4
          if(pixels[idx]+pixels[idx+1]+pixels[idx+2]>0){x+=j;y+=i;count++}
        }
        const center=side/2*512+side*2
        return {stats,x:x/count,y:y/count,count,r:pixels[center],g:pixels[center+1],b:pixels[center+2],pixels}
      }
      const green={...at(0,0,-2),size:12,tint:[0,1,0]}
      const red={...at(0,0,-3),size:12,tint:[1,0,0]}
      const front=await render([green,red])
      assert.equal(front.stats.drawCalls,1);assert.equal(front.r,0);assert.ok(front.g>50)
      const far=await render([red,green],{fov:1},64)
      assert.equal(far.r,0);assert.ok(far.g>50)
      const one=await render([at(2,0,0)],{yaw:Math.PI/2})
      assert.equal(one.count,1);assert.ok(Math.abs(one.x-64)<=1)
      const rig={ranges:new Uint32Array([7,7]),matrices:new Float32Array([1,0,0,1,0,1,0,0,0,0,1,0])}
      const moved=await render([{...green,rig}])
      assert.equal(moved.stats.joints,1);assert.equal(moved.x-front.x,32)
      const fall=await render([{...green,impact:{age:.5,gravity:8,impulse:0}}])
      assert.equal(fall.y-front.y,32)
      const detached={...green,broken:[{id:7,at:0},{id:4,at:0}],time:1}
      assert.equal((await render([detached])).count,0)
      assert.ok((await render([{...detached,time:.1}])).count>0)
      const still=await render([green])
      assert.equal(still.y,front.y)
      assert.equal((await render([])).count,0)
      // Pixel values recorded before introducing the lighting controls.
      assert.equal(front.g,159)
      const marker={...at(0,0,-2),size:12}
      const rgb=frame=>[frame.r,frame.g,frame.b]
      const light=(lighting,list=[marker],camera)=>render(list,camera,128,lighting)
      const black=[0,0,0]
      const dark={directional:{intensity:0},sky:black,ground:black}
      const warm={...dark,directional:{direction:[0,0,1],intensity:.5,color:[1,.5,0]}}
      const morning=await light(warm)
      assert.ok(morning.r>morning.g&&morning.g>0&&morning.b===0)
      const cold=await light({...warm,directional:{direction:[0,0,1],color:[0,.2,1]}})
      assert.ok(cold.b>cold.g&&cold.g>0&&cold.r===0)
      // Opposite normals see different hemispheres and almost no direct light.
      const hemisphere={...dark,sky:[.4,0,0],ground:[0,0,.4]}
      const up=await light(hemisphere,[{...marker,pitch:-Math.PI/2}])
      const down=await light(hemisphere,[{...marker,pitch:Math.PI/2}])
      assert.ok(up.r>100&&up.b===0&&down.b>100&&down.r===0)
      const lamp={position:[0,0,-1],radius:2,color:[1,0,0]}
      const nearby=await light({...dark,points:[lamp]})
      const two=await light({...dark,points:[lamp,{...lamp,color:[0,0,1]}]})
      assert.ok(nearby.r>50&&nearby.b===0&&nearby.r===two.r&&two.r===two.b)
      // Coincident lamps have no defined incident direction. The finite limit
      // used here is dark. Attenuation reaches zero at the specified radius.
      for(const depth of [-1,-3,-9])
        assert.deepEqual(rgb(await light({...dark,points:[lamp]},[{...marker,position:[0,0,depth]}])),black)
      const fog={fog:{start:2,end:6,color:[0,0,1]}}
      const distant={...marker,position:[0,0,-6]}
      const middle=await light(fog,[{...marker,position:[0,0,-4]}])
      assert.ok(middle.b>middle.r&&middle.r>0&&middle.r<159)
      assert.deepEqual(rgb(await light(fog,[distant])),[0,0,255])
      assert.deepEqual(rgb(await light(fog,[marker,distant],{fov:1})),[159,159,159])
      assert.deepEqual(rgb(await light(fog,[distant,marker])),[159,159,159])
      const varied=await light({...warm,points:[lamp],...fog})
      assert.equal(varied.stats.uploadedBytes-still.stats.uploadedBytes,4*(60-24))
      const reset=await light(undefined,[green,red])
      assert.deepEqual(reset.pixels,front.pixels)
      assert.deepEqual((await light({},[green,red])).pixels,front.pixels)
      assert.deepEqual((await light({points:[],fog:{strength:0}},[green,red])).pixels,front.pixels)
      const sky={zenith:[0,0,1],horizon:[0,1,0],nadir:[1,0,0]}
      const lens={fov:Math.PI/2}
      const background=(sky,camera=lens,list=[])=>render(list,camera,128,undefined,sky)
      const day=await background(sky)
      assert.equal(day.stats.drawCalls,1)
      assert.equal(day.stats.vertices,3)
      assert.equal(day.stats.uploadedBytes,GAME_FRAME_FLOATS*4)
      assert.equal(day.count,128*128)
      assert.ok(day.g>250&&day.pixels[64*4+2]>220&&day.pixels[127*512+64*4]>220)
      const zenith=await background(sky,{pitch:Math.PI/2})
      const nadir=await background(sky,{pitch:-Math.PI/2})
      assert.deepEqual(rgb(zenith),[0,0,255])
      assert.deepEqual(rgb(nadir),[255,0,0])
      assert.deepEqual((await background(sky,{...lens,position:[20,40,-5]})).pixels,day.pixels)
      const rolled=await background(sky,{...lens,roll:Math.PI/2})
      assert.ok(rolled.pixels[64*512+127*4+2]>220&&rolled.pixels[64*512]>220)
      const sun={zenith:black,horizon:black,nadir:black,sunColor:[1,.5,0],sunDirection:[0,0,-1],sunRadius:.06}
      const sunny=await background(sun)
      assert.ok(sunny.r===255&&sunny.g>=127&&sunny.g<=128&&sunny.b===0)
      const glow=sunny.pixels[64*512+71*4]
      assert.ok(glow>5&&glow<100&&sunny.pixels[64*512+110*4]<glow)
      assert.ok((await background(sun,{yaw:Math.PI})).r<2)
      assert.deepEqual((await background(sky)).pixels,day.pixels)
      assert.deepEqual(rgb(await background(sun,lens,[green,red])),[0,159,0])
      const orthoSky=await background(sky,{orthoHeight:3})
      assert.deepEqual(rgb(orthoSky),[0,255,0])
      assert.equal(orthoSky.pixels[1],255)
      assert.deepEqual((await render([green,red])).pixels,front.pixels)
      const emissive={...green,emission:.5}
      assert.deepEqual(rgb(await light(dark,[green])),[0,0,0])
      const selfLit=await light(dark,[emissive])
      assert.ok(selfLit.r===0&&selfLit.g>=127&&selfLit.g<=128&&selfLit.b===0)
      assert.deepEqual(rgb(await light({...dark,...fog},[{...distant,emission:4}])),[0,0,255])
      assert.equal((await light(dark,[{...emissive,rig,...detached}])).count,0)
      for(const emission of [NaN,-.1,4.1])await assert.rejects(light(dark,[{...marker,emission}]),/emission/)
      const {createSunMap,SUN_FLOATS}=await import('../../engine/game/sun.js')
      const {createMap:architecture}=await import('../../engine/game/map.js')
      const scene=architecture([{id:'shade',center:[0,1,-1],dimensions:[2,.5,.5]}])
      const shadowLight={...dark,directional:{direction:[0,1,1]}}
      const bake=createSunMap({span:8,strength:1},shadowLight)
      const shadow=()=>render([marker],undefined,128,shadowLight,undefined,bake(scene.current))
      const first=await shadow(),second=await shadow()
      assert.equal(first.r,0)
      assert.equal(first.stats.uploadedBytes-second.stats.uploadedBytes,SUN_FLOATS*4)
      assert.ok((await light(shadowLight)).r>70)
      scene.edit([{id:'shade',set:{center:[3,1,-1]}}])
      const relit=await shadow()
      assert.equal(relit.stats.uploadedBytes,first.stats.uploadedBytes)
      assert.ok(relit.r>70)
      assert.deepEqual((await render([green,red])).pixels,front.pixels)
      renderer.unregister('a');renderer.register('c',rows)
      // Same cloud, two native IDs. Their centres are 32 pixels apart.
      renderer.unregister('b');renderer.unregister('c')
      renderer.register('pair',new Float32Array([
        -.5,0,0,1,0,0,1,0,1,0,0,7,
         .5,0,0,1,0,0,1,0,0,1,0,12
      ]))
      const pair={...at(0,0,-2,'pair'),size:6}
      const left={id:7,age:.5,center:[-.5,0,0],gravity:8,impulse:0}
      const right={id:12,age:.25,center:[.5,0,0],gravity:8,impulse:0}
      const intensity=(frame,x,y,c)=>frame.pixels[y*512+x*4+c]
      const rest=await render([pair])
      const single=await render([{...pair,impact:right,partImpacts:[left]}])
      assert.ok(intensity(single,48,96,0)>100&&intensity(single,80,64,1)>100)
      assert.equal(intensity(single,48,64,0),0)
      const dual=await render([{...pair,partImpacts:[left,right]}])
      assert.equal(dual.stats.drawCalls,rest.stats.drawCalls)
      assert.equal(dual.stats.uploadedBytes-rest.stats.uploadedBytes,2*64)
      assert.ok(intensity(dual,48,96,0)>100&&intensity(dual,80,72,1)>100)
      assert.equal(intensity(dual,80,64,1),0)
      const joint={...rig,matrices:rig.matrices.slice()}
      joint.matrices[3]=-.25
      const articulated=await light(warm,[{...pair,partImpacts:[left,right],rig:joint}])
      assert.ok(intensity(articulated,40,96,0)>50&&intensity(articulated,80,72,1)>20)
      const hidden=await render([{...pair,partImpacts:[left,right],rig:joint,broken:[{id:7,at:0}],time:1}])
      assert.equal(intensity(hidden,40,96,0),0)
      assert.ok(intensity(hidden,80,72,1)>100)
      assert.equal(hidden.stats.partImpacts,1)
      const limited=await render([{...pair,partImpacts:[left,right],rig:joint,broken:[{id:5,at:0}],time:1}])
      assert.equal(limited.stats.droppedPartImpacts,1)
      assert.ok(intensity(limited,40,64,0)>100&&intensity(limited,80,72,1)>100)
      assert.deepEqual((await render([{...pair,partImpacts:[]}])).pixels,rest.pixels)
      assert.deepEqual((await render([{...pair,partImpacts:[{...left,age:0}],impact:right}])).pixels,rest.pixels)
      assert.deepEqual((await render([{...pair,impact:{age:-.5}}])).pixels,rest.pixels)
      const {createMap,metricRows,METRIC_KEY}=await import('../../engine/game/map.js')
      const map=createMap([{id:'wall',center:[0,0,-2],dimensions:[4,4,.1],size:3,
        opening:{width:1,height:3}}])
      renderer.destroy()
      renderer=await createRenderer({device:dev,format,maxInstances:8,maxJoints:8})
      renderer.register(METRIC_KEY,metricRows())
      const opening=await render(map.current.instances)
      assert.equal(opening.stats.inlineExtents,3)
      assert.equal(opening.stats.joints,0)
      assert.ok(opening.count>10000)
      assert.equal(opening.r,0)
      map.edit([{id:'wall',set:{opening:{offset:1}}}])
      const closed=await render(map.current.instances)
      assert.ok(closed.r>0)
      assert.equal(opening.stats.modelBytes,closed.stats.modelBytes)
      // The short lintel can select a shorter prefix than both uprights.
      assert.equal(closed.stats.modelBytes,32768*48)
      assert.equal(closed.stats.visible,3)
      assert.ok(closed.stats.drawCalls<=2)
      renderer.unregister(METRIC_KEY)
      renderer.register(METRIC_KEY,metricRows(512))
      map.edit([{id:'wall',set:{size:1,opening:{offset:0}}}])
      const sparse=await render(map.current.instances)
      map.edit([{id:'wall',set:{coverage:1.45}}])
      const covered=await render(map.current.instances)
      assert.equal(covered.r,0)
      assert.ok(covered.count>10000&&covered.count>5*sparse.count)
      assert.equal(covered.stats.modelBytes,512*48)
      assert.equal(covered.stats.submittedPoints,covered.stats.points/2)
      // A shallow copy disables the metric fast path. Compare the entire
      // framebuffer across both cameras and on each side of the partition.
      renderer.unregister(METRIC_KEY)
      renderer.register(METRIC_KEY,metricRows(511))
      const unpaired=map.current.instances.map(s=>({...s}))
      for(const cam of [{orthoHeight:4},{orthoHeight:4,yaw:.41,pitch:.26},
        {fov:1},{fov:1,yaw:-.52,pitch:-.5,position:[1,1,1]},
        {fov:1,yaw:Math.PI,position:[0,0,-5]},{fov:1,position:[0,0,-2]}]){
        const reference=await render(unpaired,cam)
        const paired=await render(map.current.instances,cam)
        assert.ok(reference.stats.submittedPoints===reference.stats.points)
        assert.ok(paired.stats.submittedPoints<=Math.ceil(paired.stats.points/2)+1)
        assert.ok(Buffer.from(reference.pixels).equals(Buffer.from(paired.pixels)),'face pair mismatch '+JSON.stringify(cam))
      }
      renderer.unregister(METRIC_KEY)
      renderer.register(METRIC_KEY,metricRows(512))
      map.edit([{id:'wall',set:{opening:{offset:1}}}])
      assert.ok((await render(map.current.instances)).r>0)
      map.edit([{id:'wall',set:{coverage:0,opening:{offset:0}}}])
      assert.deepEqual((await render(map.current.instances)).pixels,sparse.pixels)
      map.edit({transform:{ids:['wall'],translate:[.3,0,-1.7],copy:{prefix:'b-'}}})
      for(const size of [1,3])for(const coverage of [0,1.2]){
        map.edit([{id:'wall',set:{size,coverage,dimensions:[4.13,4.2,.087]}},
          {id:'b-wall',set:{size,coverage,dimensions:[3.7,4.05,.121]}}])
        const args=[map.current.instances,{orthoHeight:5,yaw:.2,pitch:.16},128,warm]
        const compact=await render(...args)
        const full=await render(...args,undefined,undefined,{metricExtent:false})
        assert.ok(compact.count>10)
        assert.equal(compact.stats.inlineExtents,6)
        assert.equal(full.stats.uploadedBytes-compact.stats.uploadedBytes,6*64)
        assert.deepEqual(compact.pixels,full.pixels)
      }
      renderer.unregister(METRIC_KEY)
      const custom=metricRows(512)
      custom[11]=9
      renderer.register(METRIC_KEY,custom)
      const other=await render(map.current.instances)
      assert.equal(other.stats.inlineExtents,0)
      assert.equal(other.stats.joints,6)
      assert.throws(()=>map.edit([{id:'wall',set:{coverage:2.1}}]),/coverage/)
      assert.deepEqual(errors,[])
    }finally{
      read?.destroy();texture?.destroy();renderer?.destroy();closeChip()
    }
  })
})

test('fewer pixels preserve apparent particle diameter without mutating the model or the camera',()=>{
  const camera={position:[0,1,1]},item={...at(0,0,-4),size:5}
  const sizes=(scale)=>{
    const {items,stats}=plan(assets,800*scale,600*scale,camera,[item],{pointScale:scale})
    const data=new Float32Array(32)
    packDrawInstances(items,data,new Float32Array(16),stats)
    return data[15]
  }
  assert.equal(sizes(1),5)
  assert.equal(sizes(.75),3.75)
  assert.equal(sizes(1),5)
  assert.equal(item.size,5)
  assert.deepEqual(camera,{position:[0,1,1]})
  item.size=1.2
  assert.equal(sizes(.5),1)
  assert.throws(()=>sizes(2),/pointScale/)
})
