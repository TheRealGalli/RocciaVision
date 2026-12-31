import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {macroRows} from '../fixtures/macro.js'
import {macroCamera} from '../../engine/core/macro.js'
import {compileParticleVideo} from '../../engine/particle-video.js'
import {writeParticleRows,readParticles} from '../../engine/particle-pack.js'
import {probeParticlePack} from '../../engine/particle-probes.js'
import {inspectPack,particleCatalog} from '../../engine/particles.js'
import {contactWetAmount} from '../../engine/core/contact-wet.js'
import {openVideo,chip,closeChip} from '../../engine/video.js'
import {withHeavyJob} from '../../engine/heavy.js'

const base=fs.mkdtempSync(path.join(os.tmpdir(),'rv-measured-'))
const source='assets/gauge.rvp',rows=macroRows()
const metrics={metresPerUnit:.00002,widthMetres:.006,distanceMetres:.01}
const macro={...metrics,index:7,part:2}
const joint={firstPart:2,pivot:[480,0,25],rotate:[0,0,'60*p']}
const shot={source,macro,set:{motion:[joint]}}
const close=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<tol,a+' vs '+b)
const compile=(shots,video={},direction='manual')=>compileParticleVideo(base,base,{
  shots,direction,video:{size:[360,640],duration:shots.length,staticGrain:true,...video}})
const scales=[{scale:.5},{scale:1},{scale:2},{size:450},{size:1800},{size:450,scale:2}]
const sequence=scales.map((set,from)=>({...shot,from,set:{...shot.set,...set}}))
const snapshot=structuredClone(sequence)
const file=storage=>'assets/gauge'+(storage==='raw'?'':'-'+storage)+'.rvp'

async function formats(){
 for(const storage of ['raw','exact','compact']){
   const source=file(storage),resolved=path.join(base,source)
   writeParticleRows(base,source,rows,{storage})
   const data=readParticles(resolved)
   const {point,boundsMetres,parts}=inspectPack(base,source,{index:7,metresPerUnit:.00002,limit:1})
   assert.equal(point.part,2)
   assert.equal(parts[0].id,1)
   close(boundsMetres.size[0],.02,1e-6)
   close(point.positionMetres[0],.0052,1e-6)
   const ids=[0,3,7,4095,4096,8191,8192,32767,32768]
   const probes=probeParticlePack(resolved,32,ids,true,[{firstPart:1,lastPart:2},{firstPart:2}])
   assert.equal(probes.first.get(1),0)
   assert.equal(probes.first.get(2),3)
   assert(!probes.samples.has(32768))
   for(const i of ids.slice(0,-1))assert.deepEqual(probes.samples.get(i).position,[...data.subarray(12*i,12*i+3)])
   assert.deepEqual(probes.samples.get(0).position,probes.samples.get(3).position)
   let max=0,inner=Infinity,outer=0,zMin=Infinity,zMax=-Infinity
   for(let k=0;k<data.length;k+=12){
     assert.equal(data[k+11],rows[k+11])
     max=Math.max(max,Math.hypot(data[k]-rows[k],data[k+1]-rows[k+1],data[k+2]-rows[k+2])*20)
     if(data[k+11]===1){
       const r=Math.hypot(data[k],data[k+1])
       inner=Math.min(r,inner);outer=Math.max(r,outer)
     }else{
       zMin=Math.min(zMin,data[k+2]);zMax=Math.max(zMax,data[k+2])
     }
   }
   if(storage!=='compact')assert.deepEqual(data,rows)
   assert(max<.5)
   close(inner*.04,18.8,.001)
   close((outer-inner)*.02,.6,.001)
   close((zMax-zMin)*.02,.2,.001)
   // Count full RVP reads independently of the size of the decoder blocks.
   let bytes=0
   const fds=new Set(),{openSync,readSync,closeSync}=fs
   fs.openSync=function(f,...args){const fd=openSync(f,...args);if(f===resolved)fds.add(fd);return fd}
   fs.readSync=function(fd,...args){const n=readSync(fd,...args);if(fds.has(fd))bytes+=n;return n}
   fs.closeSync=function(fd){fds.delete(fd);return closeSync(fd)}
   let result
   try{result=await compile(sequence.map(s=>({...s,source})),{},'cinema')}
   finally{Object.assign(fs,{openSync,readSync,closeSync})}
   assert.equal(bytes,fs.statSync(resolved).size)
   assert.equal(result.report.modelBytes,rows.byteLength+16)
   for(const [i,t] of result.report.timeline.entries()){
     assert.equal(t.macro.storage,storage)
     assert.equal(t.macro.completeSampling,true)
     assert.deepEqual(t.macro.position,point.position)
     close(t.macro.pixelsPerMillimetre,60)
     close(t.macro.sceneDistance,[250,500,1000,250,1000,500][i])
     if(i)assert(t.transition.cut)
   }
   console.log({storage,bytes,maxMicrometres:max,boreMm:inner*.04,wallMm:(outer-inner)*.02,armMm:(zMax-zMin)*.02})
 }
}

