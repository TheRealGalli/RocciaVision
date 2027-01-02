import test from 'node:test';
import assert from 'node:assert/strict';
import { run, info } from '../../engine/toolkit/camera.js';

const near=(x,y,tol=1e-8)=>assert.ok(Number.isFinite(x) && Math.abs(x-y)<=tol, `${x} ≠ ${y} ± ${tol}`);
const xyz=(a,b,tol)=>a.forEach((v,i)=>near(v,b[i],tol));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>Math.hypot(...a);
const first=input=>run(input).samples[0];
const strip=input=>run(input).samples.map(s=>s.camera);
const linear={duration:1,fps:4,easing:'linear'};
const O=[0,0,0];
test('contratto, esempio e foto singola deterministica',()=>{
  const before=structuredClone(info.example);
  const a=run(info.example);
  assert.deepEqual(run(info.example),a);
  assert.deepEqual(info.example,before);
  assert.deepEqual(JSON.parse(JSON.stringify(a)),a);
  assert.equal(run({}).samples.length,1);
  const frame=first({});
  near(frame.camera.fov,26.99146656,1e-6);
  xyz(frame.frameM,[3.6,2.4]);
  xyz(frame.camera.eye,[0,0,5]);
  assert.deepEqual(first({lens:{focusM:10}}).camera,frame.camera);
});
test('film gate crop, verticale, orizzontale, overscan',()=>{
  const wide=run({gate:{aspect:16/9}});
  xyz(wide.gate.activeMm,[36,20.25]);
  near(wide.samples[0].camera.fov,22.895,1e-3);
  xyz(run({gate:{aspect:4/3}}).gate.activeMm,[32,24]);
  xyz(first({gate:{aspect:9/16,fit:'vertical'}}).frameM,[1.35,2.4]);
  xyz(run({gate:{aspect:1,fit:'horizontal'}}).gate.activeMm,[36,36]);
  xyz(run({gate:{aspect:2,fit:'overscan'}}).gate.activeMm,[48,24]);
});
test('dolly zoom con bersaglio mobile e piano di fondo indipendente',()=>{
  const {samples}=run({...linear,rail:[[0,0,10],[3,1,5]],targetRail:[O,[3,1,0]],dollyZoom:true});
  for (const {progress:u,distanceM:d,frameM,focalMm} of samples) {
    near(d,10-5*u);
    near(focalMm,50-25*u);
    near(2/frameM[1],5/12);
  }
  const background=s=>2*s.focalMm/(24*(s.distanceM+10));
  near(background(samples[0]),5/24);
  near(background(samples.at(-1)),5/36);
});
test('dolly fisico, FOV contrattuale, proiezione pinhole',()=>{
  const cfg={...linear,dolly:[10,5],camera:{fov:60},gate:{aspect:1}};
  const project=(cam,p)=>[p[0],p[1]].map(x=>x/((cam.eye[2]-p[2])*Math.tan(cam.fov*Math.PI/360)));
  const [a,,,,b]=strip(cfg), z=strip({...cfg,dollyZoom:true}).at(-1);
  near(a.fov,60);
  xyz(project(a,O),[0,0]);
  xyz(project(b,[1,1,0]),[Math.sqrt(3)/5,Math.sqrt(3)/5]);
  xyz(project(z,[1,1,0]),project(a,[1,1,0]));
  near(z.fov,98.21321,.0001);
});
test('fuoco sottile, circolo di confusione e infinito JSON',()=>{
  const s=first({lens:{focusM:3}});
  near(s.hyperfocalM,20.88333,.0001);
  near(s.nearM,2.628,.001);
  near(s.farM,3.495,.001);
  assert.ok(first({lens:{focusM:3,fStop:8}}).farM>s.farM);
  assert.equal(first({lens:{focusM:s.hyperfocalM}}).farM,null);
});
test('esposizione, otturatore e sensibilità',()=>{
  const a=run({}).exposure, b=run({lens:{shutterAngle:90}}).exposure;
  near(a.exposureSeconds,1/48); near(a.ev100,Math.log2(768));
  near(b.exposureSeconds,1/96); near(b.ev100,a.ev100+1);
  near(run({lens:{shutterAngle:90,iso:200}}).exposure.ev100,a.ev100);
});
test('easing C2, due inquadrature di durata diversa e controllo raccordo',()=>{
  const a=run({rail:[[0,0,5],[10,0,5]],duration:2,fps:2});
  xyz(a.samples.map(s=>s.camera.eye[0]),[0,1.03515625,5,8.96484375,10]);
  const previous=a.samples.at(-1).camera;
  const b=run({rail:[[10,0,5],[14,0,5]],duration:3,previous});
  assert.equal(b.warnings.length,0);
  near(b.join.rotationDeg,0);
  const c=run({previous,rail:[[1,0,5],[5,0,5]],limits:{speedMps:1,angularDegS:1}});
  assert.equal(c.warnings.length,3);
  near(c.join.eyeGapM,9);
});
test('roll destrorso senza accumulo',()=>{
  const a=strip({...linear,roll:[0,90]});
  xyz(a[2].up,[Math.SQRT1_2,Math.SQRT1_2,0]);
  xyz(a[4].up,[1,0,0]);
  xyz(first({roll:-90}).camera.up,[-1,0,0]);
  near(run({...linear,roll:[179,181]}).motion.maxAngularDegS,2);
});
test('zenit nei due versi e passaggi vicini al polo',()=>{
  for (const dz of [0,1e-8,-1e-8]) for (const sign of [-1,1]) {
    const targetRail=[[-.2*sign,1,dz],[.2*sign,1,dz]];
    const cameras=strip({...linear,camera:{eye:O},targetRail,fps:200});
    cameras.forEach(({eye,target,up},i)=>{
      near(dot(sub(target,eye),up),0);
      near(norm(up),1);
      if (i) assert.ok(dot(cameras[i-1].up,up)>.999);
    });
  }
  assert.equal(run({camera:{eye:O,target:[0,1,0]}}).warnings.length,1);
});
test('collisione tra campioni, bersaglio mobile e passaggio vicino',()=>{
  const cfg={...linear,fps:1,rail:[[-1,0,0],[1,0,0]]};
  assert.throws(()=>run(cfg),/coincident/);
  assert.throws(()=>run({...cfg,targetRail:[[1,0,0],[-1,0,0]]}),/coincident/);
  near(run({...cfg,camera:{target:[0,.01,0]}}).motion.minRailSeparationM,.01);
});
test('validazione di dimensioni, conflitti, proprietà e valori non JSON',()=>{
  const bad=[null,[],{unknown:1},{camera:null},{camera:{eye:[0,,0]}},{camera:{up:O}},
    {camera:{target:[0,0,5]}},{camera:{fov:180}},{lens:{fStop:0}},{lens:{shutterAngle:361}},
    {lens:{shutterAngle:0}},{gate:{widthMm:-1}},{lens:{focusM:.04}},{dolly:0},{dollyZoom:1},
    {camera:{fov:60},lens:{focalMm:10}},{dollyZoom:true,lens:{focalMm:[10,20]}},
    {fps:'2'},{fps:NaN},{duration:Infinity},{duration:100,fps:60},{rail:Array(65).fill(O)},
    {rail:[O,[1,2]]},{path:'odd'},{easing:null},{limits:{speedMps:-1}},{roll:undefined},
    {duration:0,roll:[0,90]},{previous:{}},{gate:{fit:'bad'}}];
  for (const input of bad) assert.throws(()=>run(input),RangeError);
  const accessor=Object.defineProperty({},'fps',{get(){throw Error('accesso');},enumerable:true});
  assert.throws(()=>run(accessor),RangeError);
});

