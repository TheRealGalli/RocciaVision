// Controlled frame timestamps isolate the scale controller. WebGPU draws,
// browser canvas resizes, input, camera, metric contacts and trace are real.
// This verifies transitions and memory reuse, not a display refresh rate.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'
const {chromium}=createRequire(import.meta.url)('playwright')
const config={
  elements:[
    {id:'floor',coverage:1,center:[0,-.1,-3],dimensions:[12,.2,16]},
    {id:'wall',coverage:1,center:[0,1.5,-4],dimensions:[6,3,.2],opening:{width:1,height:2}}
  ],
  elementPoints:1728,budget:{min:8192,max:10000,target:60,minScale:.75}
}
const xy=process.argv.includes('--xy')
if(xy){
  config.dimension=2
  config.elements[1]={id:'wall',coverage:1,center:[4,1.5,0],dimensions:[.2,3,1]}
  config.player={shot:{damage:25}}
  config.models={mark:{source:{strokes:[{part:0,width:5,ellipse:{center:[0,0,0],radii:[44,44]}}]},count:256}}
  config.actors=[{key:'mark',position:[2.4,0,0],parts:[{id:0,anchor:[0,0,0],radius:48}]}]
}
await withHeavyJob('game scale transitions',async()=>{
  const host=await serveGame('.',config,{live:true})
  const errors=[]
  let browser,page
  const read=()=>host.command({op:'state'})
  const hit=()=>host.command({op:'trace',expectedVersion:0,rays:xy?[
    {from:[0,4,0],to:[5,4,0],radius:.32,solidsOnly:true},
    {from:[0,1,0],to:[5,1,0],radius:.32,solidsOnly:true}
  ]:[
    {from:[0,1,0],to:[0,1,-6],radius:.32,solidsOnly:true},
    {from:[1,1,0],to:[1,1,-6],radius:.32,solidsOnly:true}
  ]})
  const canvas=()=>page.locator('#screen').evaluate(e=>[e.width,e.height,e.clientWidth,e.clientHeight])
  async function until(fn){
    const limit=Date.now()+20000
    while(Date.now()<limit){
      if(host.connected){
        const s=await read()
        if(fn(s))return s
      }
      await page.waitForTimeout(45)
    }
    throw Error('scale transition timeout '+JSON.stringify(errors))
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:640,height:360}})
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(()=>{
      const raf=window.requestAnimationFrame.bind(window)
      let time=0
      window.testFrameMs=1000/30
      window.requestAnimationFrame=callback=>raf(()=>callback(time+=window.testFrameMs))
    })
    await page.goto(host.url)
    const start=await until(s=>s.gpu.frames>0)
    assert.equal(start.gpu.scale,1)
    assert.deepEqual(await canvas(),[640,360,640,360])
    const baseline=(await hit()).rays
    assert.equal(baseline[0].type,'clear')
    assert.equal(baseline[1].elementId,'wall')
    await page.mouse.click(xy?240:320,180)
    const low=await until(s=>s.gpu.scale===.75)
    assert.deepEqual(await canvas(),[480,270,640,360])
    assert.equal(low.gpu.pointBudget,8192)
    assert.equal(low.gpu.resizes,2)
    assert.deepEqual((await hit()).rays,baseline)
    if(xy){
      // 12 m orthographic height at 360 CSS pixels, x=2.4 m. Aim at
      // the same 5.33 cm radius part at both internal resolutions.
      await page.mouse.click(392,180)
      await until(s=>s.actors[0].health===75)
    }
    await page.evaluate(()=>{window.testFrameMs=1000/60})
    const raised=await until(s=>s.gpu.scale===.875)
    const restored=await until(s=>s.gpu.scale===1)
    assert.deepEqual(await canvas(),[640,360,640,360])
    assert.equal(restored.gpu.resizes,4)
    if(xy){
      await page.mouse.click(392,180)
      await until(s=>s.actors[0].health===50)
    }
    assert.deepEqual((await hit()).rays,baseline)
    assert.deepEqual(errors,[])
    for(const s of [low,raised,restored]){
      assert.deepEqual(s.position,start.position)
      assert.equal(s.version,0)
      assert.equal(s.gpu.modelBytes,start.gpu.modelBytes)
      assert.equal(s.dropped,0)
    }
    console.log(JSON.stringify([start,low,raised,restored].map(({gpu,tick})=>({
      tick,width:gpu.width,height:gpu.height,scale:gpu.scale,points:gpu.pointBudget,
      modelBytes:gpu.modelBytes,resizes:gpu.resizes,skipped:gpu.skipped
    }))))
  }finally{await browser?.close();await host.close()}
})
