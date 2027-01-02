import test from 'node:test';
import assert from 'node:assert/strict';
import {run,example} from '../../engine/studio11/grasp.js';

const near=(x,y,tol=1e-9)=>assert.ok(Math.abs(x-y)<=tol,`${x} ≠ ${y}`);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const norm=a=>Math.hypot(...a);
const distance=(a,b)=>norm(sub(a,b));
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const vector=(a,b)=>near(distance(a,b),0);
const simple={shoulder:[0,0,0],elbowPole:[0,1,0],wristTarget:[1,0,0],
  armLengths:[1,1],elbowLimitsDeg:[0,180],fingers:[]};
const finger={id:'a',base:[0,0,0],target:[2,0,0],lengths:[1,1]};
function poseChecks(p,input) {
  assert.deepEqual(JSON.parse(JSON.stringify(p)),p);
  near(distance(p.shoulder,p.elbow),input.armLengths[0]);
  near(distance(p.elbow,p.wrist),input.armLengths[1]);
  near(distance(p.wrist,input.wristTarget),p.wristErrorM);
  assert.equal(p.reachable,p.unreachable.length===0);
  assert.ok(p.segments.length<=22);
  for (const {a,b,radius} of p.segments) assert.ok(radius>0 && distance(a,b)>0);
  for (const v of Object.values(p.hand)) near(norm(v),1);
  near(dot(p.hand.forward,p.hand.up),0);
  near(dot(p.hand.forward,p.hand.across),0);
  near(dot(p.hand.up,p.hand.across),0);
  p.fingers.forEach((f,i)=>{
    const lengths=input.fingers[i].lengths;
    assert.equal(f.joints.length,lengths.length+1);
    const links=lengths.map((l,j)=>{
      const v=sub(f.joints[j+1],f.joints[j]);
      near(norm(v),l);
      return v;
    });
    f.flexDeg.forEach((d,j)=>near(dot(links[j],links[j+1])/(lengths[j]*lengths[j+1]),Math.cos(d*Math.PI/180)));
    near(distance(f.tip,f.target),f.errorM);
  });
}

test('strumento a cinque dita, esempio puro, serializzabile e deterministico',()=>{
  const saved=structuredClone(example), p=run(example);
  assert.deepEqual(example,saved);
  assert.deepEqual(p,run(example));
  poseChecks(p,example);
  assert.equal(p.reachable,true);
  assert.equal(p.segments.length,21);
  for (const f of p.fingers) vector(f.tip,f.target);
  vector(p.wrist,example.wristTarget);
  p.shoulder[0]=42;
  p.fingers[0].target[1]=100;
  assert.deepEqual(example,saved);
});

test('triangolo equilatero e scelta del semipiano del gomito',()=>{
  for (const sign of [-1,1]) {
    const p=run({...simple,elbowPole:[4,0,sign]});
    vector(p.elbow,[.5,0,sign*Math.sqrt(3)/2]);
    near(p.elbowDeg,120);
    vector(p.wrist,[1,0,0]);
  }
});

test('bersagli lontani, vicini, coincidenti e gomito bloccato',()=>{
  const far=run({...simple,wristTarget:[3,0,0]});
  vector(far.wrist,[2,0,0]);
  near(far.wristErrorM,1);
  assert.equal(far.unreachable[0].reason,'tooFar');
  const close=run({...simple,wristTarget:[.2,0,0],armLengths:[.5,1.5]});
  vector(close.wrist,[1,0,0]);
  near(close.wristErrorM,.8);
  assert.equal(close.unreachable[0].reason,'tooClose');
  const folded=run({...simple,wristTarget:[0,0,0]});
  vector(folded.elbow,[0,1,0]);
  vector(folded.wrist,[0,0,0]);
  assert.ok(folded.reachable);
  const locked=run({...simple,elbowLimitsDeg:[90,90]});
  near(locked.elbowDeg,90);
  near(norm(locked.wrist),Math.SQRT2);
  assert.equal(locked.wristReachable,false);
});