// Independent Barry–Goldman recursion and dense polyline arc inversion.
function referencePath(points) {
  const phantom=(a,b)=>a.map((x,j)=>2*x-b[j]);
  const p=[phantom(points[0],points[1]),...points,phantom(points.at(-1),points.at(-2))];
  const knots=[0];
  for(let i=1;i<p.length;i++) knots.push(knots.at(-1)+Math.sqrt(norm(sub(p[i],p[i-1]))));
  const table=[{s:0,xyz:points[0]}];
  for(let i=1;i<p.length-2;i++) {
    for(let k=1;k<=1024;k++) {
      const t=knots[i]+(knots[i+1]-knots[i])*k/1024;
      const mix=(l,r,a,b)=>a.map((x,j)=>((knots[r]-t)*x+(t-knots[l])*b[j])/(knots[r]-knots[l]));
      const a=mix(i-1,i,p[i-1],p[i]);
      const b=mix(i,i+1,p[i],p[i+1]);
      const c=mix(i+1,i+2,p[i+1],p[i+2]);
      const xyz=mix(i,i+1,mix(i-1,i+1,a,b),mix(i,i+2,b,c));
      table.push({s:table.at(-1).s+norm(sub(xyz,table.at(-1).xyz)),xyz});
    }
  }
  return {length:table.at(-1).s,at(u){
    const s=table.at(-1).s*u;
    let a=0, b=table.length-1;
    while(b-a>1) {
      const k=(a+b)>>1;
      if(table[k].s<s) a=k;
      else b=k;
    }
    const t=(s-table[a].s)/(table[b].s-table[a].s);
    return table[a].xyz.map((x,j)=>x+(table[b].xyz[j]-x)*t);
  }};
}

