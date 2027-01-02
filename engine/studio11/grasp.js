// Geometric arm and grasp pose. World positions in metres, flexion in degrees.
export const example = {
  shoulder:[0,1.30,0], wristTarget:[.48,1.10,0], elbowPole:[.2,.7,-.12],
  armLengths:[.30,.26], elbowLimitsDeg:[0,150],
  handDirection:[1,0,0], palmNormal:[0,1,0], wristMaxDeg:75,
  fingers:[
    {id:'pollice',base:[.04,-.015,.043],lengths:[.046,.035],target:[.575,1.042,.022],pole:[.55,.99,.06]},
    {id:'indice',base:[.083,0,.027],lengths:[.043,.025,.018],target:[.61,1.07,.027]},
    {id:'medio',base:[.087,0,.009],lengths:[.047,.028,.019],target:[.61,1.07,.009]},
    {id:'anulare',base:[.082,0,-.009],lengths:[.044,.026,.018],target:[.61,1.07,-.009]},
    {id:'mignolo',base:[.072,0,-.027],lengths:[.035,.021,.016],target:[.61,1.07,-.027]}
  ]
};

const rad=Math.PI/180, tolerance=1e-8;
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,s)=>a.map(x=>x*s);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>Math.hypot(...a);
const unit=a=>mul(a,1/norm(a)).map(x=>x===0?0:x);
function check(ok,msg) {
  if (!ok) throw new RangeError('grasp: '+msg);
}
function record(v,keys,name) {
  check(v && typeof v==='object' && !Array.isArray(v) &&
    [Object.prototype,null].includes(Object.getPrototypeOf(v)), name+' deve essere un oggetto JSON');
  for (const k in v) if (Object.hasOwn(v,k))
    check(keys.includes(k) && v[k]!==undefined,name+'.'+k+' non valido');
}
function number(v,lo,hi,name) {
  check(Number.isFinite(v) && v>=lo && v<=hi,name+' fuori intervallo ['+lo+', '+hi+']');
  return v===0?0:v;
}
function list(v,min,max,name,parse) {
  check(Array.isArray(v) && v.length>=min && v.length<=max,name+' richiede '+min+'..'+max+' elementi');
  return Array.from({length:v.length},(_,i)=>parse(v[i],name+'['+i+']'));
}
const vec=(v,name)=>list(v,3,3,name,(x,n)=>number(x,-10000,10000,n));
const lengthM=(v,n)=>number(v,.00001,10,n);
function direction(v,name) {
  const d=vec(v,name);
  check(norm(d)>1e-10,name+' deve avere direzione definita');
  return unit(d);
}
function interval(v,name) {
  const pair=list(v,2,2,name,(x,n)=>number(x,0,180,n));
  check(pair[0]<=pair[1],name+' richiede minimo ≤ massimo');
  return pair;
}

// Project a bend hint into the plane perpendicular to the reach axis.
// A collinear pole leaves the swivel free. Choose a stable Cartesian axis.
function side(axis,hint) {
  let n=cross(axis,hint);
  if (norm(n)<=1e-10*Math.max(1,norm(hint))) {
    const abs=axis.map(Math.abs), i=abs.indexOf(Math.min(...abs));
    n=cross(axis,[0,1,2].map(j=>i===j?1:0));
  }
  return unit(cross(n,axis));
}

// With cumulative flexion <= 180°, every pairwise cosine in squared
// reach is nonincreasing. Bisection therefore also handles locked joints.
function chain(root,target,hint,lengths,limits) {
  const delta=sub(target,root), distance=norm(delta);
  const axis=distance>1e-12 ? unit(delta) : side(norm(hint)>1e-12?unit(hint):[0,1,0],[1,0,0]);
  const bend=side(axis,hint);
  function planar(u) {
    const angles=limits.map(([lo,hi])=>lo+(hi-lo)*u);
    let angle=0, x=lengths[0], y=0;
    for (let i=0;i<angles.length;i++) {
      angle+=angles[i]*rad;
      x+=lengths[i+1]*Math.cos(angle);
      y+=lengths[i+1]*Math.sin(angle);
    }
    return {angles,x,y,reach:Math.hypot(x,y)};
  }
  const max=planar(0), min=planar(1);
  let pose;
  if (distance>=max.reach) pose=max;
  else if (distance<=min.reach) pose=min;
  else {
    let lo=0, hi=1;
    for (let i=0;i<54;i++) {
      const t=(lo+hi)/2;
      if (planar(t).reach>distance) lo=t;
      else hi=t;
    }
    pose=planar((lo+hi)/2);
  }
  // Rotate the resultant onto the requested ray while keeping the first
  // joint on the pole side. At full cancellation point the first link there.
  let a=pose.reach<1e-12 ? Math.PI/2 : Math.atan2(pose.y,pose.x);
  const joints=[root];
  for (let i=0;i<lengths.length;i++) {
    if (i) a-=pose.angles[i-1]*rad;
    const d=add(mul(axis,Math.cos(a)),mul(bend,Math.sin(a)));
    joints.push(add(joints[i],mul(d,lengths[i])));
  }
  const tip=joints.at(-1), errorM=norm(sub(tip,target));
  return {joints,tip,flexDeg:pose.angles,reachM:[min.reach,max.reach],
    errorM,reachable:errorM<=tolerance,reason:errorM<=tolerance?null:distance>max.reach?'tooFar':'tooClose'};
}