function fragmentedCatalog(){
 // 4,097 distinct IDs cross the streaming inspector's small-model threshold.
 // Exercise high unsigned bits, repeated IDs and the last row of the next block.
 const samples=rows.slice(0,8194*12)
 for(let i=0;i<8194;i++)samples[12*i+11]=0xffffff-(i%4097)
 const last=0xffffff,opts={index:8193,offset:4094,limit:8,metresPerUnit:.00002}
 for(const storage of ['raw','exact','compact']){
   const file='assets/fragment-'+storage+'.rvp'
   writeParticleRows(base,file,samples,{storage})
   const page=inspectPack(base,file,opts)
   assert.equal(page.totalParts,4097)
   assert.equal(page.point.part,last-4096)
   assert.equal(page.more,0)
   assert.deepEqual(page.parts.map(x=>[x.id,x.count]),[[last-2,2],[last-1,2],[last,2]])
   assert.deepEqual(inspectPack(base,file,{offset:4097}).parts,[])
 }
 // Substitute a valid pack with identical IDs and size but a different point
 // for the second read. The page and the point must refer to the same file.
 samples[0]++
 const file='assets/fragment-raw.rvp',other='assets/fragment-other.rvp'
 writeParticleRows(base,other,samples)
 const {openSync}=fs
 let reads=0
 fs.openSync=function(f,...args){
   if(f===path.join(base,file)&&++reads===2)f=path.join(base,other)
   return openSync(f,...args)
 }
 try{assert.throws(()=>inspectPack(base,file,opts),/changed while inspecting/)}
 finally{fs.openSync=openSync}
}

