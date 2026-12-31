import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {createCanvas} from '@napi-rs/canvas'
import {openVideo,closeChip} from '../../engine/video.js'
import {fitCapture} from '../../engine/face-capture.js'
import {avatarRig} from '../../engine/core/avatar-rig.js'

const home=fs.mkdtempSync(path.join(os.tmpdir(),'visions-avatar-'))
const dir=path.join(home,'pilot')
fs.mkdirSync(path.join(dir,'assets'),{recursive:true})
const avatar={size:[320,400],neutral:{eyes:[[100,145],[220,145]],
  lids:[[120,140],[120,150],[200,140],[200,150]],brows:[[120,120],[200,120]],
  mouth:[[130,220],[190,220],[160,219],[160,221]]},nose:[160,190],chin:[160,270],glasses:true}
function call(name,args){
  const child=spawnSync(process.execPath,['mcp/server.js'],{env:{...process.env,VISIONS_HOME:home},encoding:'utf8',
    input:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})+'\n',timeout:30000})
  assert.equal(child.status,0,child.stderr)
  return JSON.parse(child.stdout.trim()).result
}
function delta(a,b,x,y,w,h){
  let sum=0
  for(let row=y;row<y+h;row++)for(let col=x;col<x+w;col++){
    const i=4*(row*320+col)
    sum+=Math.abs(a[i]-b[i])
  }
  return sum/(w*h)
}
try{
  assert.deepEqual(avatarRig(avatar,320,400),avatarRig(avatar,800,1000))
  assert.equal(avatarRig(avatar,640,400)[1],-55*2*1080/400)
  assert.throws(()=>avatarRig({...avatar,chin:[100,100]},320,400),/chin/)
  assert.throws(()=>avatarRig({...avatar,neutral:{...avatar.neutral,lids:[]}},320,400),/lids/)
  assert.ok(call('face',{avatar,target:{}}).isError)
  assert.throws(()=>fitCapture([{count:2}]),/more than one/)
  assert.throws(()=>fitCapture([{count:0}]),/too few/)
  assert.ok(call('face',{project:'pilot',file:'assets/../file.mov',capture:{}}).isError)
  if(process.env.AVATAR_FIXTURE){
    const fixture=process.env.AVATAR_FIXTURE
    fs.copyFileSync(path.join(fixture,'assets/11-Superpersona.png'),path.join(dir,'assets/photo.png'),fs.constants.COPYFILE_FICLONE)
    fs.copyFileSync(path.join(fixture,'out/Superpersona-Canto.mp4'),path.join(dir,'assets/test.mp4'),fs.constants.COPYFILE_FICLONE)
    const capture=(file,settings)=>{
      const r=call('face',{project:'pilot',file:'assets/'+file,capture:settings})
      assert.equal(r.isError,false,r.content[0].text)
      return JSON.parse(r.content[0].text)
    }
    const photo=capture('photo.png',{})
    const film=capture('test.mp4',{from:4,seconds:4,fps:15,neutralAt:.4})
    assert.equal(film.capture.accepted,60)
    assert.ok(film.face.poses.length>1)
    assert.equal(photo.scene.landmarks.size[0],1080)
    console.log('✓ Native capture via MCP',film.capture)
  }
  const track={poses:[{shape:'A',from:.6,to:1.4},{shape:'MBP',from:1.5,to:2.1}],
    expressions:[{t:2.2,blink:0},{t:2.5,blink:1},{t:3,blink:0}]}
  const out=call('face',{avatar,track,times:[.2,1,1.8,2.5]})
  assert.equal(out.isError,false,out.content[0].text)
  const result=JSON.parse(out.content[0].text)
  assert.deepEqual(result.scene.landmarks,avatar)
  assert.equal(result.samples[2].MBP,1)
  const pic=createCanvas(320,400),ctx=pic.getContext('2d')
  for(let i=0;i<320*400;i++){
    const l=20+(i*137%161)
    ctx.fillStyle='rgb('+[l,l,l].join(',')+')'
    ctx.fillRect(i%320,i/320|0,1,1)
  }
  fs.writeFileSync(path.join(dir,'assets/points.png'),pic.toBuffer('image/png'))
  const doc={photo:'assets/points.png',size:[320,400],duration:4,
    faces:{test:{scene:result.scene,track:result.face}},acts:[{world:'avatar',set:{face:'test'}}]}
  const saved=call('write',{project:'pilot',name:'test',data:doc})
  assert.equal(saved.isError,false,saved.content[0].text)
  await assert.rejects(openVideo({...doc,photo:undefined},dir,{plan:true}),/photo/)
  await assert.rejects(openVideo({...doc,acts:[{world:'avatar',set:{scene:{}}}]},dir,{plan:true}),/landmarks/)
  const v=await openVideo(doc,dir)
  try{
    const rest=await v.pixels(.15),open=await v.pixels(1),blink=await v.pixels(2.5)
    assert.ok(delta(rest,open,125,205,70,55)>4,'mouth changes')
    assert.ok(delta(rest,blink,100,137,40,16)>4,'blink moves points')
    assert.equal(delta(rest,open,0,0,320,70),0,'sky stays fixed')
    assert.equal(delta(rest,blink,91,165,134,6),0,'lower rim stays fixed')
    assert.deepEqual(open,await v.pixels(1))
    assert.equal(v.sheet(1.8)[43][0],-1)
  }finally{await v.free()}
  console.log('✓ Avatar MCP, crop, anchors, jaw, contact, blink, glasses, sky, seeks')
}finally{
  closeChip()
  fs.rmSync(home,{recursive:true,force:true})
}
process.exit(0)
