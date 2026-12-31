import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {cloud} from '../../engine/cloud.js'
import {particles,particleCatalog,inspectPack} from '../../engine/particles.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {readParticles} from '../../engine/particle-pack.js'
const home=fs.mkdtempSync(path.join(os.tmpdir(),'rv-lines-'))
try{
 const base=path.join(home,'study')
 fs.mkdirSync(path.join(base,'assets'),{recursive:true})
 const source={strokes:[
   {part:1,points:[[-100,-200,-100],[100,-200,-100]],repeat:{count:5,step:[0,0,50]},width:0},
   {part:2,ellipse:{center:[0,180],radii:[25,32]},width:0},
   {part:3,points:[[0,110],[20,110],[30,80],[40,70]],cubic:true,width:3,color:'#cc3322'},
   {part:4,points:[[40,70],[90,30],[120,50]],weight:1}
 ]}
 const saved=structuredClone(source)
 const a=await cloud(source,16384),b=await cloud(source,1024)
 assert.deepEqual(b,a.slice(0,b.length))
 assert.deepEqual(source,saved)
 for(let i=0;i<5;i++)assert.deepEqual([...a.slice(i*12,i*12+3)],[0,-200,-100+50*i])
 for(let i=0;i<a.length;i+=12){
   if(a[i+11]===2)assert.ok(Math.abs((a[i]/25)**2+((a[i+1]-180)/32)**2-1)<.0011)
   if(a[i+11]===3)assert.equal(a[i+8],Math.fround(.8))
 }
 const pose={strokes:[{points:[[0,0],[0,10]],weight:1},{points:[[0,0],[10,0]],weight:1}]}
 const first=await cloud(pose,512)
 pose.strokes[0].points[1]=[0,100]
 const next=await cloud(pose,512)
 for(let i=0;i<first.length;i+=12){
   assert.equal(first[i+11],next[i+11])
   if(first[i+11]===1)assert.deepEqual(first.slice(i,i+12),next.slice(i,i+12))
 }
 const {file}=await particles(home,base,{name:'test',count:16384,storage:'exact',source})
 assert.deepEqual(readParticles(path.join(base,file)),a)
 assert.equal(inspectPack(base,file).totalParts,4)
 assert.equal(particleCatalog(home,{kind:'material',query:'line'}).material.line.set.twoSided,1)
 const motion=[{firstPart:3,name:'arm',pivot:[0,110,0],rotate:[0,0,'30*kick']},{firstPart:4,parent:'arm',pivot:[40,70,0],rotate:[0,0,'15*p']}]
 const {data}=await compileParticleVideo(home,base,{video:{size:[256,320],duration:2,music:{timing:{hits:{kick:[.5]}}}},
   shots:[{source, set:{motion}},{from:1,travel:{cut:true},source:file,material:'line',set:{motion}}]})
 for(const act of data.acts){
   assert.equal(act.set.twoSided,1)
   assert.equal(act.camera.tilt,0)
   assert.equal(act.set.motion[1].parent,'arm')
 }
 const auto=await compileParticleVideo(home,base,{direction:'cinema',video:{size:[256,320],duration:2},shots:[{source}]})
 const ink=auto.data.acts[0]
 assert.equal(ink.world,'model')
 assert.equal(ink.marks.shape,'pixel')
 assert.equal(ink.camera.turn,0)
 assert.equal(ink.set.own,1)
 assert.equal(ink.set.turn,undefined)
 // A profile occupies a single sampling stream, even with repeated frames.
 const prism={part:16,points:[[-30,-12],[30,-12],[30,12],[-30,12]],closed:true,
   extrude:{by:[0,0,90],sections:4},width:0,repeat:{count:2,step:[140,0,0]}}
 const construction={strokes:[prism]},original=structuredClone(construction)
 const box=await cloud(construction,8192)
 assert.deepEqual(await cloud(construction,256),box.slice(0,256*12))
 assert.deepEqual(construction,original)
 const corners=new Set(),rings=new Set()
 for(let j=0;j<box.length;j+=12){
   const copy=box[j]>80?1:0,x=box[j]-140*copy,y=box[j+1],z=box[j+2]
   assert.equal(box[j+11],16)
   assert.ok(Math.abs(x)<=30&&Math.abs(y)<=12&&z>=0&&z<=90)
   if(z%30===0){
     assert.ok(Math.abs(x)===30||Math.abs(y)===12)
     rings.add([copy,z].join())
   }else{
     assert.ok(Math.abs(x)===30&&Math.abs(y)===12)
     corners.add([copy,x,y].join())
   }
 }
 assert.equal(corners.size,8)
 assert.equal(rings.size,8)
 const pack=await particles(home,base,{name:'prism',source:construction,count:8192,storage:'exact'})
 assert.deepEqual(readParticles(path.join(base,pack.file)),box)
 assert.equal(inspectPack(base,pack.file).totalParts,1)

 // Independent projection on a tilted axis. The helical ribs connect
 // corresponding endpoints through a 270 degree turn and half-scale taper.
 let deviation=0,interior=0
 for(const sign of [-1,1]){
   const line={points:[[-22,-20,3],[58,-20,3]],width:0,extrude:{by:[0,60,80],twist:270*sign,scale:.5}}
   const helix=await cloud({strokes:[line]},8192)
   for(let j=0;j<helix.length;j+=12){
     const x=helix[j]-18,y=helix[j+1]+20,z=helix[j+2]-3,t=(.6*y+.8*z)/100
     if(t<1e-6||t>1-1e-6)continue
     const h=.8*y-.6*z,a=sign*t*Math.PI*1.5,r=40*(1-.5*t)
     const u=r*Math.cos(a),v=r*Math.sin(a)
     deviation=Math.max(deviation,Math.min(Math.hypot(x-u,h-v),Math.hypot(x+u,h+v)))
     interior++
   }
 }
 assert.ok(interior>8192&&deviation<.1)
 const ring={ellipse:{center:[0,0],radii:[80,60]},width:0}
 const slices=await cloud({strokes:[{...ring,extrude:{by:[0,0,-80],sections:5,ribs:0}}]},1024)
 assert.deepEqual(new Set(slices.filter((_,i)=>i%12===2)),new Set([0,-20,-40,-60,-80]))
 const cone=await cloud({strokes:[{...ring,extrude:{by:[0,0,100],scale:0}}]},4096)
 const tips=new Set()
 for(let j=0;j<cone.length;j+=12){
   const k=1-cone[j+2]/100
   if(k>.01&&k<.99)tips.add([Math.round(cone[j]/k),Math.round(cone[j+1]/k)].join())
 }
 assert.equal(tips.size,8)
 const charm={points:[[0,0],[-18,40],[18,40],[0,70]],cubic:true,extrude:{by:[0,0,12],ribs:5}}
 const held=await particles(home,base,{name:'charm',count:4096,storage:'compact',
   source:{figure:{},held:{near:[charm]}},set:{motion:{kind:'walk',phase:0,reach:{near:{offset:[.23,.09],roll:'30*kick'}}}}})
 assert.equal(held.partsByName.nearGrip,12)
 await compileParticleVideo(home,base,{video:{duration:2,size:[256,320],music:{timing:{hits:{kick:[1]}}}},shots:[held.shot]})
 const by=[0,0,40]
 for(const extrude of [null,{}, {by:[0,0]}, {by:[0,0,0]}, {by:[0,0,Infinity]}, {by,sections:1},{by,sections:65},
   {by,ribs:2.5},{by,ribs:513},{by,scale:-.1},{by,twist:1500},{by,foo:1},{by,ribs:512,twist:1440},
   {by:[0,0,901]},{by,scale:16}]){
   await assert.rejects(cloud({strokes:[{...ring,extrude}]},128),/strokes:/)
 }
 await assert.rejects(cloud({strokes:[{...ring,extrude:{by},repeat:{count:2,step:[0,0,890]}}]},128),/±900/)
 console.log('Extrusion OK · 8 corners, 8 rings, oblique helical ribs, cone, compact held object',{interior,deviation})
 const points=[[0,0],[1,1]]
 for(const stroke of [{points,cubic:true},{points,repeat:{count:3,step:[700,0]}},{points,width:-1},{ellipse:{center:[1,1],radii:[20,0]}},{points:[[1,1],[1,1]]},{points,part:.5},{points,typo:1}])
   await assert.rejects(cloud({strokes:[stroke]},100),/strokes:/)
 console.log('Strokes OK · XYZ, repeat, ellipse, cubic, weighted poses, prefixes, exact RVP, catalog, inline + articulated shots')
}finally{fs.rmSync(home,{recursive:true,force:true})}