test('curva 3D e lunghezza d’arco confrontate con costruzione indipendente',t=>{
  const rail=[[-2,1,7],[-1.95,1.1,7],[1,3,4],[1.3,1.7,3.8],[4,-1,5],[5,-1,4]];
  const ref=referencePath(rail);
  const a=run({...linear,fps:100,rail});
  const err=Math.max(...a.samples.map(s=>norm(sub(s.camera.eye,ref.at(s.progress)))))/ref.length;
  t.diagnostic('Scarto massimo relativo sulla traiettoria: '+err.toExponential(3));
  assert.ok(err<.0001);
  near(a.motion.railLengthM,ref.length,ref.length*.0001);
  xyz(a.samples[0].camera.eye,rail[0]);
  xyz(a.samples.at(-1).camera.eye,rail.at(-1));
});

test('nodi ripetuti, scale distanti e binario fermo',()=>{
  const rail=[O,O,[1e-6,0,0],[1e3,1,0],[1e3,1,0],[1e3,1,2]];
  const cfg={fps:128,duration:2,easing:'linear',camera:{target:[0,1,-1]},rail};
  const a=run(cfg);
  assert.deepEqual(run(cfg),a);
  assert.equal(a.samples.length,257);
  assert.deepEqual(a.samples.at(-1).camera.eye,rail.at(-1));
  assert.equal(run({...cfg,rail:[O,O,O]}).motion.travelledM,0);
  xyz(first({path:'linear',rail:[[0,1,3],[0,2,3],[1,2,3]]}).camera.eye,[0,1,3]);
});
test('stessa orientazione del trasporto parallelo a frequenze diverse',()=>{
  const cfg={rail:[[-1,0,2],[0,3,3],[3,2,1],[4,2,4]],targetRail:[O,[.1,2,0],[0,.5,-1]],duration:2};
  const low=strip({...cfg,fps:24}), high=strip({...cfg,fps:120});
  low.forEach((v,i)=>xyz(v.up,high[i*5].up,1e-12));
});
test('campioni al limite, camera serializzabile, durata frazionaria e 64 nodi',()=>{
  const rail=Array.from({length:64},(_,i)=>[i*.1,Math.sin(i*.4),5]);
  const out=run({duration:32,fps:128,rail});
  assert.equal(out.samples.length,4097);
  assert.equal(out.samples.at(-1).time,32);
  assert.throws(()=>run({duration:32.001,fps:128,rail}),/4097/);
  const partial=run({duration:1,fps:23.976});
  assert.equal(partial.samples.at(-1).time,1);
  assert.equal(partial.samples.length,25);
  for (const sample of out.samples) {
    for(const k of ['eye','target','up']) assert.ok(sample.camera[k].every(Number.isFinite));
    assert.ok(sample.camera.fov>0 && sample.camera.fov<180);
  }
});
test('misura sequenziale leggera, 20 sequenze da 60 campioni',t=>{
  const input={...info.example,duration:1,fps:59};
  const output=run(input);
  assert.equal(output.samples.length,60);
  run(input);
  const ms=[];
  for(let i=0;i<20;i++) {
    const start=performance.now();
    run(input);
    ms.push(performance.now()-start);
  }
  ms.sort((a,b)=>a-b);
  t.diagnostic(`Mediana ${((ms[9]+ms[10])/2).toFixed(3)} ms, massimo ${ms.at(-1).toFixed(3)} ms, ${Buffer.byteLength(JSON.stringify(output))} byte JSON`);
});

