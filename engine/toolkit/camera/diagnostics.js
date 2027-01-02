import { filmFrames } from '../../solids/frame-count.js';
import { sub, mul, dot, norm, rad, rotation } from './rail.js';

const mix=(x,y,t)=>x+(y-x)*t;
const between=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
const project=(v,n)=>sub(v,mul(n,dot(v,n)));
const peak=()=>({value:0,time:0});
function update(stat,value,time) {
  if (value>stat.value) { stat.value=value; stat.time=time; }
}
function closest(a,b) {
  const d=sub(b,a), d2=dot(d,d);
  return d2 ? Math.max(0,Math.min(1,-dot(a,d)/d2)) : 0;
}

// Circle of confusion diameter at the target, with pupil radius in metres.
// The pupil and vertical FOV are separate linear tracks in solids/1.
function blur(distance,focus,focalMm,pupilM) {
  return 2000*pupilM*focalMm*Math.abs(distance-focus)/(distance*(1000*focus-focalMm));
}

/**
 * Inspect the sampled poses and the linear keys used by solids/timing.js.
 * No extra keys or scene data leave this function. Three probes per interval
 * are estimates. Check all relative-position chords for a zero ray or pole.
 */
export function diagnose(samples,gate,exposure,idealAt,warnings,radius=0,upTolerance=1e-5) {
  const first=samples[0], up=first.camera.up;
  const {cocMm,fStop}=exposure;
  const focus={blurMm:peak(),outside:0,firstMiss:null};
  const product=radius ? {radiusM:radius,blurMm:peak(),occupancyPct:peak(),firstMiss:null} : null;
  const framing={driftPct:peak()};
  const timing={
    varyingRoll:false, closestM:{value:first.distanceM,time:0}, poleTime:null,
    eyeErrorM:peak(),targetErrorM:peak(),frameErrorPct:peak(),upErrorDeg:peak(),
    blurMm:peak(),firstMiss:null,invalidFocusTime:null,probes:0
  };
  function inspect(actual,ideal,distance,focusM,focalMm,pupilM,time) {
    timing.probes++;
    update(timing.eyeErrorM,norm(sub(actual.eye,ideal.camera.eye)),time);
    update(timing.targetErrorM,norm(sub(actual.target,ideal.camera.target)),time);
    if (product && distance<=radius)
      throw new RangeError('focusRadiusM raggiunge la camera tra le chiavi lineari');
    if (distance<1e-8) return;
    const frameHeight=2*distance*Math.tan(actual.fov*rad/2);
    update(timing.frameErrorPct,100*Math.abs(frameHeight/ideal.frameM[1]-1),time);
    const ray=mul(sub(actual.target,actual.eye),1/distance);
    const projected=project(up,ray), desired=project(ideal.camera.up,ray);
    const a=norm(projected), b=norm(desired);
    if (a<1e-8) timing.poleTime ??= time;
    else if (b>1e-8) {
      const chord=norm(sub(mul(projected,1/a),mul(desired,1/b)));
      update(timing.upErrorDeg,2*Math.asin(Math.min(1,chord/2))/rad,time);
    }
    if (1000*focusM<=focalMm) { timing.invalidFocusTime ??=time; return; }
    if (product) {
      // The projection of a sphere subtends asin(radius / distance).
      const halfGate=Math.min(...gate.activeMm)/2;
      const span=Math.sqrt((distance-radius)*(distance+radius));
      update(product.occupancyPct,100*radius*focalMm/(halfGate*span),time);
      const worst=Math.max(blur(distance-radius,focusM,focalMm,pupilM),
        blur(distance+radius,focusM,focalMm,pupilM));
      update(product.blurMm,worst,time);
      if (worst>cocMm*(1+1e-10)) product.firstMiss ??=time;
    }
    const c=blur(distance,focusM,focalMm,pupilM);
    update(timing.blurMm,c,time);
    if (c>cocMm*(1+1e-10)) timing.firstMiss ??=time;
  }

  for (let i=0;i<samples.length;i++) {
    const s=samples[i], prev=samples[i-1];
    const {camera,distanceM,focusM,focalMm,time}=s;
    const pupilM=focalMm/(2000*fStop);
    const c=blur(distanceM,focusM,focalMm,pupilM);
    update(focus.blurMm,c,time);
    if (c>cocMm*(1+1e-10)) { focus.outside++; focus.firstMiss ??=time; }
    update(framing.driftPct,100*Math.abs(s.frameM[1]/first.frameM[1]-1),time);
    if (s.rollDeg!==first.rollDeg) timing.varyingRoll=true;
    if (prev) {
      const a=prev.camera, b=camera;
      const r0=sub(a.target,a.eye), r1=sub(b.target,b.eye);
      const t=closest(r0,r1), d=norm(between(r0,r1,t));
      if (product && d<=radius)
        throw new RangeError('focusRadiusM raggiunge la camera tra le chiavi lineari');
      if (d<timing.closestM.value) timing.closestM={value:d,time:mix(prev.time,time,t)};
      const p=closest(project(r0,up),project(r1,up));
      const ray=between(r0,r1,p);
      if (norm(ray)>=1e-8 && norm(project(ray,up))<1e-8*norm(ray))
        timing.poleTime ??=mix(prev.time,time,p);
      for (const fraction of [.25,.5,.75]) {
        const at=mix(prev.time,time,fraction);
        const actual={eye:between(a.eye,b.eye,fraction),target:between(a.target,b.target,fraction),
          fov:mix(a.fov,b.fov,fraction)};
        const focal=gate.activeMm[1]/(2*Math.tan(actual.fov*rad/2));
        const pupil=mix(prev.focalMm,focalMm,fraction)/(2000*fStop);
        inspect(actual,idealAt(at),norm(sub(actual.target,actual.eye)),
          mix(prev.focusM,focusM,fraction),focal,pupil,at);
      }
    }
    inspect(camera,s,distanceM,focusM,focalMm,pupilM,time);
  }
  if (focus.outside) warnings.push('Bersaglio fuori fuoco in '+focus.outside+' campioni');
  if (timing.firstMiss!==null && !focus.outside) warnings.push('Bersaglio fuori fuoco tra le chiavi lineari');
  if (timing.varyingRoll) warnings.push('solids/1 rifiuta il roll variabile');
  if (timing.closestM.value<1e-8) warnings.push('Mira degenere tra le chiavi lineari');
  if (timing.poleTime!==null) warnings.push('Vista parallela all’asse up fisso di solids/1');
  if (timing.invalidFocusTime!==null) warnings.push('Fuoco non valido durante l’interpolazione lineare');
  if (!timing.varyingRoll && timing.upErrorDeg.value>upTolerance)
    warnings.push('L’asse up fisso di solids/1 modifica l’orizzonte');
  if (product) {
    if (product.firstMiss!==null) warnings.push('Profondità del prodotto oltre il limite di fuoco');
    if (product.occupancyPct.value>100) warnings.push('Ingombro del prodotto oltre il fotogramma');
    return {focus,framing,timing,product};
  }
  return {focus,framing,timing};
}