function measurement(){
 const scan=(recognize,s='raw',m=.00002)=>inspectPack(base,file(s),{recognize,metresPerUnit:m,limit:1}).recognition
 const raw=scan(true)
 assert(raw.complete)
 assert.equal(raw.parts.length,2)
 const [body,arm]=raw.parts
 assert.equal(body.sampled,8192)
 assert.equal(body.count,24576)
 close(body.metres.bore,.0188,1e-8)
 close(body.metres.wall,.0006,1e-8)
 close(arm.metres.size[2],.0002,1e-8)
 assert.equal(arm.proposal.box.axes.length,3)
 assert.deepEqual(scan({ids:[2,1]},'exact').parts,raw.parts)
 assert.deepEqual(scan({ids:[9]}).fitParts,[])
 assert.equal(scan({ids:[1],maxError:1e-8}).parts[0].status,'uncertain')
 // Mutating a public response or tightening a tolerance must not alter a
 // subsequent fit. Recompute all metric fields at the requested scale.
 body.proposal.anchor[0]=10
 const repeat=scan({ids:[1]},'raw',.00001)
 assert(repeat.complete)
 close(repeat.parts[0].metres.bore,.0094,1e-8)
 close(repeat.fitParts[0].anchor[0],0,1e-4)
 const grid=scan({orthogonalGrid:1},'compact')
 assert(grid.complete&&grid.parts.every(p=>p.unconstrained))
 assert.equal(grid.fitParts[0].cylinder.innerRadius,470)
 assert.deepEqual(grid.fitParts[1].box.halfSize,[110,9,5])
 assert(!scan({ids:[2],maxError:.001},'compact').complete)
 const edited={id:1,anchor:[0,0,0],cylinder:{radius:500,innerRadius:470,halfHeight:25}}
 const manual=scan({ids:[1],manual:[edited]})
 assert.equal(manual.parts[0].status,'manual')
 assert.equal(manual.fitParts[0].cylinder.innerRadius,470)
 // A second independent cylinder has a small lateral offset. Constrain
 // direction alone, and withhold the pair if its axes are incompatible.
 const pair=rows.slice()
 for(let j=0;j<pair.length;j+=48){
   const n=j/48,sourceRow=n+Math.floor(n/3)
   for(let k=0;k<12;k++)pair[j+36+k]=rows[sourceRow*12+k]
   pair[j+36]+=.4
   pair[j+47]=2
 }
 const cylinders='assets/pair.rvp',constraint={parallel:[1,2]}
 writeParticleRows(base,cylinders,pair,{storage:'compact'})
 const fitted=inspectPack(base,cylinders,{recognize:constraint}).recognition
 assert(fitted.complete,JSON.stringify(fitted.parts))
 assert.deepEqual(fitted.fitParts[0].cylinder.axis,fitted.fitParts[1].cylinder.axis)
 close(fitted.fitParts[1].anchor[0]-fitted.fitParts[0].anchor[0],.4,.001)
 for(let j=36;j<pair.length;j+=48){
   const x=pair[j]
   pair[j]=-pair[j+2]
   pair[j+2]=x
 }
 writeParticleRows(base,'assets/crossed.rvp',pair)
 const crossed=inspectPack(base,'assets/crossed.rvp',{recognize:constraint}).recognition
 assert(!crossed.complete&&crossed.fitParts.length===0)
 assert(crossed.parts.every(p=>p.issues.some(s=>s.includes('parallel'))))
 const invalid=[{manual:[{...edited,anchor:[1e250,0,0]}]},{parallel:[1,1]},{parallel:[1,2],orthogonalGrid:1},{ids:[]},{ids:[1,1]},{ids:[-1]},{maxError:0},{orthogonalGrid:0},{manual:[{...edited,id:9}]},
   {manual:[{...edited,box:{halfSize:[1,1,1]}}]},{manual:[{...edited,cylinder:{...edited.cylinder,innerRadius:500}}]},
   {manual:[{id:2,anchor:[1,2,3],box:{halfSize:[1,2,3],axes:[[1,0,0],[0,0,1],[0,1,0]]}}]}]
 for(const q of invalid)assert.throws(()=>scan(q),/recognize/)
 // A second pass must reject a replacement, even when it has identical size.
 const alias='assets/offset.rvp',changed=rows.slice()
 for(let j=0;j<changed.length;j+=12)changed[j]+=9
 writeParticleRows(base,alias,changed)
 const {openSync}=fs
 let reads=0
 fs.openSync=function(f,...args){
   if(f===path.join(base,alias)&&++reads===2)f=path.join(base,source)
   return openSync(f,...args)
 }
 try{assert.throws(()=>inspectPack(base,alias,{recognize:true}),/changed while verifying/)}
 finally{fs.openSync=openSync}
 const shifted=inspectPack(base,alias,{recognize:true}).recognition
 close(shifted.fitParts[0].anchor[0],9,1e-4)
}

async function deposits(){
 const hit={type:'actor',target:1,part:2,local:[370,0,35],localNormal:[0,0,1]}
 const options={target:1,metresPerUnit:.00002,radiusMetres:.00072,depthMetres:.00032,halfLife:.4,attack:.05}
 const run=(hit,extra={})=>particleCatalog(base,{contact:{hit,...options,...extra}})
 for(const event of [{type:'clear'},{type:'solid'},{...hit,target:2}])assert.deepEqual(run(event).set,{})
 assert.throws(()=>run({...hit,local:null},{from:.2}),/local/)
 assert.throws(()=>run({...hit,fraction:1.1},{hz:120,tick:30}),/fraction/)
 const c=run({...hit,fraction:.5,time:1/240},{hz:120,tick:30}).set.contactWet
 close(c.from,29.5/120)
 close(run({...hit,type:'hit',tick:30,time:1/240},{hz:120}).set.contactWet.from,c.from)
 close(run(hit,{from:.25}).set.contactWet.from,.25)
 close(c.radius,36)
 close(c.depth,16)
 const amount=(t,n=hit.localNormal,p=2)=>contactWetAmount(c,hit.local,n,p,c.from+t)
 close(amount(-.01),0)
 close(amount(0),0)
 close(amount(.05),1)
 close(amount(.45),.5)
 close(amount(.05,[0,0,-1]),0)
 close(amount(.05,hit.localNormal,1),0)
 const coat={...shot,set:{...shot.set,contactWet:c}}
 await compile([coat,{...coat,from:1}])
 await assert.rejects(compile([{...coat,set:{...coat.set,wetSource:{}}}]),/contactWet/)
}

