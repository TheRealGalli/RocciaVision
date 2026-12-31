import assert from 'node:assert/strict'
import {cloud} from '../../engine/cloud.js'
import {parametricCloud} from '../../engine/parametric-cloud.js'

const plane={position:['u','v',0]}
const test={params:{gain:2},grid:16,parametric:[
 {position:['gain*u^6','v','0'],color:['u','v',.25],metal:'u',light:'1-v',part:7},
 {...plane,position:['gain*u','v',1],params:{gain:1},flip:true,color:'#2244cc'}
]}
const n=30000,d=parametricCloud(test,n),bins=new Uint32Array(10)
assert(d instanceof Float32Array&&d.length===12*n&&d.every(Number.isFinite))
assert.deepEqual(d.slice(0,12000),parametricCloud(test,1000))
assert.deepEqual(d.slice(0,12000),await cloud({scene:test},1000))
assert.deepEqual(d.slice(0,12000),await cloud(test,1000))
let front=0,back=0
for(let k=0;k<d.length;k+=12){
 const [x,y,z,light,nx,ny,nz,metal,r,g,b,id]=d.subarray(k,k+12)
 assert(Math.abs(nx)+Math.abs(ny)<1e-6&&Math.abs(nz)===1)
 assert(Math.abs(y)<=225)
 if(id===7){
  front++
  assert(nz===1&&z===-225)
  assert(Math.abs(x+450-900*r**6)<.00025)
  assert(Math.abs(y+225-450*g)<.00005)
  assert(Math.abs(light+g-1)<1e-6&&metal===r&&b===.25)
  bins[Math.min(9,Math.floor((x+450)/90))]++
 }else{
  back++
  assert(id===1&&nz===-1&&z===225&&x<=0&&x>=-450)
  assert(Math.abs(r-34/255)+Math.abs(g-68/255)+Math.abs(b-204/255)<1e-6)
 }
}
assert.equal(front,20000)
assert.equal(back,10000)
// A uniform draw in parameter space would put 68% in the first decile.
assert(bins.every(x=>Math.abs(x-2000)<90),'area density '+bins)

// A deformation changes area, but every particle must retain its UV anchor.
const changed={...test,params:{gain:2.5}}
const loose=parametricCloud(changed,n)
const paired={...changed,referenceParams:test.params}
const held=parametricCloud(paired,n)
let drift=0
for(let i=0;i<d.length;i+=12){
 if(loose[i+11]!==d[i+11])drift++
 for(let j=1;j<12;j++)assert.equal(held[i+j],d[i+j])
 const x=d[i+11]===7?d[i]*1.25+112.5:d[i]
 assert(Math.abs(held[i]-x)<.0001)
}
assert(drift>10000)
assert.deepEqual(held.slice(0,12000),parametricCloud(paired,1000))
assert.deepEqual(d,parametricCloud({...test,referenceParams:test.params},n))
const slope=parametricCloud({params:{incline:.3},referenceParams:{incline:0},
  parametric:[{position:['u','v','incline*u']}]},100)
assert(Math.abs(slope[4]+.3/Math.hypot(1,.3))<1e-6)
assert.throws(()=>parametricCloud({...test,referenceParams:{typo:1}},100),/matching/)
assert.throws(()=>parametricCloud({...test,referenceParams:{gain:0}},100),/area/)
console.log('Reference chart · part mismatches',drift,'to 0, stable UVs and recomputed normals')
const spherical={parametric:[{position:['cos(tau*u)*sin(pi*v)','-cos(pi*v)','-sin(tau*u)*sin(pi*v)']}]}
const sphere=parametricCloud(spherical,10000)
let north=0
for(let k=0;k<sphere.length;k+=12){
 const [x,y,z,,nx,ny,nz]=sphere.subarray(k,k+7)
 assert(Math.abs(Math.hypot(x,y,z)-450)<.00005)
 assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6)
 assert(Math.abs(nx*x+ny*y+nz*z-450)<.0001)
 if(y>225)north++
}
assert(Math.abs(north-2500)<50)
const custom=parametricCloud({parametric:[{...plane,share:.3},{...plane,share:.7}]},1000)
assert.equal(custom.filter((x,i)=>i%12===11&&x===1).length,700)
const mixed=parametricCloud({parametric:[{...plane,share:.2},plane,plane]},1000)
assert.equal(mixed.filter((x,i)=>i%12===11&&x===1).length,400)
for(const spec of [{parametric:[]},{parametric:[{...plane,part:1.5}]},{parametric:[{...plane,share:.5}]},
 {parametric:[{...plane,share:1},plane]},{parametric:[{position:['u','v']}]},
 {parametric:[{position:['u',0,0]}]},{parametric:[{position:['u','v','1/(v-.5)']}]},
 {parametric:[{position:['u','v','missing']}]},{parametric:[{position:['u','v','Math.random()']}]},
 {parametric:[{position:['u','v','length(length(length(length(length(length(length(length(length(u,v),v),v),v),v),v),v),v),v)']}]},
 {parametric:[{...plane,color:'fff'}]},{parametric:[{...plane,metal:'2+v'}]},
 {parametric:[plane],params:{u:1}},{parametric:[plane],params:{scale:Infinity}},
 {parametric:[plane],grid:0},{parametric:Array(9).fill(plane),grid:256}]){
 assert.throws(()=>parametricCloud(spec,100),/parametric/)
}
assert.throws(()=>parametricCloud(test,99),/particles/)
console.log('Parametric particles OK · area density, normals, shares, stable prefixes, materials, bounds')

// Optional per-cell sampling keeps prefixes and paired material coordinates.
assert.deepEqual(parametricCloud({...test,sampling:'legacy'},n),d)
for(const sampling of ['unknown',1,null,{},false])assert.throws(()=>parametricCloud({...test,sampling},100),/sampling/)
{
 const stable=spec=>({...spec,sampling:'stratified'})
 const a=parametricCloud(stable(test),n),b=parametricCloud(stable(paired),n)
 assert.notDeepEqual(a,d)
 assert.deepEqual(a.slice(0,12000),parametricCloud(stable(test),1000))
 for(let i=0;i<a.length;i+=12){
   for(let j=1;j<12;j++)assert.equal(a[i+j],b[i+j])
   const x=a[i+11]===7?a[i]*1.25+112.5:a[i]
   assert(Math.abs(b[i]-x)<.0001)
 }
 // Check coverage in an equal-area latitude/longitude grid. Use the same
 // orientation and budget for both draws, with no camera or material effects.
 function holes(points){
   const bins=new Uint8Array(128*128)
   for(let k=0;k<points.length;k+=12){
     const x=Math.min(127,Math.floor((.5+Math.atan2(points[k+2],points[k])/(2*Math.PI))*128))
     const y=Math.min(127,Math.floor((.5+points[k+1]/900)*128))
     bins[x+128*y]=1
   }
   return bins.reduce((s,n)=>s+1-n,0)
 }
 const prev=holes(parametricCloud(spherical,65536))
 const now=holes(parametricCloud(stable(spherical),65536))
 assert(now<prev*.2&&now<200)
 console.log('parametric sampling, empty cells',prev,'to',now)
}
