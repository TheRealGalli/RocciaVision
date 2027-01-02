// No browser, camera or renderer. A canvas recorder simulates a copied frame.
import assert from 'node:assert/strict'
import {Stage} from '../../live/monitor/stage.js'

class Popup extends EventTarget{
 closed=false
 document=new EventTarget()
 constructor(){
  super()
  const doc=this.document
  const full=target=>{
   doc.fullscreenElement=target
   doc.dispatchEvent(new Event('fullscreenchange'))
  }
  doc.documentElement={style:{},requestFullscreen:()=>full(doc.documentElement)}
  doc.exitFullscreen=()=>full(null)
  doc.body={style:{},replaceChildren:(...nodes)=>{this.nodes=nodes;nodes[0].isConnected=true}}
  doc.createElement=tag=>{
   assert.equal(tag,'canvas')
   const ctx={drawImage(source,...args){
    assert.equal(this.globalCompositeOperation,'copy')
    this.frame=[source.frame,...args]
   }}
   return {style:{},getContext:type=>type==='2d'?ctx:null}
  }
 }
 focus(){this.focused=true}
 close(){this.closed=true;this.dispatchEvent(new Event('pagehide'))}
}

const original=globalThis.window,events=[]
const host=globalThis.window=new EventTarget()
const stage=new Stage({onStatus:(message,status)=>events.push({message,...status})})
try{
 host.open=()=>null
 assert.equal(stage.open(),false)
 assert.equal(stage.active,false)
 assert.match(events.at(-1).message,/Consenti/)
 let win
 host.open=(url,target)=>{
  assert.equal(url,'')
  assert.equal(target,'_blank')
  return win=new Popup()
 }
 stage.black(true)
 assert.equal(stage.open(),true)
 assert.equal(stage.active,true)
 assert.equal(win.nodes.length,1)
 const [screen]=win.nodes,ctx=screen.getContext('2d')
 assert.equal(screen.style.visibility,'hidden')
 assert.equal(win.opener,null)
 const video={videoWidth:640,videoHeight:480,width:320,height:240,frame:1,readyState:2,
  pause(){assert.fail('Video paused')},play(){assert.fail('Video started')}}
 assert.equal(stage.send(video),true)
 assert.deepEqual(ctx.frame,[1,0,0,640,480])
 video.frame=2
 stage.black(false)
 assert.equal(screen.style.visibility,'visible')
 assert.equal(ctx.frame[0],1)
 stage.black(true)
 stage.send(video)
 video.frame=3
 video.readyState=1
 assert.equal(stage.send(video),false)
 stage.black(false)
 assert.deepEqual(ctx.frame,[2,0,0,640,480])
 assert.equal(stage.send({frame:4,naturalWidth:400,naturalHeight:500,complete:true}),true)
 assert.equal(stage.send({complete:false,naturalWidth:640,naturalHeight:480,frame:5}),false)
 assert.deepEqual(ctx.frame,[4,0,0,400,500])
 assert.equal(stage.send({frame:6,width:800,height:450}),true)
 assert.deepEqual(ctx.frame,[6,0,0,800,450])
 assert.deepEqual([screen.width,screen.height],[800,450])

 assert.equal(stage.open(),true)
 assert.equal(win.focused,true)
 win.document.dispatchEvent(new Event('dblclick'))
 assert.ok(events.at(-1).fullscreen)
 win.document.dispatchEvent(new Event('dblclick'))
 assert.equal(events.at(-1).fullscreen,false)
 win.document.documentElement.requestFullscreen=()=>Promise.reject(Error())
 win.document.dispatchEvent(new Event('dblclick'))
 await Promise.resolve()
 assert.equal(stage.active,true)
 assert.match(events.at(-1).message,/in finestra/)

 win.close()
 assert.equal(events.at(-1).active,false)
 assert.equal(stage.send(video),false)
 stage.open()
 win.closed=true // Browser did not dispatch pagehide.
 assert.equal(stage.send(video),false)
 assert.equal(events.at(-1).active,false)
 stage.open()
 const away=win
 away.document=new EventTarget()
 stage.close()
 assert.equal(away.closed,false)
 stage.open()
 away.close()
 assert.equal(stage.active,true)
 host.dispatchEvent(new Event('pagehide'))
 assert.equal(win.closed,true)
 assert.equal(stage.active,false)
}finally{
 stage.close()
 if(original===undefined)delete globalThis.window
 else globalThis.window=original
}
console.log('Stage OK · canvas, video, image, blackout, fullscreen and disconnection')