test('foto in posa lunga e otturatore temporale limitato alla durata del fotogramma',()=>{
  const photo=run({lens:{shutterSeconds:8,iso:100,fStop:8}});
  near(photo.exposure.ev100,3);
  assert.equal(photo.exposure.shutterAngle,null);
  near(run({duration:2,lens:{shutterSeconds:1/48}}).exposure.shutterAngle,180);
  assert.throws(()=>run({duration:1,lens:{shutterSeconds:1/20}}),/shutterSeconds/);
  assert.throws(()=>run({lens:{shutterSeconds:.01,shutterAngle:120}}),/shutter/);
});

test('orbita 3D chiusa con compensazione dell’orizzonte e giunto tangente',()=>{
  const rail=[[0,2,4],[4,2,0],[0,2,-4],[-4,2,0]];
  const cfg={rail,loop:true,easing:'linear',duration:4,fps:120,roll:[0,360]};
  const a=run(cfg), start=a.samples[0], end=a.samples.at(-1);
  assert.ok(Math.abs(a.motion.loopCorrectionDeg)>1);
  xyz(start.camera.up,end.camera.up);
  xyz(start.camera.eye,end.camera.eye);
  near(start.camera.fov,end.camera.fov);
  // Three-point one-sided derivative at the seam. Adjacent chords span
  // different angles on a curved path, even with exact tangent continuity.
  const endpoint=start.camera.eye;
  const tangent=sign=>endpoint.map((x,j)=>sign*(-3*x+4*a.samples.at(sign>0?1:-2).camera.eye[j]
    -a.samples.at(sign>0?2:-3).camera.eye[j])*(cfg.fps/2));
  const into=tangent(-1), out=tangent(1);
  assert.ok(dot(into,out)/(norm(into)*norm(out))>.999);
  near(out[0],a.motion.railLengthM/cfg.duration,.01);
  assert.deepEqual(run({...cfg,rail:[...rail,rail[0]]}),a);
  assert.throws(()=>run({...cfg,roll:[0,15]}),/loop/);
  assert.throws(()=>run({...cfg,lens:{focusM:[2,3]}}),/loop/);
  assert.throws(()=>run({...cfg,rail:rail.slice(0,2)}),/loop/);
});
test('roll non sottostimato quando un giro intero cade fra due campioni',()=>{
  const a=run({duration:1,fps:1,roll:[0,360],limits:{angularDegS:90}});
  near(a.motion.maxAngularDegS,360);
  assert.equal(a.warnings.length,2);
});

test('cambio di focale e di fuoco, limiti misurati in mm/s e diottrie/s',()=>{
  const a=run({...linear,fps:2,lens:{focalMm:[35,85],focusM:[1,3]},
    limits:{focalMmS:49,focusDioptersS:.5}});
  near(a.motion.maxFocalMmS,50);
  near(a.motion.maxFocusDioptersS,1);
  assert.deepEqual(a.warnings,['Superato limits.focalMmS','Superato limits.focusDioptersS']);
  near(a.samples[1].focusM,2);
  near(a.samples[1].focalMm,60);
  assert.ok(a.samples[0].camera.fov>a.samples[2].camera.fov);
});

