import assert from 'node:assert/strict'
import {Player} from '../../live/monitor/player.js'

// Simulate browser decode events in isolation, including asynchronous seeks.
class Video extends EventTarget {
 paused=true
 readyState=0
 duration=4
 videoWidth=640
 videoHeight=360
 seeking=false
 time=0
 plays=0
 seeks=[]
 get currentTime(){return this.time}
 set currentTime(t){this.seeking=true;this.time=t;this.seeks.push(t)}
 play(){
  assert.ok(this.muted&&this.defaultMuted&&this.volume===0)
  this.plays++
  if(this.deny)return Promise.reject(Error('blocked'))
  this.paused=false
  return Promise.resolve()
 }
 pause(){this.paused=true}
 removeAttribute(k){delete this[k]}
 load(){this.time=0;this.readyState=0;this.seeking=false;this.error=null}
 event(name){this.dispatchEvent(new Event(name))}
 metadata(){this.readyState=1;this.event('loadedmetadata')}
 loaded(){this.readyState=2;this.event('loadeddata')}
 seeked(){this.seeking=false;this.event('seeked')}
}
const images=[],calls=[],messages=[]
const previous=globalThis.Image
globalThis.Image=class{
 constructor(){images.push(this)}
 naturalWidth=200
 naturalHeight=400
 removeAttribute(k){delete this[k]}
}
const ctx={
 save(){calls.push('save')},restore(){calls.push('restore')},
 fillRect(...p){calls.push([this.fillStyle,...p])},
 drawImage(...p){calls.push(p)}
}
let redraws=0
const video=new Video(),p=new Player({video,onReady:()=>redraws++,onStatus:s=>messages.push(s)})
const work={name:'A',video:'/a.mp4',sheet:'/a.jpg',poster:'/cover.jpg',fps:24,frames:96}
const draw=()=>p.draw(ctx,400,400)
try{
 assert.equal(draw(),'missing')
 assert.equal(p.update(work,24,false),'loading')
 assert.equal(draw(),'loading')
 assert.equal(video.src,work.video)
 assert.equal(video.plays,0)
 video.metadata()
 assert.equal(video.currentTime,1)
 video.loaded()
 assert.equal(draw(),'loading')
 assert.equal(calls.length,0)
 p.update({...work},36.7,false)
 assert.deepEqual(video.seeks,[1])
 video.seeked()
 assert.deepEqual(video.seeks,[1,1.5])
 video.seeked()
 assert.equal(redraws,1)
 assert.equal(draw(),'video')
 assert.deepEqual(calls.splice(0),['save',['#000',0,0,400,400],[video,0,87.5,400,225],'restore'])

 p.update(work,36,true)
 assert.equal(video.plays,1)
 video.muted=false
 video.volume=.8
 video.event('volumechange')
 assert.equal(video.muted,true)
 assert.equal(video.volume,0)
 p.update(work,37,true)
 assert.equal(video.seeks.length,2)
 p.update(work,38,true)
 assert.equal(video.currentTime,38/24)
 video.seeked()
 p.update(work,60,true)
 assert.equal(video.currentTime,2.5)
 video.seeked()
 video.time=2.52
 p.update(work,60,false)
 assert.equal(video.paused,true)
 assert.equal(video.currentTime,2.5)
 video.seeked()
 p.update(work,999,true)
 assert.equal(video.currentTime,95/24)
 assert.equal(video.paused,true)
 video.seeked()
 p.update(work,-1,false)
 assert.equal(video.currentTime,0)

 // Ignore a stale seek, then downgrade an unsupported video to sheet/poster.
 p.update({...work,name:'B',video:'/b.mp4'},10,false)
 video.seeked()
 assert.equal(draw(),'loading')
 video.error={code:4}
 video.event('error')
 assert.equal(video.src,undefined)
 assert.equal(images[0].src,work.sheet)
 images[0].onerror()
 assert.equal(images[1].src,work.poster)
 images[1].onload()
 assert.equal(draw(),'poster')
 assert.deepEqual(calls.splice(0),['save',['#000',0,0,400,400],[images[1],100,0,200,400],'restore'])

 p.update({...work,video:null},3,true)
 const late=images[2].onload
 images[2].onload()
 assert.equal(draw(),'sheet')
 calls.length=0
 p.update({name:'nothing'},3,true)
 late()
 assert.equal(draw(),'missing')
 assert.equal(calls.length,0)
 assert.equal(images[2].src,undefined)

 // Autoplay rejection degrades to muted manual stepping without retry loops.
 video.deny=true
 p.update(work,0,true)
 video.metadata()
 video.loaded()
 await new Promise(resolve=>setImmediate(resolve))
 p.update(work,1,true)
 assert.equal(video.plays,2)
 assert.equal(video.currentTime,1/24)
 assert.equal(messages.length,3)
 p.update(null,0,false)
 assert.equal(draw(),'missing')
 p.dispose()
 p.dispose()
 const before=redraws
 video.loaded()
 assert.equal(redraws,before)
 assert.equal(video.src,undefined)
 assert.equal(p.update(work,0,true),'missing')
 assert.equal(calls.length,0)
 console.log('Monitor player OK · silent master sync, seeks, fallbacks and disposal')
}finally{
 p.dispose()
 if(previous===undefined)delete globalThis.Image
 else globalThis.Image=previous
}
