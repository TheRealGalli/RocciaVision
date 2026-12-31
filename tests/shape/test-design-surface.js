import assert from 'node:assert/strict'
import {designArea,sampleDesign} from '../../engine/design-surface.js'

function near(v,target,eps=1e-5){
 if(!(Math.abs(v-target)<eps))assert.fail(v+' != '+target+' within '+eps)
}
// Non-axis-aligned orthonormal frame. Local Y, the cylinder axis, is oblique.
const axes=[[.6,.8,0],[-.64,.48,.6],[.48,-.36,.8]]
const solid={axes,center:[-13,11,45],color:'#8033dd',metal:.42}
const parts=[
 {...solid,name:'box',part:0,size:[4,10,7]},
 {...solid,name:'ring',part:3,radius:5,height:7,innerRadius:3},
 {...solid,name:'pin',part:42,radius:3,height:9,innerRadius:0},
 {...solid,name:'ball',part:0xffffff,radius:6}
]
const areas=[276,144*Math.PI,72*Math.PI,144*Math.PI]
parts.forEach((s,i)=>near(designArea(s),areas[i],1e-10))
near(designArea({radius:5,height:7}),120*Math.PI)
const copy=structuredClone(parts),n=65536
const cloud=sampleDesign(parts,n)
assert.ok(cloud instanceof Float32Array)
assert.equal(cloud.length,12*n)
assert.deepEqual(cloud.subarray(0,12*1031),sampleDesign(parts,1031))
assert.deepEqual(sampleDesign(parts,n),cloud)
assert.deepEqual(parts,copy)

const counts=new Map(),moments=new Map()
function track(label,v){
 counts.set(label,1+(counts.get(label)||0))
 moments.set(label,v+(moments.get(label)||0))
}
for(let j=0;j<cloud.length;j+=12){
 const [x,y,z]=axes.map(axis=>axis.reduce((a,c,i)=>a+c*(cloud[j+i]-solid.center[i]),0))
 const [nx,ny,nz]=axes.map(axis=>axis[0]*cloud[j+4]+axis[1]*cloud[j+5]+axis[2]*cloud[j+6])
 near(Math.hypot(nx,ny,nz),1,1e-6)
 near(cloud[j+3],1)
 near(cloud[j+7],.42)
 near(cloud[j+8],128/255);near(cloud[j+9],51/255);near(cloud[j+10],221/255)
 const id=cloud[j+11]
 if(id===0){
  const pos=[x,y,z],normal=[nx,ny,nz],size=parts[0].size
  const k=normal.findIndex(t=>Math.abs(t)>.99)
  near(pos[k],Math.sign(normal[k])*size[k]/2)
  assert.ok(pos.every((v,i)=>Math.abs(v)<=size[i]/2+1e-5))
  track('face'+k+Math.sign(normal[k]),pos[(k+1)%3]/size[(k+1)%3])
 }else if(id===3||id===42){
  const {height,radius,innerRadius}=parts[id===3?1:2]
  const rho=Math.hypot(x,z)
  assert.ok(Math.abs(y)<=height/2+1e-5&&rho<=radius+1e-5&&rho>=innerRadius-1e-5)
  if(Math.abs(ny)>.99){
   near(y,ny*height/2)
   track('cap'+id+Math.sign(ny),(rho*rho-innerRadius**2)/(radius**2-innerRadius**2))
  }else{
   const sign=Math.sign(x*nx+z*nz)
   near(rho,sign>0?radius:innerRadius)
   near(x,sign*rho*nx);near(z,sign*rho*nz);near(ny,0)
   track('wall'+id+sign,y/height)
  }
 }else{
  assert.equal(id,0xffffff)
  near(x,6*nx);near(y,6*ny);near(z,6*nz)
  track('sphere',ny*ny)
 }
}
const total=areas.reduce((s,a)=>s+a)
function verify(label,area,mean=0){
 const count=counts.get(label)
 near(count,n*area/total,10)
 near(moments.get(label)/count,mean,.004)
}
for(const s of [-1,1]){
 verify('face0'+s,70);verify('face1'+s,28);verify('face2'+s,40)
 verify('cap3'+s,16*Math.PI,.5);verify('cap42'+s,9*Math.PI,.5)
}
verify('wall31',70*Math.PI);verify('wall3-1',42*Math.PI)
verify('wall421',54*Math.PI);verify('sphere',144*Math.PI,1/3)