test('soglie inclusive, accelerazione al raccordo e arresto con C2',()=>{
  const rail=[[0,0,5],[1,0,5],[1,1,5]];
  const a=run({...linear,path:'linear',rail,limits:{speedMps:2,accelerationMps2:1}});
  near(a.motion.maxSpeedMps,2);
  near(a.motion.maxAccelerationMps2,8*Math.SQRT2);
  assert.deepEqual(a.warnings,['Superato limits.accelerationMps2']);
  const cfg={fps:120,easing:'c2'};
  const b=run({...cfg,rail:[[0,0,5],[10,0,5]],duration:2});
  const c=run({...cfg,rail:[[10,0,5],[14,0,5]],duration:3,previous:b.samples.at(-1).camera});
  const speed=(p,q)=>norm(sub(p.camera.eye,q.camera.eye))*120;
  assert.ok(speed(...b.samples.slice(-2))<.001);
  assert.ok(speed(...c.samples.slice(0,2))<.001);
  assert.equal(c.warnings.length,0);
});

test('camera e mira mobili, ripetibilità e ortogonalità su una famiglia di binari',()=>{
  for(let i=1;i<=16;i++) {
    const points=Array.from({length:6},(_,k)=>[Math.cos(k+i)*3,1+Math.sin(k*2+i),4+k*.2]);
    const cfg={duration:1,fps:20,rail:points,roll:[-20,i*5],targetRail:[O,[.1*i,1,.12*i]],
      gate:{aspect:i%2 ? 9/16 : 16/9},dollyZoom:true};
    const a=run(cfg);
    const h=a.samples[0].frameM[1];
    for(const s of a.samples) {
      near(dot(s.camera.up,sub(s.camera.target,s.camera.eye)),0);
      near(norm(s.camera.up),1);
      near(s.frameM[1],h);
    }
    assert.equal(JSON.stringify(a),JSON.stringify(run(cfg)));
  }
});

// Integration stays read-only and uses a synthetic scene, no renderer.
import { applyTiming } from '../../engine/solids/timing.js';
const timingScene = duration => ({
  duration,
  objects:[{id:'ball',shape:'sphere',center:[0,1,0],size:[1,1,1]}]
});
test('timing trasferisce i cinque canali della camera e conserva la scena',()=>{
  const scene=timingScene(2), original=structuredClone(scene);
  const clip=run({duration:2,fps:24,dolly:[2,4],dollyZoom:true,lens:{focalMm:35,fStop:4}});
  const out=applyTiming(scene,{camera:clip});
  assert.deepEqual(scene,original);
  for(const [name,get] of Object.entries({
    eye:s=>s.camera.eye,target:s=>s.camera.target,fov:s=>s.camera.fov,
    focus:s=>s.focusM,aperture:s=>s.focalMm/(2000*4)
  })) {
    const track=out.tracks.find(row=>row.path==='camera.'+name);
    assert.equal(track.ease,'linear');
    assert.deepEqual(track.keys,clip.samples.map(s=>[s.time,get(s)]));
  }
  near(out.camera.aperture,.004375);
  near(out.tracks.find(row=>row.path==='camera.aperture').keys.at(-1)[1],.00875);
  const saved=structuredClone(out);
  assert.throws(()=>applyTiming(out,{camera:clip}),/conflict/);
  assert.deepEqual(out,saved);
});

