import { add, sub, mul, norm, dot, unit, rad, twist, rail, sight, rotation } from './camera/rail.js';
import { diagnose, loopReport } from './camera/diagnostics.js';

export const info = {
  description: 'Binari camera 3D, bersaglio, ottiche, fotografia e continuità in metri e secondi.',
  example: { rail:[[0,1,6],[1,1.2,5],[2,1,4]], camera:{target:[0,1,0]},
    lens:{focalMm:50}, dollyZoom:true, duration:1, fps:4 }
};

function check(ok, message) { if (!ok) throw new RangeError(message); }
function read(obj,key,path) {
  const d=Object.getOwnPropertyDescriptor(obj,key);
  check(d?.enumerable && 'value' in d && d.value!==undefined, path+' deve essere un dato JSON');
  return d.value;
}
function object(v,keys,path) {
  check(v && typeof v==='object' && !Array.isArray(v) && [null,Object.prototype].includes(Object.getPrototypeOf(v)),
    path+' deve essere un oggetto JSON');
  const result=Object.create(null);
  for (const k of Reflect.ownKeys(v)) {
    check(keys.includes(k),path+'.'+String(k)+' non ammesso');
    result[k]=read(v,k,path+'.'+k);
  }
  return result;
}
function array(v,min,max,path) {
  check(Array.isArray(v) && v.length>=min && v.length<=max && Reflect.ownKeys(v).length===v.length+1,
    path+' richiede un array di '+min+'–'+max+' elementi');
  return Array.from({length:v.length},(_,i)=>read(v,i,path+'['+i+']'));
}
function num(v,min,max,path) {
  check(Number.isFinite(v) && v>=min && v<=max,path+' deve essere un numero finito tra '+min+' e '+max);
  return v===0 ? 0 : v;
}
const vec=(v,path)=>array(v,3,3,path).map(x=>num(x,-1e6,1e6,path));
const track=(v,point,path)=>v===undefined ? [point] : array(v,2,64,path).map((p,i)=>vec(p,path+'['+i+']'));
const opt=(v,def)=>v===undefined ? def : v;
function curve(v,min,max,path) {
  const [a,b]=Array.isArray(v) ? array(v,2,2,path) : [v,v];
  num(a,min,max,path); num(b,min,max,path);
  return u=>u===1 ? b : a+(b-a)*u;
}
function gateFor(raw) {
  const {widthMm=36,heightMm=24,aspect:ratio,fit='crop'}=
    object(opt(raw,{}),['widthMm','heightMm','aspect','fit'],'gate');
  num(widthMm,1,300,'gate.widthMm'); num(heightMm,1,300,'gate.heightMm');
  const aspect=num(opt(ratio,widthMm/heightMm),.1,10,'gate.aspect');
  check(['crop','horizontal','vertical','overscan'].includes(fit),'gate.fit non valido');
  const byWidth=widthMm/aspect;
  const h=fit==='crop' ? Math.min(heightMm,byWidth) : fit==='overscan' ? Math.max(heightMm,byWidth)
    : fit==='horizontal' ? byWidth : heightMm;
  return {widthMm,heightMm,aspect,fit,activeMm:[h*aspect,h]};
}
function lensFor(raw,gate,fov,fps,lock,start,duration) {
  const {focalMm,fStop=4,focusM,cocMm=.03,iso=100,shutterSeconds}=raw;
  check(fov===undefined || focalMm===undefined,'Specificare solo camera.fov oppure lens.focalMm');
  check(!lock || !Array.isArray(focalMm),'dollyZoom richiede una focale iniziale singola');
  const [w,h]=gate.activeMm;
  const fromFov=fov===undefined ? 50 : h/(2*Math.tan(num(fov,.1,179.9,'camera.fov')*rad/2));
  const focal=curve(opt(focalMm,fromFov),.01,1e5,'lens.focalMm');
  const radius=num(opt(raw.focusRadiusM,0),0,1e6,'lens.focusRadiusM');
  check(!radius || focusM===undefined,'Usare focusRadiusM oppure focusM');
  const focus=focusM===undefined ? null : curve(focusM,1e-6,1e8,'lens.focusM');
  num(cocMm,.0001,1,'lens.cocMm'); num(fStop,.1,256,'lens.fStop');
  num(iso,1,1e7,'lens.iso');
  check(shutterSeconds===undefined || raw.shutterAngle===undefined,'Usare shutterSeconds oppure shutterAngle');
  const degrees=num(opt(raw.shutterAngle,180),.01,360,'lens.shutterAngle');
  const exposureSeconds=shutterSeconds===undefined ? degrees/360/fps :
    num(shutterSeconds,1e-6,duration ? 1/fps : 3600,'lens.shutterSeconds');
  const shutterAngle=shutterSeconds===undefined ? degrees : duration ? exposureSeconds*fps*360 : null;
  const ev100=Math.log2(fStop*fStop/exposureSeconds*100/iso);
  function at(u,distanceM) {
    const f=num(lock ? focal(0)*(distanceM/start) : focal(u),.01,1e5,'focale calcolata (mm)');
    // Equal blur at the near and far depth bounds: harmonic mean.
    check(distanceM>radius,'focusRadiusM raggiunge o supera la camera');
    const focusM=focus ? focus(u) : distanceM-radius*(radius/distanceM);
    check(focusM>f/1000,'Distanza di fuoco (m) insufficiente per la focale a progresso '+u);
    const K=f*f/(fStop*cocMm)/1000, delta=focusM-f/1000;
    const fov=2*Math.atan(h/(2*f))/rad;
    return {fov,focalMm:f,focusM,horizontalFov:2*Math.atan(w/(2*f))/rad,
      frameM:[w*distanceM/f,h*distanceM/f],hyperfocalM:K+f/1000,
      nearM:focusM*K/(K+delta),farM:delta>=K ? null : focusM*K/(K-delta)};
  }
  return {at,radius,exposure:{fStop,cocMm,iso,shutterAngle,exposureSeconds,ev100}};
}
const cameraKeys=['eye','target','up','fov'];
function previousCamera(raw) {
  const c=object(raw,cameraKeys,'previous');
  const eye=vec(c.eye,'previous.eye'), target=vec(c.target,'previous.target');
  const up=unit(vec(c.up,'previous.up')), f=unit(sub(target,eye));
  return {eye,target,up:unit(sub(up,mul(f,dot(f,up)))),fov:num(c.fov,1e-6,179.999999,'previous.fov')};
}