// A loop exports frames 0..N-1. Key N is for interpolation, not a held frame.
// The last visible pose must be one step away from the first, not a duplicate.
export function loopReport(samples,duration,fps,warnings) {
  const count=filmFrames({duration,fps}), end=samples.at(-1), first=samples[0], last=samples[count-1];
  const integral=Math.abs(duration*fps-count)<=1e-10;
  const seam={
    frames:count,firstFrame:0,lastFrame:last.frame,lastTime:last.time,closingKey:end.frame,
    integral,closureM:norm(sub(first.camera.eye,end.camera.eye)),
    closureDeg:rotation(first.camera,end.camera),focusGapM:Math.abs(first.focusM-end.focusM),
    focalGapMm:Math.abs(first.focalMm-end.focalMm),
    wrapStepM:norm(sub(first.camera.eye,last.camera.eye)),
    wrapStepDeg:rotation(last.camera,first.camera),velocityGapMps:null,wrapAccelerationMps2:null
  };
  if (!integral) warnings.push('Loop con durata frazionaria, scegliere un numero intero di fotogrammi');
  if (count<3) warnings.push('Loop con meno di tre fotogrammi, raccordo non misurabile');
  if (integral && count>=3) {
    // One-sided second-order velocities, using displacements to avoid
    // cancellation when operating far from the origin.
    function slope(i,sign) {
      const delta=k=>sub(samples[i+k*sign].camera.eye,samples[i].camera.eye);
      return mul(sub(mul(delta(1),4),delta(2)),sign*fps/2);
    }
    seam.velocityGapMps=norm(sub(slope(0,1),slope(count,-1)));
    const into=sub(first.camera.eye,last.camera.eye), out=sub(samples[1].camera.eye,first.camera.eye);
    seam.wrapAccelerationMps2=norm(sub(out,into))*fps*fps;
    const adjacent=Math.max(norm(into),norm(out))*fps;
    if (seam.velocityGapMps>Math.max(1e-6,adjacent*.1))
      warnings.push('Raccordo del loop con variazione di velocità, controllare tangenti e frequenza');
  }
  return seam;
}
