// Optional integration test, using Chrome and Playwright installed locally.
// No saved data unless the caller explicitly gives a directory for evidence.
import {createRequire} from 'node:module'
import {join} from 'node:path'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {probeConfig} from '../../engine/game/probe.js'
import {serveGame} from '../../engine/game/host.js'
import {withHeavyJob} from '../../engine/heavy.js'
const {chromium}=createRequire(import.meta.url)('playwright')
const dir=process.argv[2]
const output=(name,bytes)=>{if(dir)writeFileSync(join(dir,name),bytes,{flag:'wx'})}
await withHeavyJob('game probe browser',async()=>{
  const config=probeConfig(),host=await serveGame('.',config,{live:true})
  const state=()=>host.command({op:'state',hits:true})
  const edit=(width,expectedVersion)=>host.command({op:'edit',expectedVersion,
    changes:[{id:'threshold',set:{opening:{width}}}]})
  const routes=[{id:'gate',through:'threshold'},{id:'low',through:'threshold',crouch:true},
    {id:'runway',points:[[0,0,0],[0,0,-7]]}]
  const candidate=(op,opening,expectedVersion=0)=>host.command({op,expectedVersion,routes,
    changes:[{id:'threshold',set:{opening}}]})
  const ray={from:[0,1.584,0],to:[0,1.584,-10],ignore:0}
  const trace=expectedVersion=>host.command({op:'trace',expectedVersion,
    rays:[ray,{...ray,radius:.32,solidsOnly:true}]})
  const errors=[],results={}
  let browser,page
  async function until(fn){
    const limit=Date.now()+10000
    while(Date.now()<limit){
      if(host.connected){
        const s=await state()
        if(fn(s))return s
      }
      await page.waitForTimeout(15)
    }
    throw Error('timeout '+await page.locator('#status').textContent()+' '+errors.join(' '))
  }
  async function capture(name){
    if(dir)output(name+'.jpg',await page.screenshot({type:'jpeg',quality:94}))
  }
  try{
    browser=await chromium.launch({channel:'chrome',headless:true})
    page=await browser.newPage({viewport:{width:1280,height:720}})
    page.on('pageerror',err=>errors.push(err.message))
    await page.goto(host.url)
    await until(s=>s.gpu.completedVersion===0)
    // Inspect the loaded doorway while the user is still in control of
    // activation. No commands should move actors or start the game clock.
    results.walk=await host.command({op:'walk',routes,expectedVersion:0})
    assert.equal(results.walk.pass,true)
    results.preview=await candidate('preview',{width:.5})
    assert.equal(results.preview.pass,false)
    assert.equal(results.preview.version,0)
    assert.equal(results.preview.proposedVersion,1)
    assert.equal(results.preview.changedCount,23)
    assert.ok(Math.abs(results.preview.lamps[1].position[0]-2.6)<1e-8)
    assert.ok(Math.abs(results.preview.proposedLamps[1].position[0]-.55)<1e-8)
    assert.ok(results.preview.before.every(r=>r.pass))
    assert.ok(results.preview.routes.every(r=>!r.pass&&r.elementId==='threshold'))
    const lintel=await candidate('preview',{height:1.2})
    assert.deepEqual(lintel.routes.map(r=>r.pass),[false,true,false])
    await assert.rejects(candidate('edit',{width:.5}),/gate.*blocked/)
    const unchanged=await state()
    assert.equal(unchanged.version,0)
    assert.equal(unchanged.tick,results.walk.tick)
    assert.equal(unchanged.gpu.completedVersion,0)
    assert.deepEqual(unchanged.position,results.walk.position)
    await page.mouse.click(640,360)
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#screen'),null,{timeout:5000})
    results.start=await until(s=>s.tick>=25&&s.gpu.active)
    assert.equal(results.start.actors[0].health,100)
    assert.ok(results.start.gpu.submittedPoints>0&&results.start.gpu.submittedPoints<results.start.gpu.points*.65)
    assert.equal(results.start.gpu.visible+results.start.gpu.culled,config.elements.length+3)
    assert.equal(results.start.gpu.droppedInstances,0)
    assert.ok(results.start.gpu.requestedPoints>=results.start.gpu.points)
    assert.equal(results.start.gpu.contactCasters,1)
    assert.equal(results.start.gpu.contactBytes,(8+256*256*2)*4)
    assert.equal(results.start.gpu.lampMaps,2)
    assert.equal(results.start.gpu.lampBytes,2*6*96*96*4)
    assert.equal(results.start.gpu.lampUploadedBytes,0)
    await capture('interno')
    const narrowed=await edit(.5,0)
    assert.equal(narrowed.changedCount,23)
    assert.deepEqual(narrowed.lamps,results.preview.proposedLamps)
    results.narrow=(await trace(1)).rays
    assert.equal(results.narrow[0].part,0)
    assert.equal(results.narrow[1].elementId,'threshold')
    assert.ok(results.narrow[1].distance<4.2)
    const right=narrowed.changed.find(o=>o.id==='r-seal')
    assert.ok(Math.abs(right.center[0]-.51)<1e-8)
    await page.keyboard.down('w')
    results.blocked=await until(s=>s.position[2]<-3.8799)
    assert.ok(Math.abs(results.blocked.position[2]+3.88)<1e-6)
    await assert.rejects(edit(-1,1),/opening/)
    assert.equal((await state()).version,1)
    assert.ok(Math.abs(results.preview.routes[2].position[2]-results.blocked.position[2])<1e-6)
    const allowed=await candidate('edit',{width:4.6},1)
    assert.equal(allowed.pass,true)
    assert.equal(allowed.version,2)
    results.wide=(await trace(2)).rays
    assert.equal(results.wide[0].target,1)
    assert.equal(results.wide[1].type,'clear')
    results.through=await until(s=>s.position[2]<-5.3&&s.gpu.completedVersion===2)
    await page.keyboard.up('w')
    results.outside=await until(s=>s.tick>results.through.tick+35)
    assert.ok(results.outside.grounded&&!results.outside.jammed)
    assert.equal(results.outside.actors[0].health,100)
    await capture('esterno')
    await page.mouse.down()
    await page.mouse.up()
    results.contact=await until(s=>s.actors[0].health<100)
    assert.equal(results.contact.actors[0].health,75)
    assert.equal(results.contact.ammo,7)
    assert.equal(results.contact.lastHit.part,0)
    assert.ok(Number.isInteger(results.contact.lastHit.sphere))
    assert.ok(results.contact.lastHit.sphere>=0&&results.contact.lastHit.sphere<24)
    results.local=await until(s=>s.tick>=results.contact.tick+15&&s.gpu.partImpacts===1)
    assert.equal(results.local.gpu.droppedPartImpacts,0)
    assert.equal(results.local.gpu.drawCalls,results.outside.gpu.drawCalls)
    await capture('impatto')
    await page.keyboard.down('w')
    results.body=await until(s=>s.contacts.touching>0)
    await page.keyboard.up('w')
    assert.ok(Math.abs(results.body.position[2]+7.78)<1e-6)
    assert.equal(results.body.contacts.entered,1)
    assert.equal(results.body.actors[0].health,75)
    await page.mouse.down()
    results.destroyed=await until(s=>s.actors[0].health===0)
    await page.mouse.up()
    results.end=await until(s=>s.tick>results.destroyed.tick+90)
    assert.equal(results.end.gpu.modelBytes,results.start.gpu.modelBytes)
    assert.equal(results.end.contacts.touching,0)
    assert.equal(results.end.gpu.partImpacts,0)
    assert.equal(results.end.gpu.contactBytes,results.start.gpu.contactBytes)
    assert.equal(results.end.gpu.contactCasters,0)
    assert.equal(results.end.gpu.contactUploadedBytes,0)
    assert.equal(results.end.gpu.lampBytes,results.start.gpu.lampBytes)
    assert.equal(results.end.gpu.lampUploadedBytes,0)
    assert.ok(results.end.gpu.points<results.body.gpu.points)
    results.profile=(await host.command({op:'state',timings:true})).gpu.timings
    assert.ok(results.profile.samples>0&&results.profile.samples<=240)
    // Keep walking, jump over the parapet and verify a recovery in the same page.
    await page.keyboard.down('w')
    await until(s=>s.position[2]<-12.5)
    await page.keyboard.press('Space')
    results.fall=await until(s=>s.position[2]<-15.5&&s.position[1]<-.1)
    await page.keyboard.up('w')
    results.recovered=await until(s=>s.recoveries===1)
    assert.equal(results.recovered.gpu.modelBytes,results.start.gpu.modelBytes)
    assert.equal(results.recovered.version,2)
    assert.equal(results.recovered.actors[0].health,0)
    assert.equal(results.recovered.ammo,results.end.ammo)
    assert.deepEqual(results.recovered.position,[0,0,0])
    assert.equal(results.recovered.grounded,true)
    assert.deepEqual(errors,[])
    const summary=JSON.stringify(results,null,2)
    console.log(summary)
    output('verifica.json',summary+'\n')
  }finally{await browser?.close();await host.close()}
})
