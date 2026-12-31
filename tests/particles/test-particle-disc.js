import assert from 'node:assert/strict'
import {discCloud} from '../../engine/particle-disc.js'

const spec={disc:true,label:'ROCCIA',subtitle:'01',ink:'#ffddbb'},n=32768
const points=discCloud(spec,n),plain=discCloud({...spec,label:'',subtitle:''},n)
assert(points instanceof Float32Array&&points.length===12*n&&points.every(Number.isFinite))
assert.deepEqual(points.subarray(0,12000),discCloud(spec,1000),'progressive rows')
const ids=new Set(),ink=[0,0],faces=[0,0],walls=[0,0]
let slanted=0
for(let k=0;k<points.length;k+=12){
 const [x,y,z,light,nx,ny,nz,metal,r,g,b,id]=points.subarray(k,k+12)
 const radius=Math.hypot(x,y)
 ids.add(id)
 assert(radius>=9-.0001&&radius<=450.0001)
 assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-6)
 for(const value of [light,metal,r,g,b])assert(value>=0&&value<=1)
 if(nz===0){
  const inner=radius<10
  assert(Math.abs(radius-(inner?9:450))<.0001)
  assert((nx*x+ny*y)*(inner?-1:1)>0)
  assert(Math.abs(z)<=9)
  walls[+inner]++
 }else{
  assert(z*nz>0)
  faces[+(z>0)]++
  if(id>=1&&id<=24){
   assert(radius>150&&radius<420&&Math.abs(z)<=9)
   if(Math.abs(nz)<.99)slanted++
  }
 }
 if(id===26&&plain[k+11]!==26){
  assert(r===1&&Math.abs(g-221/255)<1e-6&&Math.abs(b-187/255)<1e-6)
  ink[+(z>0)]++
 }
}
assert.deepEqual([...ids].sort((a,b)=>a-b),Array.from({length:29},(_,i)=>i))
assert(ink.every(x=>x>50)&&walls.every(x=>x>100)&&faces.every(x=>x>14000)&&slanted>5000)
for(const options of [{tracks:0},{tracks:3.2},{thickness:Infinity},{hole:-2},{metal:2},
 {font:'other'},{ink:'rgb'},{label:['1']},{subtitle:'bad\ntext'}]){
 assert.throws(()=>discCloud({...spec,...options},256),/particle disc/)
}
assert.throws(()=>discCloud(spec,9),/particles/)
assert.throws(()=>discCloud({},100),/disc/)
console.log('Particle disc OK · grooves, both faces, ink, rim and spindle, progressive ids')
