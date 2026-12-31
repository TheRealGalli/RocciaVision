// Optional browser smoke test. Use a preinstalled Playwright via NODE_PATH.
// No images, material files, user profile or installed packages are written.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'
const {chromium}=createRequire(import.meta.url)('playwright')
const config={
  elements:[
    {id:'floor',coverage:1.1,center:[0,-.1,0],dimensions:[12,.2,48]},
    {id:'wall',coverage:1.1,center:[0,1.5,-2],dimensions:[5,3,.2],opening:{width:.5,height:2.1}}
  ],
  lighting:{directional:{direction:[1,2,1]},ground:[.12,.1,.09],sky:[.4,.4,.45],
    points:[{position:[0,1,-1],radius:3,color:[1,.8,.4]}],
    fog:{start:3,end:15,strength:.6}}
}
await withHeavyJob('browser live edits',async()=>{
  const host=await serveGame('.',config,{live:true})
  const state=()=>host.command({op:'state'})
  const edit=(width,expectedVersion)=>host.command({op:'edit',expectedVersion,changes:[{id:'wall',set:{opening:{width}}}]})
  const errors=[]
  let browser,page
  async function until(fn){
    const limit=Date.now()+10000
    while(Date.now()<limit){
      const value=await fn()
      if(value)return value
      await page.waitForTimeout(25)
    }
    throw Error('browser not ready: '+await page.locator('#status').textContent()+' '+errors.join('; '))
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:1280,height:720}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    await until(()=>host.connected)
    assert.equal((await state()).tick,0)
    await page.mouse.click(640,360)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    const start=await state()
    await page.keyboard.down('w')
    const blocked=await until(async()=>{
      const s=await state()
      if(s.tick>=start.tick+80)return s
    })
    assert.ok(Math.abs(blocked.position[2]+1.58)<1e-6,JSON.stringify(blocked))
    await assert.rejects(edit(-1,0),/opening/)
    const reopened=await edit(1.25,0)
    assert.equal(reopened.version,1)
    await assert.rejects(edit(1,0),/stale/)
    const through=await until(async()=>{
      const s=await state()
      if(s.position[2]<-3)return s
    })
    await page.keyboard.up('w')
    assert.ok(through.tick>blocked.tick&&through.grounded)
    await page.keyboard.press('Escape')
    async function settled(){
      return until(async()=>{
        const s=await state()
        if(!s.gpu.active&&s.gpu.completedVersion===s.version)return s
      })
    }
    const pause=await settled()
    for(let i=0;i<100;i++)await edit(i%2?.7:1.2,i+1)
    const end=await settled()
    assert.equal(end.gpu.modelBytes,32768*48)
    assert.ok(end.gpu.frames>pause.gpu.frames)
    const query=await host.command({op:'state',ids:['wall','floor','missing']})
    assert.equal(query.elements[0].opening.width,.7)
    assert.deepEqual(query.elements[1].dimensions,config.elements[0].dimensions)
    assert.equal(query.elements[2],null)
    assert.equal(end.tick,pause.tick)
    assert.equal(end.version,101)
    assert.equal(end.boxes,4)
    if(process.argv.includes('--memory')){
      const session=await page.context().newCDPSession(page)
      const sample=async()=>{
        await session.send('HeapProfiler.collectGarbage')
        const {usedSize,embedderHeapUsedSize,backingStorageSize}=await session.send('Runtime.getHeapUsage')
        return {usedSize,embedderHeapUsedSize,backingStorageSize}
      }
      const memory=[await sample()]
      for(let i=0;i<1000;i++){
        await edit(i%2?.7:1.2,end.version+i)
        if((i+1)%250===0){
          const s=await settled()
          assert.equal(s.tick,pause.tick)
          assert.equal(s.gpu.modelBytes,end.gpu.modelBytes)
          assert.equal(s.boxes,4)
          memory.push(await sample())
        }
      }
      await session.detach()
      console.log(JSON.stringify({extraEdits:1000,memory}))
      assert.ok(memory.at(-1).usedSize-memory[0].usedSize<4*1024*1024)
    }
    assert.deepEqual(errors,[])
    console.log(JSON.stringify({blocked,through,end}))
  }finally{await browser?.close();await host.close()}
})
