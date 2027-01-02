import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { run } from '../../engine/toolkit/camera.js';
import { solid } from '../../engine/solids/index.js';
import { build } from '../../engine/solids/build.js';
import { exposureTime } from '../../engine/solids/camera-check.js';
import { sceneAt } from '../../engine/solids/motion.js';

const near=(x,y,tol=1e-9)=>assert.ok(Math.abs(x-y)<=tol,`${x} ≠ ${y} ± ${tol}`);
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const circle=Array.from({length:12},(_,i)=>[3*Math.sin(i*Math.PI/6),0,3*Math.cos(i*Math.PI/6)]);
const orbit={path:'periodic',rail:circle,loop:true,horizon:'fixed',duration:4,fps:30,
  diagnostics:true,easing:'linear'};

test('orbita uniforme, 120 fotogrammi e una sola chiave di chiusura',()=>{
  const {samples,motion,warnings}=run(orbit);
  const seam=motion.diagnostics.loop;
  assert.deepEqual(warnings,[]);
  assert.equal(samples.length,121);
  assert.deepEqual(samples[120].camera,samples[0].camera);
  assert.equal(seam.lastFrame,119);
  assert.equal(seam.closingKey,120);
  near(seam.lastTime,119/30);
  near(seam.wrapStepDeg,3,.002);
  near(seam.wrapStepM,6*Math.sin(Math.PI/120),.0001);
  near(seam.wrapStepM,distance(samples[0].camera.eye,samples[1].camera.eye));
  assert.ok(samples[119].camera.eye[0]<0 && samples[1].camera.eye[0]>0);
  assert.deepEqual(run({...orbit,rail:[...circle,circle[0]]}).samples,samples);
});

test('scarto della velocità al raccordo in diminuzione anche con quote e raggi diversi',()=>{
  const rail=[[0,0,2],[1,.3,1],[1.5,.7,-.5],[0,.8,-2],[-1.8,.5,-.4],[-1,.1,1.3]];
  const errors=[15,30,60].map(fps=>run({...orbit,rail,fps}).motion.diagnostics.loop.velocityGapMps);
  assert.ok(errors[2]<errors[1]*.4 && errors[1]<errors[0]*.4,JSON.stringify(errors));
});

test('fuoco di volume, confronto indipendente delle due profondità in mm',()=>{
  const lens={focusRadiusM:.2,focalMm:50,fStop:2,cocMm:.03};
  const config={camera:{eye:[0,0,3]},lens};
  const {samples,motion,warnings}=run(config);
  const focus=samples[0].focusM*1000;
  near(focus,2*2800*3200/6000);
  const imagePlane=d=>1/(1/50-1/d);
  const disc=(d,s)=>25*Math.abs(1-imagePlane(s)/imagePlane(d));
  near(disc(2800,focus),disc(3200,focus));
  near(motion.diagnostics.product.blurMm.value,disc(2800,focus));
  assert.ok(disc(2800,3000)>.03 && disc(2800,focus)<.03);
  assert.deepEqual(warnings,[]);
  const wide=run({...config,lens:{...lens,fStop:1}});
  assert.equal(wide.motion.diagnostics.product.firstMiss,0);
  assert.match(wide.warnings.join(),/fuoco/);
  const large=run({...config,lens:{...lens,focusRadiusM:1}});
  near(large.motion.diagnostics.product.occupancyPct.value,100*50/(12*Math.sqrt(8)));
  assert.match(large.warnings.join(),/fotogramma/);
});

test('vincoli geometrici e temporali, rifiuto di poli e combinazioni incompatibili',()=>{
  assert.throws(()=>run({...orbit,loop:false}),/loop/);
  assert.throws(()=>run({...orbit,horizon:'auto'}),/horizon/);
  assert.throws(()=>run({...orbit,roll:12}),/roll/);
  assert.throws(()=>run({horizon:'fixed',camera:{eye:[0,3,0]}}),/parallela/);
  assert.throws(()=>run({horizon:'fixed',path:'linear',rail:[[0,0,2],[0,2,-1]],duration:1}),/parallela/);
  for (const lens of [{focusRadiusM:-1},{focusRadiusM:5},{focusRadiusM:1,focusM:5},{focusRadiusM:null}])
    assert.throws(()=>run({lens}),/focusRadiusM/);
  const fractional=run({...orbit,duration:4.01});
  assert.equal(fractional.motion.diagnostics.loop.velocityGapMps,null);
  assert.match(fractional.warnings.join(),/frazionaria/);
});