// Resize every component and change its orientation, position and material.
// At every common row both poses should evaluate the same chart coordinates.
const resized=[{size:[15,3,7]},{radius:9,innerRadius:2,height:4},{radius:7,height:18},{radius:2}]
const pose=parts.map((p,i)=>({...p,...resized[i],center:[1,2,3],axes:[[1,0,0],[0,1,0],[0,0,1]],color:'#113355',metal:.8}))
const samples=8192,paired=sampleDesign(pose,samples,parts)
assert.deepEqual(sampleDesign(parts,samples,parts),cloud.subarray(0,samples*12))
assert.deepEqual(sampleDesign(pose,111,parts),paired.subarray(0,111*12))
for(let j=0;j<paired.length;j+=12){
 const id=cloud[j+11],i=parts.findIndex(p=>p.part===id)
 assert.equal(paired[j+11],id)
 near(paired[j+7],.8);near(paired[j+8],17/255)
 const a=parts[i],b=pose[i]
 const pos=axes.map(axis=>axis.reduce((s,c,k)=>s+c*(cloud[j+k]-a.center[k]),0))
 const target=b.center.map((c,k)=>paired[j+k]-c)
 for(let k=0;k<3;k++)near(paired[j+4+k],axes[k].reduce((s,c,q)=>s+c*cloud[j+4+q],0))
 if(a.size){
  for(let k=0;k<3;k++)near(pos[k]/a.size[k],target[k]/b.size[k])
 }else if(a.height){
  near(pos[1]/a.height,target[1]/b.height)
  const r=Math.hypot(pos[0],pos[2]),s=Math.hypot(target[0],target[2])
  // Equal azimuth, including points arbitrarily close to a solid cap centre.
  near((pos[0]*target[2]-pos[2]*target[0])/b.radius,0)
  assert.ok(pos[0]*target[0]+pos[2]*target[2]>0)
  near((r*r-a.innerRadius**2)/(a.radius**2-a.innerRadius**2),
       (s*s-b.innerRadius**2)/(b.radius**2-b.innerRadius**2))
 }else{
  for(let k=0;k<3;k++)near(pos[k]/a.radius,target[k]/b.radius)
 }
}
for(const bad of [null,parts.slice(1),parts.toReversed()])assert.throws(()=>sampleDesign(pose,100,bad),/reference/)
for(const change of [{name:'other'},{part:4},{height:undefined},{innerRadius:0},{size:[1,1,1]}]){
 const invalid=parts.slice()
 invalid[1]={...parts[1],...change}
 assert.throws(()=>sampleDesign(pose,100,invalid),/reference mismatch/)
}

// A part too small to affect the cumulative sum still owns a prefix row.
const many=Array.from({length:256},(_,part)=>({...solid,part,radius:part?1e-8:100}))
const sparse=sampleDesign(many,256)
for(let i=0;i<many.length;i++)assert.equal(sparse[12*i+11],i)
for(const bad of [99,100.5,NaN,2000001])assert.throws(()=>sampleDesign(parts,bad),/particles/)
assert.throws(()=>sampleDesign(many,255),/per part/)
assert.throws(()=>sampleDesign([],100),/parts/)
assert.throws(()=>sampleDesign([...many,solid],257),/parts/)
console.log('Design surfaces OK · rotated faces, bores, annuli, solids, area, paired poses, stable prefixes and 256 IDs')