async function checks(){
 assert.deepEqual(sequence,snapshot)
 const exact=inspectPack(base,source)
 assert(!('metresPerUnit' in exact||'point' in exact))
 assert.throws(()=>inspectPack(base,source,{metresPerUnit:0}),/metresPerUnit/)
 assert.throws(()=>inspectPack(base,source,{index:32768}),/index/)
 const {data,report}=await compile([shot],{size:[639,360]})
 assert.equal(data.shutter,0)
 assert.equal(data.pointOrder,'balanced')
 close(report.timeline[0].macro.lens,3200)
 close(report.timeline[0].macro.pixelsPerMillimetre,640/6)
 const original=await compile([{source,effect:'still'}])
 assert.equal(original.data.shutter,undefined)
 assert.equal(original.data.pointOrder,undefined)
 assert(!('macro' in original.report.timeline[0]))
 const mixed=await compile([{source}, {...shot,from:1},{source,from:2}])
 assert(mixed.report.timeline.slice(1).every(t=>t.transition.cut))
 assert(mixed.report.warnings.some(w=>w.includes('sampling')))
 assert(mixed.report.warnings.some(w=>w.includes('shutter')))
 const prefix=await compile([{...shot,count:100,macro:{...macro,index:99}}])
 assert.equal(prefix.report.timeline[0].macro.count,100)
 for(const mod of [{index:3,part:1},{part:undefined},{index:undefined},{index:32768},{index:-1},{part:.2},
   {widthMetres:0},{metresPerUnit:Infinity},{widthMetres:1e-20},{distanceMetres:.0002},{unknown:1}]){
   await assert.rejects(compile([{...shot,macro:{...macro,...mod}}]),/macro/)
 }
 for(const mod of [{macro:null},{count:100,macro:{...macro,index:103}},{camera:'dolly'},{motion:{target:[0,0,0]}},
   {set:{wave:1}},{set:{scale:'p'}},{set:{dust:.1}},{set:{scale:0}},{set:{scene:source}},{effect:'resonance'},
   {bindings:[{signal:'kick',target:'camera.distance'}]}])await assert.rejects(compile([{...shot,...mod}]),/macro/)
 await assert.rejects(compile([shot,{source,from:1,travel:{seconds:.2}}]),/cut/)
 await assert.rejects(compile([shot],{},'sigillo'),/macro/)
 // A late joint seen only by a longer prefix must still warn in a preview.
 const late=rows.slice(0,12*512)
 late[12*100+11]=9
 writeParticleRows(base,'assets/late.rvp',late)
 const jointShot={source:'assets/late.rvp',set:{motion:[{firstPart:8,lastPart:10}]}}
 const ranges=await compile([{...jointShot,count:100},{...jointShot,count:101,from:1,travel:{cut:true}}])
 const warnings=ranges.report.warnings.filter(w=>w.includes('motion range'))
 assert.equal(warnings.length,1);assert.match(warnings[0],/Shot 0/)
}

const tight=x=>({source,macro:{...metrics,index:0,part:1,widthMetres:.00002},motion:{turn:20},set:{scale:.04,x}})