const take={
  rail:[[-3,1.25,5],[0,1.25,5],[2,1.25,4]],
  targetRail:[[-.5,1.25,0],[.6,1.25,0]],
  dolly:[6,3],dollyZoom:true,easing:'c2',duration:6,fps:24,
  gate:{aspect:16/9},lens:{focalMm:60,fStop:4,cocMm:.03,shutterAngle:180},
  diagnostics:true,
  limits:{speedMps:3,accelerationMps2:4,angularDegS:30,focalMmS:10,focusDioptersS:.1,
    frameDriftPct:.001,timingEyeErrorM:.001,timingFrameErrorPct:.01,timingUpErrorDeg:.01}
};
const inspect=opts=>run({...opts,diagnostics:true}).motion.diagnostics;
test('piano sequenza timing, dolly con compensazione, fuoco, formato e limiti',t=>{
  const clip=run(take);
  const scene=applyTiming(timingScene(6),{camera:clip});
  const {focus,framing,timing}=clip.motion.diagnostics;
  t.diagnostic(JSON.stringify(clip.motion));
  assert.deepEqual(clip.warnings,[]);
  assert.equal(clip.samples.length,145);
  assert.equal(timing.probes,577);
  assert.equal(focus.outside,0);
  assert.equal(timing.firstMiss,null);
  assert.equal(timing.poleTime,null);
  near(timing.upErrorDeg.value,0);
  near(framing.driftPct.value,0);
  near(clip.samples.at(-1).focalMm,30);
  const keys=Object.fromEntries(scene.tracks.map(({path,keys})=>[path,keys]));
  for(const s of clip.samples) {
    xyz(s.frameM,[3.6,2.025]);
    const v=k=>keys['camera.'+k][s.frame][1];
    const distance=norm(sub(v('eye'),v('target')));
    near(v('focus'),distance);
    near(2*distance*Math.tan(v('fov')*Math.PI/360),2.025);
    near(v('aperture'),s.focalMm/8000);
    assert.ok(s.nearM<=distance && (s.farM===null || s.farM>=distance));
    xyz(scene.camera.up,s.camera.up);
  }
  const sparse=run({...take,fps:2});
  assert.ok(sparse.warnings.includes('Superato limits.timingEyeErrorM'));
  assert.ok(sparse.warnings.includes('Superato limits.timingFrameErrorPct'));
  assert.ok(sparse.motion.diagnostics.timing.eyeErrorM.value>timing.eyeErrorM.value*50);
});

test('diametro di sfocatura sul sensore e soglia inclusiva al limite lontano',()=>{
  const cfg={lens:{focalMm:50,focusM:3,fStop:4}};
  for (const [d,expect] of [[1.5,.21186440677966],[3,0],[6,.10593220338983]]) {
    const {focus}=inspect({...cfg,dolly:d});
    near(focus.blurMm.value,expect);
    assert.equal(focus.outside,expect ? 1 : 0);
    assert.equal(focus.firstMiss,expect ? 0 : null);
  }
  const edge={lens:{focusM:2.55,fStop:4,cocMm:.025}};
  const far=17/6;
  near(inspect({...edge,dolly:far}).focus.blurMm.value,.025);
  for(const offset of [-.001,0,.001])
    assert.equal(inspect({...edge,dolly:far+offset}).focus.outside,offset>0 ? 1:0);
});

test('timing distingue pupilla, fuoco interpolato e FOV interpolato fra i campioni',()=>{
  const clip=run({...linear,fps:1,dolly:[10,5],dollyZoom:true,diagnostics:true});
  const {timing,framing}=clip.motion.diagnostics;
  near(framing.driftPct.value,0);
  const fovHalf=(Math.atan(12/50)+Math.atan(12/25))/2;
  near(timing.frameErrorPct.value,(15*Math.tan(fovHalf)/4.8-1)*100);
  near(timing.frameErrorPct.time,.5);
  const gate={widthMm:32,heightMm:18};
  near(inspect({...linear,gate,dolly:[5,10]}).framing.driftPct.value,100);
  near(inspect({...linear,gate,dolly:[5,10],dollyZoom:true}).framing.driftPct.value,0);
  const shot=run({...linear,fps:1,rail:[[-2,0,2],[2,0,2]],lens:{focalMm:85,fStop:2},diagnostics:true});
  assert.equal(shot.motion.diagnostics.focus.outside,0);
  assert.ok(shot.motion.diagnostics.timing.blurMm.value>.03);
  assert.ok(shot.warnings.some(w=>w.includes('fuoco tra')));
});