export function run(input) {
  record(input,['shoulder','wristTarget','elbowPole','armLengths','elbowLimitsDeg',
    'handDirection','palmNormal','wristMaxDeg','fingers'],'input');
  const shoulder=vec(input.shoulder,'shoulder'), wristTarget=vec(input.wristTarget,'wristTarget');
  const pole=vec(input.elbowPole,'elbowPole');
  const lengths=list(input.armLengths,2,2,'armLengths',lengthM);
  const elbowLimits=interval(input.elbowLimitsDeg===undefined?[0,150]:input.elbowLimitsDeg,'elbowLimitsDeg');
  const arm=chain(shoulder,wristTarget,sub(pole,shoulder),lengths,[elbowLimits]);
  const elbow=arm.joints[1], wrist=arm.tip, forearm=unit(sub(wrist,elbow));
  const desired=input.handDirection===undefined?forearm:direction(input.handDirection,'handDirection');
  const normal=direction(input.palmNormal===undefined?[0,1,0]:input.palmNormal,'palmNormal');
  const max=number(input.wristMaxDeg===undefined?80:input.wristMaxDeg,0,180,'wristMaxDeg');
  const angle=Math.atan2(norm(cross(forearm,desired)),dot(forearm,desired))/rad;
  const wristDeg=Math.min(max,angle), theta=wristDeg*rad;
  const forward=angle<=max?desired:unit(add(mul(forearm,Math.cos(theta)),mul(side(forearm,desired),Math.sin(theta))));
  const up=side(forward,normal), across=unit(cross(forward,up));
  const segments=[], unreachable=[];
  function link(a,b,radius) { segments.push({a,b,radius}); }
  link(shoulder,elbow,lengths[0]*.115);
  link(elbow,wrist,lengths[1]*.095);
  if (!arm.reachable) unreachable.push({part:'wrist',reason:arm.reason,errorM:arm.errorM});
  if (angle>max+1e-8) unreachable.push({part:'handDirection',reason:'wristLimit',errorDeg:angle-max});
  const ids=new Set();
  const fingers=list(input.fingers,0,5,'fingers',(f,n)=>{
    record(f,['id','base','target','lengths','limitsDeg','pole'],n);
    check(typeof f.id==='string' && f.id.length<=40 && f.id.trim() && !ids.has(f.id),n+'.id assente o duplicato');
    ids.add(f.id);
    const [x,y,z]=vec(f.base,n+'.base'), target=vec(f.target,n+'.target');
    const base=add(wrist,add(mul(forward,x),add(mul(up,y),mul(across,z))));
    const reach=Math.hypot(x,y,z);
    check(reach===0 || (reach>=1e-6 && reach<=10),n+'.base troppo vicino o distante dal polso');
    const bones=list(f.lengths,2,3,n+'.lengths',lengthM), count=bones.length-1;
    const ranges=f.limitsDeg===undefined ? (count===1?[[0,120]]:[[0,105],[0,70]])
      :list(f.limitsDeg,count,count,n+'.limitsDeg',interval);
    check(ranges.reduce((s,p)=>s+p[1],0)<=180,n+'.limitsDeg supera 180° complessivi');
    const hint=f.pole===undefined?up:sub(vec(f.pole,n+'.pole'),base);
    const solution=chain(base,target,hint,bones,ranges);
    if (!solution.reachable) unreachable.push({part:'finger',id:f.id,reason:solution.reason,errorM:solution.errorM});
    if (reach) link(wrist,base,Math.min(reach*.2,bones[0]*.23));
    bones.forEach((length,i)=>link(solution.joints[i],solution.joints[i+1],Math.min(length*.33,bones[0]*(.19-.025*i))));
    return {id:f.id,target,...solution};
  });
  return {shoulder,elbow,wrist,wristTarget,elbowDeg:arm.flexDeg[0],wristDeg,
    wristErrorM:arm.errorM,wristReachM:arm.reachM,wristReachable:arm.reachable,
    hand:{forward,up,across},fingers,segments,reachable:unreachable.length===0,unreachable};
}