async function gpu(){
 const {errors}=await chip()
 const head={...shot,macro:{...metrics,widthMetres:.026,distanceMetres:.05}}
 const nested={...shot,macro:{...macro,metresPerUnit:.00004},motion:{turn:[-27,39],tilt:13,roll:30},
   set:{turn:90,scale:2,x:12,y:-19,z:40,motion:[{...joint,parent:'body'},{name:'body',firstPart:1,shift:[10,5,0]}]}}
 const list=[...sequence,head,nested,{...shot,source:file('exact')},{...shot,source:file('compact')},
    {...shot,macro:{...macro,index:3}},{source,effect:'still',camera:'locked'}].map((s,from)=>({...s,from}))
 list.push({...tight(0),from:12},{...tight(10000),from:13})
 for(const x of [0,10000]){
   const layers=[1,-1].map(sign=>({source,share:.2,set:{
     count:100,worldLight:1,scale:.01,size:3600,x:x+sign/128,y:sign/64}}))
   list.push({...tight(x),from:list.length,layers})
 }
 list.push({...tight(10000),from:16,environment:'planet',ambient:{x:10240,y:-60,z:-4096,size:150}})
 const {data,report}=await compile(list,{pointOrder:'balanced',shutter:0},'cinema')
 assert.deepEqual(report.timeline[7].macro.projectionOrigin,[12,-19,40])
 assert.deepEqual(report.timeline[13].macro.projectionOrigin,[10000,0,0])
 const multi=report.timeline[15].macro
 assert.deepEqual(multi.projectionOrigin,[10000,0,0])
 close(multi.absoluteTranslationStepPixels,8.7890625)
 assert.equal(multi.translationStepPixels,0)
 const stage=await openVideo(JSON.parse(JSON.stringify(data)),base)
 try{
   const frame=async t=>Buffer.from(await stage.pixels(t))
   const first=await frame(.5)
   assert(first.some((v,i)=>i%4!==3&&v>32))
   for(const t of [5.5,2.5,4.5,1.5,3.5,8.5,.5])assert(first.equals(await frame(t)),'pixel drift at '+t)
   assert(!first.equals(await frame(.9)))
   const ring=await frame(6.5)
   let rim=0
   for(let i=0;i<ring.length;i+=4){
     const x=i/4%360-180,y=Math.floor(i/4/360)-320
     const d=Math.hypot(x,y),value=Math.max(ring[i],ring[i+1],ring[i+2])
     if(d<58)assert(value<6,'filled bore')
     if(d>128&&d<142&&value>20)rim++
   }
   assert(rim>1000,'missing ring')
   let worst=0
   for(const i of [0,1,2,3,4,5,7,8,9,10])for(let n=0;n<60;n++){
     const t=n/60,p=stage.sheet(i+t),angle=t*Math.PI/3
     assert.equal(p[1][2],1);assert.equal(p[5][3],0)
     const [a,b,z]=data.acts[i].macro.position
     const x=480+(a-480)*Math.cos(angle)-b*Math.sin(angle)
     const y=(a-480)*Math.sin(angle)+b*Math.cos(angle)
     const scale=[.5,1,2,.5,2,1,1,2,1,1,1][i]
     const q=i===7?[2*z,2*(y+5),-2*(x+10)]:[scale*x,scale*y,scale*z]
     if(i===7){
       // The runtime marker stays in absolute scene space even though the
       // isolated GPU projection discards the common offset.
       const world=macroCamera(stage.acts[i].macro,p)
       const position=[world.x,world.y,world.z]
       for(const [k,d] of [12,-19,40].entries())close(position[k],q[k]+d,.0002)
       assert.deepEqual(p[36].slice(0,3),[0,0,0])
     }
     const diff=q.map((v,k)=>v-Math.fround(p[2][k]))
     const dot=row=>diff.reduce((s,v,k)=>s+v*Math.fround(p[row][k]),0)
     const px=Math.hypot(dot(3),dot(4))*p[2][3]/dot(5)
     worst=Math.max(worst,px)
     close(dot(5),i===7?500:scale*500,.0002)
     close(p[2][3]/dot(5)*scale/(i===7?.04:.02),60,.0001)
   }
   assert(worst<.001)
   const centered=await frame(12.5)
   assert(centered.some((v,i)=>i%4!==3&&v>32))
   assert(centered.equals(await frame(13.5)),'float32 translation drift')
   // Incoming layer slots carry relative offsets without changing world
   // inputs. The primary and both world-lit neighbours must co-translate.
   const p=stage.sheet(15.5)
   assert.equal(p[1][2],2)
   close(p[2][0]-p[29][0],10000)
   for(let j=0;j<3;j++){
     const off=[0,1/128,-1/128][j]
     close(p[36+10*j][0],10000+off)
     close(p[66+10*j][0],off)
   }
   const triple=await frame(14.5)
   assert(triple.some((v,i)=>i%4!==3&&v>32))
   assert(triple.equals(await frame(15.5)),'layered translation drift')
   const lens=stage.sheet(16.5)
   assert(lens[15][3]>.5)
   assert.deepEqual(lens[12].slice(0,3),[10240,-60,-4096])
   assert.deepEqual(lens[30].slice(0,3),[240,-60,-4096])
   const normal=stage.sheet(11.5)
   assert.equal(normal[1][2],0);assert.equal(normal[5][3],1)
   console.log({projectedSamples:600,maxCenterPixels:worst,identicalScaleFrames:6,translatedMicroscope:true,translatedLayers:3,litRimPixels:rim})
   assert.deepEqual(errors,[])
 }finally{await stage.free()}
 const changed=structuredClone(data)
 changed.acts[1].macro.position[0]++
 await assert.rejects(openVideo(changed,base),/point changed/)
}
try{
 await formats()
 fragmentedCatalog()
 measurement()
 await deposits()
 await checks()
 if(process.argv.includes('--gpu'))await withHeavyJob('Vision measured camera',gpu,{timeoutMs:300000})
 console.log('OK native RVP measured framing')
}finally{
 closeChip()
 fs.rmSync(base,{recursive:true,force:true})
}
