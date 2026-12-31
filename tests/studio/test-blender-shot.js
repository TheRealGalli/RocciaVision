import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {blenderShot,shapeValues} from '../../engine/blender-shot.js'
import {registerBlenderShot} from '../../mcp/blender-shot.js'

// Triangle moving +2 in X over a second. A shape key raises its tip.
function fixture(uri){
 const bin=Buffer.from(new Float32Array([-1,0,0,1,0,0,0,1,0, 0,0,0,0,0,0,0,1,0,
    0,1, 0,0,0,2,0,0]).buffer)
 const json={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
  meshes:[{extras:{targetNames:['OpenJaw']},weights:[0],primitives:[{attributes:{POSITION:0},targets:[{POSITION:1}]}]}],
  animations:[{name:'Slide',channels:[{sampler:0,target:{node:0,path:'translation'}}],samplers:[{input:2,output:3}]}],
  buffers:[{byteLength:bin.length,uri}],
  bufferViews:[[0,36],[36,36],[72,8],[80,24]].map(([byteOffset,byteLength])=>({buffer:0,byteOffset,byteLength})),
  accessors:[[3,'VEC3',[-1,0,0],[1,1,0]],[3,'VEC3',[0,0,0],[0,1,0]],[2,'SCALAR',[0],[1]],[2,'VEC3',[0,0,0],[2,0,0]]]
   .map(([count,type,min,max],bufferView)=>({bufferView,componentType:5126,count,type,min,max}))}
 const data=JSON.stringify(json),body=Buffer.from(data.padEnd(Math.ceil(data.length/4)*4))
 const u32=n=>Buffer.from(new Uint32Array([n]).buffer)
 return Buffer.concat([Buffer.from('glTF'),u32(2),u32(28+body.length+bin.length),u32(body.length),Buffer.from('JSON'),body,u32(bin.length),Buffer.from('BIN\0'),bin])
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'vision-test-shot-'))
try{
 for(const d of ['assets','out'])fs.mkdirSync(path.join(root,d))
 const file='assets/character.glb',curves='assets/take.face-curves.json'
 fs.writeFileSync(path.join(root,file),fixture())
 fs.writeFileSync(path.join(root,curves),JSON.stringify({format:'roccia-face-curves-1',fps:2,channels:['jawOpen'],rows:[[0],[1],[0],[0.123456]]}))
 const shot={file,mode:'package',name:'test',time:.25,curves,aliases:{jawOpen:'OpenJaw'},width:64,height:80,samples:1}
 let tool
 registerBlenderShot((...args)=>{tool=args},{proj:{},s:()=>({}),n:()=>({}),txt:x=>x,P:{dir:()=>root}})
 assert.equal(tool[0],'blender_shot')
 const [result]=await tool[5]({...shot,project:'studio'})
 assert.deepEqual(fs.readdirSync(result.folder).sort(),[...result.files].sort())
 assert.equal(result.uploaded,false)
 assert.equal(result.shot.shapes.OpenJaw,.5)
 assert.equal(shapeValues(root,shot,.25).OpenJaw,.5)
 assert.deepEqual(shapeValues(root,{},.25),{})
 assert.match(result.command,/^cd \/project\/test && blender /)
 assert.equal(fs.readFileSync(path.join(result.folder,'shot.json'),'utf8').includes(root),false)
 assert.deepEqual(fs.readFileSync(path.join(result.folder,'model.glb')),fixture())
 const seq=await blenderShot(root,{...shot,name:'sequence',fps:4,frames:3})
 assert.match(seq.command,/-- frame gpu$/)
 assert.match(seq.sequenceCommand,/-- sequence gpu$/)
 assert.equal(seq.sequence.duration,.75)
 assert.equal(seq.shot.frames,3)
 const cfg=fs.readFileSync(path.join(seq.folder,'shot.json'),'utf8')
 assert.equal(cfg.includes(root),false)
 assert.equal(cfg.includes('0.123456'),false)
 assert.deepEqual(JSON.parse(cfg).track.rows,[[1],[.5]])
 for(const frames of [0,241,1.5]){
   await assert.rejects(blenderShot(root,{...shot,frames}),/integer/)
 }
 await assert.rejects(blenderShot(root,{...shot,frames:2,mode:'frame'}),/integer/)
 await assert.rejects(blenderShot(root,{...shot,frames:5,fps:2}),/beyond/)
 await assert.rejects(blenderShot(root,shot),/already exists/)
 await assert.rejects(blenderShot(root,{...shot,time:2}),/beyond/)
 await assert.rejects(blenderShot(root,{...shot,name:'../out'}),/fresh name/)
 await assert.rejects(blenderShot(root,{...shot,file:'assets/../file.glb'}),/local project file/)
 await assert.rejects(blenderShot(root,{...shot,fps:0}),/integer/)
 fs.writeFileSync(path.join(root,'assets/linked.glb'),fixture('../file.bin'))
 await assert.rejects(blenderShot(root,{...shot,file:'assets/linked.glb'}),/self-contained/)
 if(process.platform!=='win32'){
   fs.symlinkSync(path.join(root,file),path.join(root,'assets/symlink.glb'))
   await assert.rejects(blenderShot(root,{...shot,file:'assets/symlink.glb'}),/linked/)
 }
 if(process.env.ROCCIA_TEST_BLENDER==='1'){
   const part=await blenderShot(root,{...shot,mode:'frame',name:'local'})
   assert.equal(part.report.backend,'CPU')
   assert.equal(part.report.frame,7.5)
   assert.deepEqual(part.report.matched,['OpenJaw'])
   assert.ok(Math.abs(part.report.bounds[1][0]-1.5)<.001,'glTF translation')
   assert.ok(Math.abs(part.report.bounds[1][2]-1.5)<.001,'shape key interpolation')
   assert.equal(fs.readFileSync(path.join(root,part.file)).toString('ascii',1,4),'PNG')
   const app=path.join(os.homedir(),'Applications/Blender.app/Contents/MacOS/Blender')
   const exe=process.env.ROCCIA_BLENDER||(fs.existsSync(app)?app:'blender')
   const run=mode=>{
     const log=execFileSync(exe,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1','--python','shot.py','--',mode,'cpu'],{cwd:seq.folder,stdio:'pipe',timeout:90000,encoding:'utf8'})
     return JSON.parse(log.split('\n').find(line=>line.startsWith('RVSHOT ')).slice(7))
   }
   const first=run('frame')
   assert.equal(first.rendered,1)
   assert.throws(()=>run('frame'))
   const all=run('sequence')
   assert.equal(all.rendered,3)
   assert.deepEqual(all.camera,first.camera)
   assert.deepEqual(all.bounds,first.bounds)
   assert.ok(Math.abs(all.bounds[1][0]-2.5)<.001,'last translated pose in shot bounds')
   assert.ok(Math.abs(all.bounds[1][2]-2)<.001,'midpoint shape peak in shot bounds')
   assert.throws(()=>run('sequence'))
   async function place(file){
     const img=await loadImage(path.join(seq.folder,file))
     const ctx=createCanvas(64,80).getContext('2d')
     ctx.drawImage(img,0,0)
     const pixels=ctx.getImageData(0,0,64,80).data
     let x=0,count=0,top=80
     for(let i=0;i<64*80;i++)if(pixels[i*4+3]>127){
       x+=i%64
       count++
       top=Math.min(top,Math.floor(i/64))
     }
     assert.ok(count>0&&count<64*80,'transparent PNG')
     return [x/count,top]
   }
   const [a,b,c]=await Promise.all(['0001','0002','0003'].map(n=>place('frames/'+n+'.png')))
   assert.deepEqual(a,await place('frame.png'))
   assert.ok(a[0]<b[0]&&b[0]<c[0],'mesh moves in a fixed frame')
   assert.ok(b[1]<a[1]&&b[1]<c[1],'shape rises and falls')
 }
 console.log('blender_shot OK'+(process.env.ROCCIA_TEST_BLENDER==='1'?' + Blender poses, frame and portable replay':' (offline package)'))
}finally{fs.rmSync(root,{recursive:true,force:true})}