test('polso limitato e attacchi locali seguono il polso effettivo',()=>{
  const cfg={...simple,wristTarget:[3,0,0],handDirection:[0,1,0],wristMaxDeg:30,
    fingers:[{...finger,base:[.1,0,0]}]};
  const p=run(cfg);
  poseChecks(p,cfg);
  near(p.wristDeg,30);
  vector(p.hand.forward,[Math.sqrt(.75),.5,0]);
  vector(p.fingers[0].joints[0],[2+Math.sqrt(.75)*.1,.05,0]);
  assert.equal(p.unreachable[1].reason,'wristLimit');
  near(p.unreachable[1].errorDeg,60);
});

test('dito a due falangi, polo indipendente, contatto raggiunto',()=>{
  const p=run({...simple,fingers:[{...finger,pole:[1,0,-1]}]});
  vector(p.fingers[0].joints[1],[1.5,0,-Math.sqrt(.75)]);
  near(p.fingers[0].flexDeg[0],120);
  assert.ok(p.reachable);
  assert.equal(p.segments.length,4);
});

test('tre falangi, soluzione analitica e limiti accoppiati',()=>{
  const cfg={...simple,fingers:[{...finger,lengths:[1,1,1],limitsDeg:[[0,90],[0,90]],target:[3,0,0]}]};
  const p=run(cfg);
  poseChecks(p,cfg);
  const [a,b]=p.fingers[0].flexDeg;
  near(a,60); near(b,60);
  assert.ok(p.reachable);
});

test('dita fuori portata e vincoli minimi',()=>{
  const cfg={...simple,fingers:[{...finger,limitsDeg:[[0,60]]},
    {...finger,id:'b',limitsDeg:[[90,120]],target:[4,0,0]}]};
  const p=run(cfg);
  poseChecks(p,cfg);
  assert.deepEqual(p.unreachable.map(x=>[x.id,x.reason]),[['a','tooClose'],['b','tooFar']]);
  near(p.fingers[0].errorM,Math.sqrt(3)-1);
  near(p.fingers[1].errorM,3-Math.SQRT2);
});

test('poli collineari, direzione opposta e massimo di 22 segmenti',()=>{
  const cfg={...simple,elbowPole:[1,0,0],wristTarget:[2,0,0],handDirection:[-1,0,0],
    wristMaxDeg:90,palmNormal:[0,1,0],fingers:Array.from({length:5},(_,i)=>({
      ...finger,id:String(i),lengths:[1,1,1],base:[.1,0,0],target:[2,.1,0]}))};
  const p=run(cfg);
  poseChecks(p,cfg);
  assert.equal(p.segments.length,22);
  assert.deepEqual(p,run(cfg));
});

test('rifiuta valori non finiti, dati mancanti, dimensioni e limiti incoerenti',()=>{
  const bad=[null,[],{},...[
    {extra:true},{fingers:Array(6).fill(finger)},{fingers:[finger,finger]},
    {shoulder:[1,2]},{elbowPole:[0,1,NaN]},{wristTarget:[1,0,Infinity]},
    {armLengths:[0,1]},{armLengths:['1',1]},{armLengths:[1,1,1]},
    {handDirection:[0,0,0]},{palmNormal:null},{wristMaxDeg:null},{elbowLimitsDeg:null},
    {elbowLimitsDeg:[120,20]},{wristMaxDeg:181},{fingers:new Array(1)},
    ...[{id:''},{target:[1,2,3,4]},{base:[11,0,0]},{lengths:[.1]},
      {limitsDeg:[[0,181]]},{limitsDeg:[[0,90],[0,30]]},{lengths:[1,1,1],limitsDeg:[[0,100],[0,90]]}]
      .map(x=>({fingers:[{...finger,...x}]}))
  ].map(x=>({...simple,...x}))];
  for (const input of bad) assert.throws(()=>run(input),/grasp:/);
});

test('80 prese 3D deterministiche ai limiti della portata',()=>{
  for (let i=0;i<80;i++) {
    const a=i*.54;
    const cfg={...example,wristTarget:[.65*Math.cos(a),1.3+.38*Math.sin(a),.04*Math.sin(2*a)]};
    poseChecks(run(cfg),cfg);
  }
});
