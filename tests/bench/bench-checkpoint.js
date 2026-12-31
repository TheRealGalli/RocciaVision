// End-to-end timing with a loopback client. Synthetic signal values only.
// This benchmark creates no files and does not render or play audio.
import {serveGame} from '../../engine/game/host.js'
import {createWorld} from '../../engine/game/world.js'
import {dispatch} from '../../engine/game/commands.js'
import {distribution} from '../../engine/game/clock.js'
import assert from 'node:assert/strict'
for(const n of [0,120000]){
 const elements=[{id:'floor',center:[0,-.1,0],dimensions:[5,.2,5]}]
 const music=n?{timing:{signals:{envelope:{fps:60,values:Array.from({length:n},(_,i)=>(i%101)/100)}}}}:undefined
 const host=await serveGame('.',{elements,music},{live:true})
 const reader=(await fetch(host.url+'control')).body.getReader()
 await reader.read()
 const w=createWorld({elements,music})
 const ms=[]
 try{
   for(let i=0;i<36;i++){
    w.editElements([{id:'floor',set:{size:2+(i%3)}}])
    const t=performance.now()
    const saving=host.command({op:'checkpoint',expectedVersion:w.map.version})
    const req=JSON.parse(new TextDecoder().decode((await reader.read()).value).slice(6))
    const reply=dispatch(w,req)
    const result=await fetch(host.url+'ack',{method:'POST',
      headers:{'content-type':'application/json',origin:new URL(host.url).origin},
      body:JSON.stringify({id:req.id,state:reply})})
    assert.equal(result.status,200)
    await result.text()
    assert.equal((await saving).version,w.map.version)
    if(i>5)ms.push(performance.now()-t)
   }
   const boot=await (await fetch(host.url+'config')).json()
   assert.deepEqual(boot.music,music)
   assert.equal(boot.liveStart.version,36)
   assert.equal(boot.elements[0].size,4)
   console.log(JSON.stringify({samples:n,bytes:Buffer.byteLength(JSON.stringify(boot)),checkpointMs:distribution(ms)}))
 }finally{await reader.cancel();await host.close()}
}
