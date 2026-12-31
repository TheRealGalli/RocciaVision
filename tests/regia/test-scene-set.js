import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {sceneSet,sceneSetSchema} from '../../engine/scene-set.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {readParticles} from '../../engine/particle-pack.js'
import {fn} from '../../engine/formula.js'
import {withHeavyJob} from '../../engine/heavy.js'
import {inspectForms} from '../../engine/form-study.js'

const root=fs.mkdtempSync(path.join(os.tmpdir(),'rv-scene-set-test-'))
const at=file=>path.join(root,file)
const read=file=>JSON.parse(fs.readFileSync(at(file),'utf8'))
const box={id:'cube',shape:'box',size:[1.6,1,1.2],color:'#d27a46'}
const from={frame:0,at:[0,-6,0],target:[0,0,0],lens:40}
const to={frame:23,at:[1,-4,1],target:[0,0,.1],lens:36}
const recipe={name:'prova',objects:[box],camera:[from,to],fps:24,frames:24,count:4096,
  width:128,height:96,controls:{frames:[0,23],samples:1,depth:[1,10]}}
const reject=(override,re)=>assert.rejects(sceneSet(root,{...recipe,...override}),re)
const glb={id:'statua',shape:'asset',file:'assets/statua.glb'}
const profile=[[0,0],[0,2],[1,2],[1,1],[2,1],[2,0]]
const plate={id:'plate',shape:'extrude',depth:.25,profile}
const pipe={id:'pipe',shape:'sweep',path:[[0,0,0],[0,0,1],[.5,0,1.3],[1,.1,1.4]],radius:.07,smooth:2}
try{
  for(const name of ['assets','out'])fs.mkdirSync(at(name))
  assert.deepEqual(sceneSetSchema.required,['name','objects'])
  for(const name of ['scene-set','scene-set-orbita']){
    const demo=JSON.parse(fs.readFileSync(new URL('../../examples/'+name+'.json',import.meta.url)))
    assert.ok(demo.objects.reduce((n,x)=>n+(x.repeat?.count??1),0)>=100)
    assert.equal(inspectForms({film:demo.name,...demo.forms}).status,'pass')
    fs.mkdirSync(at('out/'+demo.name))
    await assert.rejects(sceneSet(root,demo),/already exists/)
  }
  for(const [input,re] of [
    [{name:'../test'},/name/],[{script:'run.py'},/unknown/],[{count:Infinity},/count/],
    [{objects:[]},/objects/],[{objects:[box,box]},/duplicate/],
    [{objects:[{...box,size:[1,1,0]}]},/size/],
    [{objects:[{...box,repeat:{count:2}}]},/repeat/],
    [{objects:[{...box,repeat:{count:2048,step:[1,0,0]}},glb]},/2048/],
    [{objects:[{...box,shape:'python'}]},/shape/],
    [{objects:[{...box,top:.75}]},/incompatible/],
    [{objects:[{...plate,profile:[[0,0],[1,1],[0,1],[1,0]]}]},/intersecting/],
    [{objects:[{...plate,profile:[[0,0],[1,1],[2,2]]}]},/collinear/],
    [{objects:[{...plate,bevel:.22}]},/bevel/],
    [{objects:[{...pipe,path:[[1,0,0],[0,0,0],[1,0,0]]}]},/reversing/],
    [{objects:[{...pipe,path:[[0,0,0],[0,0,0]]}]},/zero length/],
    [{objects:[{...pipe,wavePath:true},box]},/one sweep/],
    [{objects:[{...pipe,loop:1}]},/loop/],
    [{objects:[{...box,loop:true}]},/require sweep/],
    [{objects:[{...pipe,loop:true,twist:30}]},/whole number/],
    [{objects:[{...pipe,loop:true,endScale:.9}]},/endScale/],
    [{objects:[{...pipe,loop:true,path:[[0,0,0],[1,0,0],[0,0,0]]}]},/three path points/],
    [{objects:[{...pipe,loop:true,path:[[0,0,0],[1,0,0],[1,1,1],[2,0,0]]}]},/reversing/],
    [{objects:[{...pipe,profile}]},/profile or radius/],
    [{objects:[{id:'pole',shape:'lathe',profile:[[0,0],[0,2],[.5,1]]}]},/lathe/],
    [{objects:[{...box,group:'other'}]},/unknown group/],
    [{groups:[{id:'empty'}]},/each group/],
    [{groups:[{id:'cube'}]},/duplicate/],
    [{groups:[{id:'row',repeat:{count:100,turn:3}}],objects:[{...box,group:'row',repeat:{count:32,step:[0,0,1]}}]},/2048/],
    [{storage:'zip'},/storage/],[{fit:{turn:15}},/fit or camera/],
    [{focusShare:1},/focusShare/],[{objects:[{...box,density:0}]},/density/],
    [{width:1280,height:64},/aspect ratio/],
    [{objects:[{...glb,file:'assets/../statua.glb'}]},/file/],
    [{objects:[{...glb,file:'assets/model.blend'}]},/file/],
    [{objects:[glb]},/asset/],[{camera:[to]},/camera/],[{camera:[from,from]},/camera/],
    [{camera:[{...from,at:[0,0,1]}]},/vertical/],
    [{controls:{frames:[24]}},/frames/],[{controls:{frames:[0,0]}},/frames/],
    [{controls:{frames:[0],passes:['rgb','rgb']}},/distinct/],
    [{controls:{frames:[0],depth:[20,5]}},/depth/],
    [{width:1280,height:1280,controls:{frames:[0,1],samples:32}},/samples/]
  ])await reject(input,re)
  fs.mkdirSync(at('out/occupied'))
  await reject({name:'occupied'},/already exists/)
  fs.writeFileSync(at('assets/existing.rvp'),'original')
  await reject({name:'existing'},/already exists/)
  assert.equal(fs.readFileSync(at('assets/existing.rvp'),'utf8'),'original')
  if(process.platform!=='win32'){
    fs.symlinkSync('existing.rvp',at('assets/linked.glb'))
    await reject({objects:[{...glb,file:'assets/linked.glb'}]},/linked/)
  }
  fs.writeFileSync(at(glb.file),'garbage')
  await reject({objects:[glb]},/GLB/)
  assert.equal(fs.existsSync(at('out/prova')),false)
  assert.equal(fs.existsSync(at('assets/prova.rvp')),false)
  if(process.env.ROCCIA_TEST_BLENDER==='1'){
    fs.copyFileSync(new URL('../../examples/models/corona.glb',import.meta.url),at(glb.file))
    const original=fs.readFileSync(at(glb.file))
    const objects=[box,{...glb,at:[-1.6,0,0],size:[1,1,1]},
      {id:'palo',shape:'cylinder',at:[1.5,0,0],size:[.3,.3,1.5],repeat:{count:3,step:[0,1,0]}},
      {id:'punta',shape:'cone',at:[1.5,0,1],size:[.5,.5,.5]},
      {id:'anello',shape:'torus',at:[0,0,1],rotate:[90,0,0],tube:.23,size:[.7,.15,.7]},
      {id:'perla',shape:'sphere',at:[0,0,1],size:[.2,.2,.2]}]
    const result=await withHeavyJob('test-scene-set',()=>sceneSet(root,{...recipe,objects}))
    const meta=read(result.manifest)
    assert.equal(result.uploaded,false)
    assert.equal(result.instances,8)
    assert.equal(result.count,recipe.count)
    assert.equal(result.focused,Math.round(recipe.count*.8))
    assert.equal(meta.format,'roccia-scene-set-1')
    assert.equal(meta.particleFormat,'rvp-1')
    assert.ok(meta.objects[0].points>result.count/4)
    assert.equal(meta.objects.reduce((n,o)=>n+o.points,0),recipe.count)
    assert.equal(meta.prototypes,6)
    assert.equal(meta.camera.length,24)
    assert.equal(meta.sources[0].file,glb.file)
    assert.equal(fs.readdirSync(at(result.folder)).some(f=>f.endsWith('.glb')||f.endsWith('.exr')),false)
    assert.equal(fs.statSync(at(result.blend)).size>5000,true)
    assert.deepEqual(fs.readFileSync(at(glb.file)),original)
    const points=readParticles(at(result.file))
    const ids=new Set()
    for(let i=11;i<points.length;i+=12)ids.add(points[i])
    assert.equal(ids.size,result.parts)
    const c=createCanvas(recipe.width,recipe.height).getContext('2d')
    for(const {files,frame} of result.controls){
      for(const [key,file] of Object.entries(files)){
        const image=await loadImage(at(file))
        assert.deepEqual([image.width,image.height],[128,96])
        c.drawImage(image,0,0)
        const rgb=[...c.getImageData(64,48,1,1).data].slice(0,3)
        if(key==='mask')assert.equal('#'+Buffer.from(rgb).toString('hex'),meta.objects[0].mask)
        if(key==='depth'){
          assert.equal(fs.readFileSync(at(file))[24],16)
          if(frame===0)assert.ok(Math.abs(rgb[0]-128)<3)
        }
        if(key==='normal'&&frame===0)assert.ok(Math.abs(rgb[0]-128)<3&&Math.abs(rgb[1]-128)<3&&rgb[2]>250)
      }
    }
    const direct=await compileParticleVideo(path.dirname(root),root,read(result.direct))
    assert.equal(direct.report.frames,recipe.frames)
    assert.equal(direct.report.direction,'manual')
    const camera=direct.data.acts[0].camera
    const {center,scale}=meta.transform
    for(const row of meta.camera){
      const v=k=>fn(camera[k],['t'])(row.time)
      const yaw=v('turn')*Math.PI/180,tilt=v('tilt')*Math.PI/180,d=v('distance')
      const at=[v('x')+d*Math.sin(yaw)*Math.cos(tilt),-v('z')-d*Math.cos(yaw)*Math.cos(tilt),v('y')+d*Math.sin(tilt)]
      assert.ok(at.every((x,j)=>Math.abs(x/scale+center[j]-row.at[j])<1e-5))
      assert.ok(Math.abs(v('lens')*36/(1080*128/96)-row.lens)<1e-6)
    }
    await reject({},/already exists/)
    console.log('scene_set Blender '+result.blender+', '+result.instances+' instances, camera and passes OK')

    // Dimensions and contact coordinates are in metres, independent of RVP quantization.
    const groups=[{id:'pair',at:[3,0,0],rotate:[0,0,90],repeat:{count:2,turn:180}}]
    const solids=[
      {...plate,anchor:[1,1,0],group:'pair'}, {...pipe,at:[0,0,.125],group:'pair'},
      {shape:'lathe',id:'axle',segments:32,profile:[[0,-1],[.5,0],[0,1]]},
      {shape:'sweep',id:'flat',up:[1,0,0],profile:[[-.2,-.1],[.2,-.1],[.2,.1],[-.2,.1]],
        path:[[0,1,0],[0,1,1],[0,1,2]],smooth:2,twist:60,endScale:.65},
      {shape:'box',id:'round',at:[0,-1.5,0],bevel:.08,bevelSegments:3}]
    const parametric={name:'solids',storage:'compact',frames:24,fps:24,fit:{turn:-42,turnEnd:22,margin:.1},
      width:384,height:256,groups,objects:solids,count:12288}
    const r=await withHeavyJob('test-scene-set-shapes',()=>sceneSet(root,parametric))
    const m=read(r.manifest),measure=id=>m.measures.find(row=>row.id===id)
    assert.equal(r.storage,'compact')
    assert.equal(r.format,'rvp-2')
    assert.equal(r.bytes,fs.statSync(at(r.file)).size)
    assert.equal(r.instances,7)
    assert.ok(m.measures.every(v=>v.closed&&v.volume>0&&v.area>0))
    assert.ok(Math.abs(measure('plate').volume-.75)<1e-5)
    assert.ok(Math.abs(measure('axle').volume-32*Math.sin(Math.PI/16)/12)<1e-5)
    assert.ok(measure('round').volume<1&&measure('round').volume>.9)
    assert.deepEqual(measure('plate').bounds,[[-1,-1,-.125],[1,1,.125]])
    assert.equal(measure('pipe').rings,16)
    assert.ok(measure('pipe').maxTurnDegrees<45)
    assert.ok(measure('pipe').end.every((x,j)=>Math.abs(x-pipe.path.at(-1)[j])<1e-5))
    assert.equal(m.objects[1].groupInstance,1)
    assert.ok(Math.abs(m.objects[1].origin[0]+3)<1e-6)
    assert.deepEqual(m.objects[1].groupPivot,m.objects[3].groupPivot)
    assert.ok(Math.abs(m.objects[3].pivot[1]-m.objects[3].groupPivot[1]-.125*m.transform.scale)<1e-5)
    const positions=readParticles(at(r.file))
    const counts=new Map()
    for(let i=11;i<positions.length;i+=12){
      const part=positions[i]
      counts.set(part,(counts.get(part)??0)+1)
      if(part===m.objects[0].part)assert.ok(positions[i-11]>0)
      if(part===m.objects[1].part)assert.ok(positions[i-11]<0)
    }
    for(const row of m.objects)assert.equal(row.points,counts.get(row.part))
    assert.equal(m.visibility.length,5)
    assert.ok(m.visibility.every(row=>!row.edge&&row.coverage>0&&row.instances>0))
    const fitVideo=await compileParticleVideo(path.dirname(root),root,read(r.direct))
    const cam=fitVideo.data.acts[0].camera
    for(const row of m.camera){
      const v=k=>fn(cam[k],['t'])(row.time)
      assert.ok(Math.abs(v('distance')/m.transform.scale-Math.hypot(...row.at.map((x,j)=>x-row.target[j])))<1e-5)
      assert.ok(Math.abs(v('turn')-Math.atan2(row.at[0]-row.target[0],row.target[1]-row.at[1])*180/Math.PI)<1e-5)
    }
    const small=await withHeavyJob('test-scene-set-exact',()=>sceneSet(root,{
      name:'offcenter',storage:'exact',count:1024,focusShare:0,objects:[{...plate,at:[30,20,10]}]}))
    assert.equal(small.format,'rvp-2')
    assert.equal(small.focused,0)
    assert.ok(small.visibility[0].coverage>.02&&!small.visibility[0].edge)
    assert.deepEqual(small.fit.center,[31,21,10])
    assert.equal(readParticles(at(small.file)).length,1024*12)
    const n=48,radius=.13
    const pathFor=(n,f)=>Array.from({length:n},(_,i)=>f(2*Math.PI*i/n))
    const circle=pathFor(n,t=>[2*Math.cos(t),2*Math.sin(t),0])
    const knot=pathFor(28,t=>[Math.sin(t)+2*Math.sin(2*t),Math.cos(t)-2*Math.cos(2*t),-Math.sin(3*t)])
    const loopInput={name:'rings',storage:'exact',count:16384,width:320,height:400,frames:24,
      fit:{tilt:55,turn:25,turnEnd:55},objects:[
        {id:'ring',shape:'sweep',loop:true,path:[...circle,circle[0]],segments:24,radius,at:[0,0,-2]},
        {id:'loop',shape:'sweep',loop:true,path:knot,smooth:2,twist:360,
          profile:[[-.12,-.16],[.09,-.16],[.16,-.09],[.16,.09],[.09,.16],[-.12,.16]]}]}
    const routed=await withHeavyJob('test-routed',()=>sceneSet(root,{...loopInput,name:'routed',
      objects:[{...loopInput.objects[0],wavePath:true,anchor:[1,.5,0]}]}))
    const pathSet=routed.shot.set,pathScale=read(routed.manifest).transform.scale
    assert.equal(pathSet.wavePath.loop,true)
    assert.equal(pathSet.wavePath.points.length,circle.length)
    assert.ok(Math.abs(pathSet.wavePath.points[0][0]-circle[0][0]*pathScale)<.01)
    assert.equal(pathSet.waveSpeed,Math.round(routed.loops[0].pathLength*pathScale/2))
    const saved=structuredClone(loopInput)
    const rings=await withHeavyJob('test-scene-loop',()=>sceneSet(root,loopInput))
    assert.deepEqual(loopInput,saved)
    const [round,knotted]=read(rings.manifest).measures
    assert.equal(rings.loops.length,2)
    assert.ok(rings.loops.every(r=>!r.nearOverlap))
    const crossing={id:'eight',shape:'sweep',loop:true,radius:.05,path:[[-1,-1,0],[1,1,0],[-1,1,0],[1,-1,0]]}
    const bridge=structuredClone(crossing)
    bridge.id='bridge';bridge.path[0][2]=bridge.path[1][2]=.4
    bridge.at=[3,0,0]
    const crossed=await withHeavyJob('test-ring-contact',()=>sceneSet(root,{
      name:'crossings',count:4096,frames:24,objects:[crossing,bridge]}))
    assert.ok(crossed.loops[0].nearOverlap.distance<1e-5)
    assert.equal(crossed.loops[1].nearOverlap,undefined)
    assert.ok(crossed.diagnostics.some(w=>w.includes('eight: possible overlap')))
    assert.equal(round.rings,n)
    assert.equal(knotted.rings,knot.length*4)
    for(const row of [round,knotted]){
      assert.ok(row.loop&&row.closed&&row.volume>0)
      assert.deepEqual(row.start,row.end)
      assert.equal(row.triangles,2*row.vertices)
      assert.ok(row.seamAxisError<1e-5)
    }
    const area=12*radius**2*Math.sin(Math.PI/12)
    const volume=area*n*2*Math.sin(2*Math.PI/n)
    assert.ok(Math.abs(round.volume-volume)<1e-4)
    assert.ok(Math.abs(round.pathLength-4*n*Math.sin(Math.PI/n))<1e-5)
    assert.ok(Math.abs(round.correctionDegrees)<.001)
    assert.ok(Math.abs(knotted.correctionDegrees)>100)
    assert.equal(rings.shot.light.shoulder,1)
    assert.equal((await compileParticleVideo(path.dirname(root),root,read(rings.direct))).report.frames,24)
    console.log('Closed sweeps OK · volume, periodic smoothing, welded seam',rings.loops)
    console.log('scene_set closed solids, anchors, fit and storage OK')
  }
  console.log('scene_set recipe validation and local file protection OK')
}finally{
  fs.rmSync(root,{recursive:true,force:true})
}