test('diagnostica timing della mira tra chiavi e dell’asse verticale fisso',()=>{
  const hit=run({...linear,fps:1,rail:[[-1,0,0],[0,0,1],[1,0,0]],diagnostics:true});
  assert.ok(hit.motion.minRailSeparationM>.5);
  near(hit.motion.diagnostics.timing.closestM.value,0);
  near(hit.motion.diagnostics.timing.closestM.time,.5);
  assert.ok(hit.warnings.some(w=>w.includes('degenere')));
  const pole=inspect({...linear,fps:1,camera:{eye:O},targetRail:[[0,0,-1],[0,1,1]]});
  near(pole.timing.poleTime,.5);
  const drift=inspect({...linear,rail:[[0,2,4],[4,2,0],[0,2,-4],[-4,2,0],[0,2,4]]});
  assert.ok(drift.timing.upErrorDeg.value>110);
  assert.equal(drift.timing.varyingRoll,false);
  const roll=run({...linear,roll:[0,1],diagnostics:true});
  assert.ok(roll.motion.diagnostics.timing.varyingRoll);
  assert.throws(()=>applyTiming(timingScene(1),{camera:roll}),/varying roll/);
  assert.throws(()=>applyTiming(timingScene(1),{camera:run(take)}),/duration/);
});

test('diagnostica di sottofotogrammi, scarto C2 e curva con punto medio allineato',()=>{
  const cubic=inspect({rail:[[0,0,5],[1,0,5]],duration:1,fps:4});
  near(cubic.timing.eyeErrorM.value,.03570556640625);
  const s=inspect({...linear,fps:1,rail:[[0,0,5],[1,1,5],[2,-1,5],[3,0,5]]});
  assert.ok(s.timing.eyeErrorM.value>.75);
  assert.ok([.25,.75].includes(s.timing.eyeErrorM.time));
});

test('compatibilità, budget della diagnostica e ripetibilità JSON',()=>{
  const {diagnostics,limits,...ordinary}=take;
  const normal=run(ordinary), withChecks=run({...ordinary,diagnostics:true});
  assert.ok(!('diagnostics' in normal.motion));
  assert.deepEqual(normal.samples,withChecks.samples);
  assert.deepEqual(withChecks.motion.diagnostics,JSON.parse(JSON.stringify(withChecks.motion.diagnostics)));
  assert.equal(run({...ordinary,limits}).motion.diagnostics.timing.probes,577);
  assert.throws(()=>run({diagnostics:1}),/diagnostics/);
  assert.throws(()=>run({limits:{frameDriftPct:NaN}}),/frameDriftPct/);
  const budget=inspect({fps:64,duration:64});
  assert.equal(budget.timing.probes,16385);
  assert.ok(JSON.stringify(budget).length<1200);
  assert.throws(()=>run({fps:64,duration:64+1/64,diagnostics:true}),/4097/);
});

test('inversione del bersaglio in dolly a 60 e 240 Hz, limiti e primo massimo di fuoco',()=>{
  const cfg={...take,duration:2,targetRail:[[0,1.25,0],[.5,1.25,.25],[0,1.25,.5]]};
  const low=run({...cfg,fps:60}), high=run({...cfg,fps:240});
  assert.ok(low.warnings.includes('Superato limits.speedMps'));
  assert.ok(Math.abs(low.motion.maxSpeedMps/high.motion.maxSpeedMps-1)<.01);
  assert.ok(low.motion.diagnostics.timing.eyeErrorM.value>high.motion.diagnostics.timing.eyeErrorM.value);
  for (const clip of [low,high]) {
    const scene=applyTiming(timingScene(2),{camera:clip});
    assert.equal(scene.tracks.length,5);
    for(const s of clip.samples) near(s.distanceM*Math.tan(s.camera.fov*Math.PI/360),2.025/2);
  }
  const rack=run({...take,lens:{focalMm:60,focusM:6,fStop:2}});
  const values=rack.samples.map(s=>s.focalMm**2*Math.abs(s.distanceM-6)/(2*s.distanceM*(6000-s.focalMm)));
  const max=Math.max(...values);
  const {focus}=rack.motion.diagnostics;
  near(focus.blurMm.value,max);
  near(focus.blurMm.time,rack.samples[values.indexOf(max)].time);
  near(focus.firstMiss,rack.samples[values.findIndex(c=>c>.03)].time);
  assert.equal(focus.outside,values.filter(c=>c>.03).length);
});
