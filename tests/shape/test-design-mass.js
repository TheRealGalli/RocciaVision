import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'

const full=design=>design3d({design,detail:'full'})
const near=(x,y,tol=2e-12)=>assert(Number.isFinite(x)&&Math.abs(x-y)<=tol*Math.max(1e-25,Math.abs(y)),x+' != '+y)
const vector=(a,b)=>a.forEach((v,i)=>near(v,b[i]))
const origin=[0,0,0]
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
function verify({inertiaTensor:T,principalMoments:I,principalAxes:A}){
 const scale=Math.max(...I)
 assert(I.every(v=>Number.isFinite(v)&&v>0))
 near(dot(cross(A[0],A[1]),A[2]),1)
 for(let j=0;j<3;j++){
  near(dot(A[j],A[j]),1)
  for(let k=0;k<3;k++){
   assert.equal(T[j][k],T[k][j])
   assert(Math.abs(dot(T[k],A[j])-I[j]*A[j][k])<scale*1e-10)
  }
 }
}

// Identical solids in different input units and unrelated particle frames.
for(const [unit,S] of [['m',1],['cm',100],['mm',1000]]){
 const cube={unit,frame:{center:origin,span:3*S},
  parts:[{name:'a',at:[S,0,0],size:[.1*S,.1*S,.1*S],density:1000}]}
 const model=full(cube),part=model.parts[0]
 near(part.volumeM3,.001)
 near(part.volume,(S*.1)**3)
 near(part.mass,1)
 vector(part.centerOfMass,[1,0,0])
 vector(part.principalMoments,Array(3).fill(1/600))
 near(model.massProperties.mass,1)
 assert.equal(model.massProperties.complete,true)
 verify(model.massProperties)
 const tube={unit,parts:[{name:'tube',radius:.1*S,innerRadius:.08*S,height:.4*S,
  density:2700,rotate:[0,0,90],at:origin}]}
 const t=full(tube),m=Math.PI*(.1**2-.08**2)*.4*2700
 const axial=m*(.1**2+.08**2)/2,side=m*(3*(.1**2+.08**2)+.4**2)/12
 near(t.parts[0].mass,m)
 vector(t.parts[0].principalMoments,[side,axial,side])
 vector(t.massProperties.inertiaTensor.map((r,k)=>r[k]),[axial,side,side])
 verify(t.massProperties)
 const solid=full({...tube,parts:[{...tube.parts[0],innerRadius:0}]}).parts[0]
 near(solid.principalMoments[1],solid.mass*.1**2/2)
 const ball=full({unit,parts:[{name:'ball',radius:.5*S,at:origin,density:10}]}).parts[0]
 near(ball.mass,10*Math.PI/6)
 vector(ball.principalMoments,Array(3).fill(ball.mass/10))
}

// A pair of cubes, one three times as dense. Parallel-axis contributions
// are 0.75*(2²+1²) about Z and -0.75*2*1 in the XY entry.
const pair={unit:'m',params:{rho:1},audit:true,parts:[
 {name:'box',repeat:2,size:[1,1,1],density:'rho*(1+2*i)',at:['2*i','i',0]}]}
const pairResult=full(pair)
const total=pairResult.massProperties
assert.equal(total.overlapCheck,'passedWithinTolerance')
vector(pairResult.parts.map(p=>p.mass),[1,3])
near(total.mass,4)
vector(total.centerOfMass,[1.5,.75,0])
near(total.sumVolumeM3,2)
vector(total.inertiaTensor[0],[4/6+.75,-1.5,0])
vector(total.inertiaTensor[1],[-1.5,4/6+3,0])
vector(total.inertiaTensor[2],[0,0,4/6+3.75])
verify(total)
const translated=structuredClone(pair)
translated.parts[0].at=['8e8+2*i','-7e8+i',4000]
assert.deepEqual(full(translated).massProperties.inertiaTensor,total.inertiaTensor)
assert.deepEqual(design3d({design:pair,detail:'summary'}).massProperties,total)

// A small rotated fitting must keep its principal directions at SI scale.
const rotated={unit:'mm',parts:[{name:'block',at:origin,size:[.25,.5,.75],rotate:[25,35,45],density:1000}]}
const r=full(rotated)
verify(r.massProperties)
vector(r.massProperties.principalMoments,r.parts[0].principalMoments.toReversed())
for(let i=0;i<3;i++)near(Math.abs(dot(r.massProperties.principalAxes[i],r.parts[0].axes[2-i])),1)

const frame={unit:'m',parts:[{name:'a',at:origin,radius:.1},{name:'b',at:[3,4,0],radius:.1}],
 members:[{name:'rod',a:'a',b:'b',radius:.1,innerRadius:.08,density:100,trim:[.1,.1]}]}
const partial=full(frame)
assert.equal(partial.massProperties.complete,false)
assert.deepEqual(partial.massProperties.missing,['a','b'])
assert(!('mass' in partial.parts[0])&&!('mass' in partial.massProperties))
assert(!('inertiaTensor' in partial.massProperties))
near(partial.parts[2].mass,4.8*Math.PI*.0036*100)
near(partial.massProperties.known.mass,partial.parts[2].mass)
vector(partial.massProperties.known.centerOfMass,[1.5,2,0])
verify(partial.massProperties.known)
const plain={unit:'m',parts:frame.parts}
assert.equal(full(plain).massProperties,undefined)
const withDensity={...plain,parts:plain.parts.map(p=>({...p,density:21}))}
assert.deepEqual(designCloud({design:plain},100),designCloud({design:withDensity},100))
const free=full({...pair,parts:[{...pair.parts[0],at:[null,0,0]}]})
assert.equal(free.massProperties,undefined)
assert.equal(free.parts[0].centerOfMass,undefined)
assert.equal(free.parts[0].mass,1)
const overlap={...pair,parts:[{...pair.parts[0],at:origin}]}
const failed=full(overlap)
assert.equal(failed.pass,false)
assert.equal(failed.massProperties.overlapCheck,'auditFailed')
assert.equal(failed.massProperties.mass,4)
assert.equal(failed.massProperties.model,'additive')
const ignored=full({...overlap,audit:{ignore:[{a:'box[0]',b:'box[1]'}]}})
assert.equal(ignored.massProperties.overlapCheck,'excludedPairs')
assert.equal(ignored.pass,true)
assert.equal(full({...overlap,audit:false}).massProperties.overlapCheck,'notChecked')
for(const density of [0,-1,null,'rho-rho',Infinity,'nope',false]){
 assert.throws(()=>full({...pair,parts:[{...pair.parts[0],density}]}),/density/)
}
console.log('design_3d mass OK · SI, tube, repeated parts, translated tensor, principal axes and missing density')
