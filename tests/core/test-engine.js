// the one engine: backgrounds, marks, ink, pictures, words, live.  node tests/core/test-engine.js
import assert from'node:assert';import fs from'node:fs';import os from'node:os';import path from'node:path';import{createCanvas}from'@napi-rs/canvas'
const base=fs.mkdtempSync(path.join(os.tmpdir(),'visions-engine-')),W=320,H=400;let ok=0,ko=0;const T=async(n,f)=>{const t=Date.now();try{await f();ok++;console.log('✓',n,Date.now()-t+'ms')}catch(e){ko++;console.log('✗',n,'\n ',e.message.slice(0,900))}}
const{openVideo,closeChip,sourceOf}=await import('../../engine/video.js'),{backgrounds}=await import('../../engine/core/backgrounds.js'),{SHAPES}=await import('../../engine/core/glyphs.js')
fs.mkdirSync(path.join(base,'assets'));{const c=createCanvas(W,H),g=c.getContext('2d');for(let i=0;i<40;i++){g.fillStyle=`hsl(${i*37} 70% ${20+i}%)`;g.fillRect((i*83)%W,(i*131)%H,90,70)}fs.writeFileSync(path.join(base,'assets/a.png'),c.toBuffer('image/png'));const l=createCanvas(W,H),q=l.getContext('2d');q.fillStyle='#e02040';q.fillRect(100,100,80,80);fs.writeFileSync(path.join(base,'assets/logo.png'),l.toBuffer('image/png'))}
const small={size:[W,H],duration:3},open=d=>openVideo({...small,...d},base),px=(b,x,y)=>[...b.slice((y*W+x)*4,(y*W+x)*4+3)],near=(a,b,q=3)=>a.every((v,i)=>Math.abs(v-b[i])<=q),mean=b=>{let s=0;for(let i=0;i<b.length;i++)if(i%4<3)s+=b[i];return s/b.length*4/3},spread=b=>{const m=mean(b);let s=0;for(let i=0;i<b.length;i++)if(i%4<3)s+=Math.abs(b[i]-m);return s/b.length*4/3},fails=(d,re)=>assert.rejects(open(d),e=>re.test(e.message)||assert.fail(e.message))
await T('2D ink: shape keys, alpha fade, cuts, seek and malformed paths',async()=>{
 const {default:ink,sampleInk}=await import('../../engine/sources/ink.js')
 const camera=[[0,160,200,320,0,0],[2,80,200,160,0,1]]
 const path1={d:'M10 10 L80 10 L80 110 L10 110 Z',to:'M90 10 L160 10 L160 110 L90 110 Z',fill:'#ffffff'}
 const drawing={format:'vision-ink-1',camera,layers:[{pose:[[0,0,0,0,0],[1,0,0,0,1]],fade:[0,20,0,80],paths:[path1]}]}
 const v=await ink.open({ink:drawing},{W,H,base})
 const a=await v.frame(0),b=await v.frame(1),alpha=(p,x,y)=>p[(y*W+x)*4+3]
 assert.equal(alpha(a,50,90),255)
 assert.equal(alpha(b,50,90),0)
 assert.equal(alpha(b,120,90),255)
 assert(Math.abs(alpha(a,50,50)-128)<5)
 assert.deepEqual(a,await v.frame(0))
 assert.equal(sampleInk(camera,1.9,true)[3],320)
 assert.equal(sampleInk(camera,2,true)[3],160)
 await v.close()
 await assert.rejects(ink.check({ink:'../file.ink.json'},{base}),/assets/)
 path1.to='M1 1'
 await assert.rejects(ink.check({ink:drawing},{base}),/matching/)
})
await T('2D cut list: independent repeats and frame exact timing',async()=>{
 const {assembleDrawings}=await import('../../engine/shot-list.js')
 const library={a:{world:'photo',set:{u:1}}}
 const {acts,duration}=assembleDrawings(library,[{shot:'a',frames:6},{shot:'a',frames:24,settings:{u:3}}],30)
 assert.equal(duration,1);assert.equal(acts[1].from,.2);assert.equal(acts[1].set.u,3);assert.equal(acts[0].set.u,1)
 assert.throws(()=>assembleDrawings(library,[{shot:'b',frames:4}],30))
})
await T('64 controls on each side of a transition remain independent',async()=>{
 const set=Object.fromEntries(Array.from({length:64},(_,i)=>['k'+i,0]))
 const worlds={extended:{depthLight:true,set,wgsl:'fn w_extended(i:u32,P:u32)->R{var o:R;o.c=vec3f($k23,$k24,$k63);o.h=1.;o.o=1.;return o;}'}}
 const act=n=>({world:[0,1,2].map(j=>({name:'extended',set:{k23:n+j,k24:n+j+10,k63:n+j+20}}))})
 const scene={worlds,acts:[act(1),{...act(4),from:1.5,travel:{seconds:.8}}]}
 const v=await open(scene)
 try{
   const a=v.sheet(1.48)
   for(let j=0;j<6;j++)assert.deepEqual([a[43+j*10][3],a[116+j*10][0],a[125+j*10][3]],[1+j,11+j,21+j])
   await v.pixels(1.48)
 }finally{await v.free()}
 set.k64=0
 await fails(scene,/at most 64/)
})
await T('parts: wind moves the selected area only, lookup after a crop and archive mismatch', async()=>{
 const map={format:'vision-parts-1',size:[W,H],source:'assets/a.png',
  materials:[{id:0,name:'skin'},{id:4,name:'hair',physics:{type:'strands',amplitude:.19,inertia:.1,stiffness:.94,delay:1,guides:[{root:[72,24],tip:[97,316],radius:130}]}}],
  regions:[{material:4,polygon:[[0,0],[150,0],[150,H],[0,H]]}]}
 const partMap='assets/head.parts.json',photo=map.source
 fs.writeFileSync(path.join(base,partMap),JSON.stringify(map))
 const sample=async(wind)=>{const v=await open({photo,partMap,acts:[{world:'photo',camera:{},set:{wind}}]});try{return Buffer.from(await v.pixels(1.05))}finally{await v.free()}}
 const a=await sample(0),b=await sample(1)
 let changes=0
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   if(!near(px(a,x,y),px(b,x,y),0)){changes++;assert(x<151,'paint crossed into skin')}
 }
 assert(changes>100,'no visible strand motion')
 await fails({photo:'assets/logo.png',partMap,acts:[{world:'photo'}]},/wrong source/)
 await fails({photo,partMap:'../bad.json',acts:[{world:'photo'}]},/partMap/)
})
await T('depth lighting: neutral defaults, sculpted photo, two worlds sharing the same optics',async()=>{
 const sample=async(d,t=1)=>{const v=await open(d);try{return Buffer.from(await v.pixels(t))}finally{await v.free()}}
 const still=(set,camera)=>({photo:'assets/a.png',acts:[{world:'photo',set,camera}]})
 const a=await sample(still({},{}))
 assert.deepEqual(await sample(still({sculpt:0},{air:0,depthTint:0})),a)
 const lit=still({sculpt:.94,azimuth:35},{})
 assert(!a.equals(await sample(lit)))
 assert.deepEqual(await sample(lit,0),await sample(still({},{}),0))
 const make=(key,z)=>({depthLight:true,wgsl:`fn w_${key}(i:u32,P:u32)->R{
  var o:R; let xy=vec2f(f32(i%W)-MX,MY-f32(i/W))/U;
  let j=vec2f(h(i,6u)-.5,.5-h(i,7u))/U;
  let mag=rlProject(vec3f(0.,0.,${z}.),1500.).z;
  o.p=vec3f((xy-j)/mag,${z}.);
  o.h=1.;o.o=1.;o.c=vec3f(.5)*rlAir(0.,1.);return o;}`})
 const run=camera=>({worlds:{ahead:make('ahead',400),beyond:make('beyond',-400)},acts:[{world:'ahead',camera},{world:'beyond',from:1.5,travel:{seconds:.2},camera}].map(a=>({...a,light:{glow:0,whiteGlow:0,tone:0,exposure:1}})),marks:{pixels:1}})
 const main=run({air:1,depthTint:1})
 const p=px(await sample(main,.6),150,190),q=px(await sample(main,2.4),150,190)
 assert(p[0]>p[2]&&q[0]<q[2]&&p[1]>q[1],JSON.stringify({p,q}))
 assert.deepEqual(await sample(main,.6),await sample(main,.6))
})
await T('a colour behind stays that colour, light or ink',async()=>{for(const [c,rgb] of [['#ffffff',[255,255,255]],['#f4efe4',[244,239,228]],['#14213d',[20,33,61]]]){const V=await open({background:c,acts:[{world:'planet',set:{size:120}}]}),b=await V.pixels(1);assert(near(px(b,4,4),rgb),c+' became '+px(b,4,4));assert(!near(px(b,W/2,H/2),rgb,12)||spread(b)>1,'nothing drawn on '+c);await V.free()}})
await T('on paper the points darken, on black they shine',async()=>{const a=await open({acts:[{world:'galaxy'}]}),x=mean(await a.pixels(1));await a.free();const b=await open({background:'#ffffff',acts:[{world:'galaxy'}]}),y=mean(await b.pixels(1));await b.free();assert(x>1&&x<120&&y<254&&y>120,`${x} ${y}`)})
await T('every background draws and moves without errors',async()=>{for(const k of Object.keys(backgrounds)){const V=await open({acts:[{world:'stars',background:k}]}),b=await V.pixels(.5);assert(spread(b)>.4,k+' is flat');await V.free()}})
await T('gradient and picture as a background',async()=>{const V=await open({pictures:{a:'assets/a.png'},acts:[{world:'stars',background:{gradient:['#000000','#ffffff']}},{world:'stars',from:2,travel:{seconds:.6},background:{picture:'a'}}]}),b=await V.pixels(.5);assert(Math.abs(px(b,9,9)[0]-px(b,9,H-9)[0])>150,'gradient');await V.free()})
await T('every shape of mark can be drawn',async()=>{const V=await open({marks:{cell:[10,10]},acts:SHAPES.map((shape,i)=>({world:'galaxy',from:i*.1,travel:i?{seconds:.05}:undefined,marks:{shape,...(shape==='text'?{text:'ROCCIA'}:{})}}))});for(let i=0;i<SHAPES.length;i+=3){const b=await V.pixels(i*.1+.06);assert(mean(b)>.3,SHAPES[i]+' is empty')}await V.free()})
await T('own drawing and own letters as marks, mistakes explained',async()=>{const V=await open({background:'#ffffff',marks:{shape:[{path:'M0 -50L45 30L-45 30Z'},{text:'AB'}],turn:'t*90',vary:.5,follow:.3,pixels:.3},acts:[{world:'planet'}]});assert(spread(await V.pixels(1))>.5);await V.free();await fails({marks:{shape:'banana'},acts:[{world:'stars'}]},/banana.*there are/);await fails({background:'banana',acts:[{world:'stars'}]},/banana/);await fails({acts:[{world:'stars',marks:{cell:9}}]},/whole video/)})
await T('a picture over the points stays intact',async()=>{const V=await open({pictures:{logo:'assets/logo.png'},over:[{picture:'logo',from:1,to:2}],acts:[{world:'galaxy'}]}),a=await V.pixels(1.5),b=await V.pixels(.5);assert(near(px(a,140,140),[224,32,64],1),'over: '+px(a,140,140));assert(!near(px(b,140,140),[224,32,64],20),'it must appear at 1 s');await V.free()})
await T('a picture as a world is itself, on any background',async()=>{const V=await open({pictures:{a:'assets/a.png'},background:'#0a0a12',acts:[{picture:'a',set:{relief:0,wave:0}}]}),c=createCanvas(W,H),{loadImage}=await import('@napi-rs/canvas');c.getContext('2d').drawImage(await loadImage(path.join(base,'assets/a.png')),0,0);const q=c.getContext('2d').getImageData(0,0,W,H).data,b=await V.pixels(.01);let bad=0,n=0;for(let i=0;i<W*H;i++)if(q[i*4+3]>250){n++;if(!near([...b.slice(i*4,i*4+3)],[...q.slice(i*4,i*4+3)],26))bad++}assert(bad/n<.12,`${(bad/n*100).toFixed(1)}% of the points are another colour`);await V.free();await fails({pictures:{a:'assets/a.png'},acts:[{picture:'b'}]},/"b" is not in "pictures"/)})
await T('words and drawings stand in space',async()=>{const V=await open({acts:[{world:'drawing',set:{text:'BOOM'}},{world:'drawing',from:1.5,travel:{seconds:.8},set:{path:'M0 -50L45 30L-45 30Z'}}]}),a=await V.pixels(.5),b=await V.pixels(2.6);assert(mean(a)>1&&mean(b)>1);await V.free();await fails({acts:[{world:'drawing'}]},/write "text" or "path"/);await fails({acts:[{world:'drawing',set:{path:'M0 0'}}]},/draws nothing|empty/)})
await T('the same moment is the same frame, in any order',async()=>{const V=await open({background:'mesh',marks:{shape:'triangles',pixels:.4},acts:[{world:'galaxy'},{world:'vortex',from:1.4,travel:{seconds:1}}]}),a=await V.pixels(1.3);await V.pixels(2.4);const b=await V.pixels(1.3);let d=0;for(let i=0;i<a.length;i++)d=Math.max(d,Math.abs(a[i]-b[i]));assert(d<=1,'difference '+d);await V.free()})
await T('live: only this computer, only with the key, drawings checked',async()=>{const{open}=await import('../../live/server.js'),L=await open({base}),u=new URL(L.url),get=(p,o)=>fetch(u.origin+p,o).then(r=>r.status);assert.equal(await get('/'),403);assert.equal(await get('/?k=wrong'),403);assert.equal(await get('/?k='+u.searchParams.get('k')),200);assert.equal(await get('/engine/core/stage.js'),200);for(const p of ['/engine/project.js','/live/server.js','/package.json','/engine/core/../project.js','/engine/core/%2e%2e/project.js'])assert.equal(await get(p),403,p);assert.equal(await get('/tell?k='+u.searchParams.get('k'),{method:'POST',body:'{"text":"ciao"}',headers:{origin:'https://example.com'}}),403);await fetch(u.origin+'/tell?k='+u.searchParams.get('k'),{method:'POST',body:'{"text":"ciao"}'});assert.equal((await L.listen(1)).text,'ciao');assert.equal(await L.listen(.05),null);assert.throws(()=>L.draw({world:'banana'}),/banana/);assert.throws(()=>L.draw({}),/draw/);L.draw({text:'BOOM'});await assert.rejects(L.say({text:'ciao a tutti',moments:[{at:'roccia',draw:{text:'X'}}]}),/roccia/);await L.close()})
await T('what the page loads has no computer-only code',async()=>{const seen=new Set(),walk=f=>{if(seen.has(f))return;seen.add(f);const s=fs.readFileSync(f,'utf8');assert(!/from\s*['"]node:|require\(|process\.|\bBuffer\./.test(s),path.basename(f)+' uses something of Node');for(const m of s.matchAll(/from\s*['"](\.[^'"]+)['"]/g))walk(path.resolve(path.dirname(f),m[1]))};walk(path.resolve('engine/core/stage.js'));for(const f of seen){const r='/'+path.relative(path.resolve('.'),f);assert(/^\/engine\/(core\/[\w./-]+\.js|formula\.js|color\.js)$/.test(r),r+' is not served to the page')}})
closeChip();fs.rmSync(base,{recursive:true,force:true});console.log(`\n${ok} passed, ${ko} failed`);process.exit(ko?1:0)