export function run(input) {
  const cfg=object(input,['camera','rail','targetRail','dolly','dollyZoom','roll','lens','gate',
    'duration','fps','path','easing','previous','limits','loop','diagnostics','horizon'],'input');
  const {camera={},fps=24,path='smooth',easing='c2',dollyZoom=false,roll=0,loop=false,horizon='transport'}=cfg;
  const c=object(camera,cameraKeys,'camera');
  check(['smooth','linear','periodic'].includes(path),'path deve essere smooth, linear o periodic');
  check(path!=='periodic' || loop,'path periodic richiede loop:true');
  check(['transport','fixed'].includes(horizon),'horizon deve essere transport o fixed');
  const fixed=horizon==='fixed';
  check(['linear','smooth','c2'].includes(easing),'easing deve essere linear, smooth o c2');
  check(cfg.diagnostics===undefined || typeof cfg.diagnostics==='boolean','diagnostics deve essere booleano');
  check(typeof loop==='boolean','loop deve essere booleano');
  check(typeof dollyZoom==='boolean','dollyZoom deve essere booleano');
  check(!('rail' in cfg && 'eye' in c),'Usare rail oppure camera.eye');
  check(!('targetRail' in cfg && 'target' in c),'Usare targetRail oppure camera.target');
  num(fps,1,240,'fps');
  const gate=gateFor(cfg.gate);
  const lens=object(opt(cfg.lens,{}),['focalMm','fStop','focusM','cocMm','iso','shutterAngle','shutterSeconds','focusRadiusM'],'lens');
  if (loop) {
    for (const pair of [cfg.dolly,lens.focalMm,lens.focusM])
      check(!Array.isArray(pair) || read(pair,0,'loop')===read(pair,1,'loop'),'loop richiede estremi uguali per distanza, focale e fuoco');
  }
  const moving=cfg.rail!==undefined || cfg.targetRail!==undefined ||
    [roll,cfg.dolly,lens.focalMm,lens.focusM].some(Array.isArray);
  const duration=num(opt(cfg.duration,moving?1:0),0,3600,'duration');
  check(duration===0 ? !moving : duration>=1e-4,'Durata insufficiente per il movimento');
  const total=duration*fps, intervals=Math.ceil(total-1e-10);
  check(intervals<=4096,'Superato il limite di 4097 campioni');
  const previous=cfg.previous===undefined ? null : previousCamera(cfg.previous);
  const extraLimits=['frameDriftPct','timingEyeErrorM','timingFrameErrorPct','timingUpErrorDeg'];
  const limits=object(opt(cfg.limits,{}),['speedMps','angularDegS','accelerationMps2','focalMmS','focusDioptersS',...extraLimits],'limits');
  for (const key of Object.keys(limits)) num(limits[key],0,1e12,'limits.'+key);
  const eyeRail=rail(track(cfg.rail,vec(opt(c.eye,[0,0,5]),'camera.eye'),'rail'),path!=='linear',loop,path==='periodic');
  const targetRail=rail(track(cfg.targetRail,vec(opt(c.target,[0,0,0]),'camera.target'),'targetRail'),path!=='linear',loop,path==='periodic');
  const preferred=unit(vec(opt(c.up,previous?.up ?? [0,1,0]),'camera.up'));
  const look=sight(eyeRail,targetRail,preferred,fixed);
  const dolly=cfg.dolly===undefined ? null : curve(cfg.dolly,1e-6,1e6,'dolly');
  const rollAt=curve(roll,-3600,3600,'roll');
  check(!fixed || (rollAt(0)===0 && rollAt(1)===0),'horizon fixed richiede roll nullo');
  let loopCorrectionDeg=0;
  if (loop && !fixed) {
    check((rollAt(1)-rollAt(0))%360===0,'loop richiede giri interi di roll');
    // Parallel transport around a closed path can rotate the horizon.
    // Spread the inverse twist over the arc rather than snapping at the seam.
    const preview=sight(eyeRail,targetRail,preferred,fixed);
    const begin=preview.at(0,0), end=preview.at(1,0);
    loopCorrectionDeg=twist(end.up,begin.up,begin.forward);
  }
  const start=dolly ? dolly(0) : norm(sub(eyeRail.at(0),targetRail.at(0)));
  const optics=lensFor(lens,gate,c.fov,fps,dollyZoom,start,duration);
  const samples=[], warnings=[];
  if (look.fallback) warnings.push('up parallelo alla vista iniziale, scelto un asse ortogonale');
  let maxSpeedMps=0, maxAngularDegS=0, maxAccelerationMps2=0, travelledM=0;
  let maxFocalMmS=0, maxFocusDioptersS=0;
  let lastVelocity=null, lastDt=0, undersampled=false;
  function poseAt(time,basis) {
    const t=duration ? time/duration : 0;
    const u=Math.min(1,Math.max(0,easing==='linear' ? t : easing==='smooth' ? t*t*(3-2*t)
      : t*t*t*(10+t*(6*t-15))));
    const rollDeg=rollAt(u)+loopCorrectionDeg*u;
    const {forward,up}=basis.at(u,rollDeg);
    const target=targetRail.at(u);
    const eye=dolly ? add(target,mul(forward,-dolly(u))) : eyeRail.at(u);
    const distanceM=norm(sub(eye,target));
    const {fov,...photo}=optics.at(u,distanceM);
    return {progress:u,camera:{eye,target,up,fov},rollDeg,distanceM,...photo};
  }
  for (let frame=0;frame<=intervals;frame++) {
    const time=frame===intervals ? duration : frame/fps;
    const sample=poseAt(time,look);
    const {camera,rollDeg}=sample, eye=camera.eye;
    const prev=samples.at(-1);
    if (prev) {
      const dt=time-prev.time, delta=sub(eye,prev.camera.eye), velocity=mul(delta,1/dt);
      travelledM+=norm(delta);
      maxSpeedMps=Math.max(maxSpeedMps,norm(velocity));
      maxFocalMmS=Math.max(maxFocalMmS,Math.abs(sample.focalMm-prev.focalMm)/dt);
      maxFocusDioptersS=Math.max(maxFocusDioptersS,Math.abs(1/sample.focusM-1/prev.focusM)/dt);
      const rollStep=Math.abs(rollDeg-prev.rollDeg);
      if (rollStep>=180) undersampled=true;
      maxAngularDegS=Math.max(maxAngularDegS,rotation(prev.camera,camera)/dt,rollStep/dt);
      if (lastVelocity) maxAccelerationMps2=Math.max(maxAccelerationMps2,2*norm(sub(velocity,lastVelocity))/(lastDt+dt));
      lastVelocity=velocity;
      lastDt=dt;
    }
    samples.push({frame,time,...sample});
  }
  const first=samples[0].camera;
  const join=previous ? {eyeGapM:norm(sub(first.eye,previous.eye)),targetGapM:norm(sub(first.target,previous.target)),
    rotationDeg:rotation(first,previous),fovGapDeg:Math.abs(first.fov-previous.fov)} : null;
  if (join && Object.values(join).some(x=>x>1e-7)) warnings.push('Discontinuità con la camera precedente');
  if (undersampled) warnings.push('Roll di almeno 180° tra campioni, aumentare fps');
  const measures={speedMps:maxSpeedMps,angularDegS:maxAngularDegS,accelerationMps2:maxAccelerationMps2,
    focalMmS:maxFocalMmS,focusDioptersS:maxFocusDioptersS};
  const motion={loopCorrectionDeg,railLengthM:eyeRail.length,targetLengthM:targetRail.length,travelledM,maxSpeedMps,
    maxAccelerationMps2,maxAngularDegS,maxFocalMmS,maxFocusDioptersS,minRailSeparationM:look.min};
  if (cfg.diagnostics || optics.radius || extraLimits.some(k=>k in limits)) {
    const probe=sight(eyeRail,targetRail,preferred,fixed);
    motion.diagnostics=diagnose(samples,gate,optics.exposure,time=>poseAt(time,probe),warnings,optics.radius,
      fixed ? limits.timingUpErrorDeg : undefined);
    if (loop && duration) {
      const seam=loopReport(samples,duration,fps,warnings);
      motion.diagnostics.loop=seam;
      if (seam.wrapAccelerationMps2!==null && seam.wrapAccelerationMps2>motion.maxAccelerationMps2)
        measures.accelerationMps2=motion.maxAccelerationMps2=seam.wrapAccelerationMps2;
    }
    const {framing,timing}=motion.diagnostics;
    Object.assign(measures,{frameDriftPct:framing.driftPct.value,timingEyeErrorM:timing.eyeErrorM.value,
      timingFrameErrorPct:timing.frameErrorPct.value,timingUpErrorDeg:timing.upErrorDeg.value});
  }
  for (const key of Object.keys(measures)) {
    if (key in limits && measures[key]>limits[key]*(1+1e-10)+1e-10) warnings.push('Superato limits.'+key);
  }
  return {duration,fps,gate,exposure:optics.exposure,samples,motion,join,warnings};
}