test('la corda interpolata sfiora la sfera tra due sonde',()=>{
  // The straight key segment crosses its nearest point at 1/8.
  const rail=[[-1,0,1],[0,0,3],[7,0,1]];
  assert.throws(()=>run({rail,duration:1,fps:1,lens:{focusRadiusM:1.01}}),/chiavi lineari/);
});

async function verify(request) {
  assert.equal(request.op,'validate');
  const result=await solid({op:'validate',build:request.build,temporal:2,shutter:.5});
  const {scene}=await build(request.build);
  const {samples,motion,warnings,gate,exposure}=run(request.build.camera);
  const {loop,product,timing}=motion.diagnostics;
  assert.deepEqual(warnings,[]);
  assert.equal(result.tracks,5);
  assert.equal(result.frames,loop.frames);
  assert.equal(result.cameraSamples,loop.frames*2);
  assert.equal(product.firstMiss,null);
  assert.ok(product.occupancyPct.value<100);
  assert.equal(timing.poleTime,null);
  const first=sceneAt(scene,0).camera, last=sceneAt(scene,loop.lastTime).camera;
  assert.deepEqual(sceneAt(scene,scene.duration).camera,first);
  near(distance(first.eye,last.eye),loop.wrapStepM);
  near(last.focus,samples[loop.lastFrame].focusM);
  near(last.fov,samples[loop.lastFrame].camera.fov);
  near(loop.wrapStepM,distance(first.eye,sceneAt(scene,1/scene.fps).camera.eye),1e-5);
  assert.ok(loop.wrapStepM>0 && loop.velocityGapMps<.001*motion.maxSpeedMps);
  assert.ok(motion.maxAccelerationMps2>=loop.wrapAccelerationMps2);
  // Sample the actual shutter grid separately from the quarter-frame probes.
  const halfGate=Math.min(...gate.activeMm)/2;
  for (let frame=0;frame<result.frames;frame++) for (let k=0;k<2;k++) {
    const t=exposureTime(frame/scene.fps,k,2,.5,scene.fps,scene.duration);
    const c=sceneAt(scene,t).camera;
    const d=distance(c.eye,c.target), r=product.radiusM;
    const f=gate.activeMm[1]/2/Math.tan(c.fov*Math.PI/360);
    assert.ok(r*f/Math.sqrt(d*d-r*r)<halfGate);
    const image=z=>1/(1/f-1/(1000*z));
    for (const z of [d-r,d+r]) {
      const blur=2000*c.aperture*Math.abs(1-image(c.focus)/image(z));
      assert.ok(blur<=exposure.cocMm,`fuoco a ${t} s`);
    }
  }
  return result;
}

test('solid_studio conserva posa, focale e fuoco nel passaggio fra due giri',async()=>{
  const base={schema:'roccia.solids/1',duration:4,fps:30,size:[720,720],samples:4,
    materials:{oro:{color:'#e4ae61'}},
    objects:[{id:'globo',shape:'sphere',material:'oro',center:[0,0,0],size:[.4,.4,.4]}],
    lights:[{position:[1,2,2],power:2,color:'#ffffff',radius:.1}]};
  await verify({op:'validate',build:{base,camera:{...orbit,gate:{aspect:1},
    lens:{focusRadiusM:.2,fStop:8},dollyZoom:true}}});
});

// Optional private build fixture, kept outside the engine distribution.
if (process.argv[2]?.endsWith('.json')) test('ripresa prodotto completa, 360 fotogrammi',async()=>{
  const request=JSON.parse(readFileSync(process.argv[2],'utf8'));
  assert.equal(request.temporal,2);
  assert.equal(request.shutter,.5);
  const result=await verify(request);
  const {base,camera}=request.build;
  for (const part of base.objects.filter(p=>p.id!=='piano')) {
    const [w,h]=part.size;
    assert.ok(['sphere','torus','cylinder'].includes(part.shape));
    const offset=distance(part.center,camera.camera.target);
    if (part.shape==='cylinder') {
      assert.deepEqual(part.rotation??[0,0,0],[0,0,0]);
      near(offset,Math.abs(part.center[1]-camera.camera.target[1]));
    }
    const extent=part.shape==='cylinder'?Math.hypot(w/2,offset+h/2):offset+w/2;
    assert.ok(extent<=camera.lens.focusRadiusM,part.id);
  }
  assert.equal(result.objects,15);
  assert.equal(result.frames,360);
});
