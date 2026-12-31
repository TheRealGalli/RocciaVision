import assert from 'node:assert/strict'
import {rigidCloud,rigidSource} from '../../engine/rigid-source.js'
import {frameBox} from '../../engine/core/rigid-box.js'

// Scalar reference with the original remainder sequence. Use linear
// area lookup, explicit local face frames and separate capsule samples.
const unit=v=>v.map(x=>x/Math.hypot(...v))
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
function reference({rigidBodies},n){
 let total=0
 const list=rigidBodies.map(body=>{
   const {position,rotation=[0,0,0,1],size,radius,length=2*radius,axis=[0,1,0],color='#ffffff'}=body
   const axes=[[],[],[]],box=size?size.map(x=>x/2):[0,0,0]
   frameBox({position,rotation:unit(rotation),box,axes,hi:[],lo:[]})
   const rotate=v=>position.map((_,k)=>axes[0][k]*v[0]+axes[1][k]*v[1]+axes[2][k]*v[2])
   const [x,y,z]=size??[],area=size?2*(y*z+z*x+x*y):2*Math.PI*radius*length
   const d=unit(axis),a=unit(cross(d,Math.abs(d[0])<.9?[1,0,0]:[0,1,0]))
   const A=rotate(d),B=rotate(a),C=rotate(cross(d,a))
   const rgb=typeof color==='string'?color.slice(1).match(/../g).map(s=>parseInt(s,16)/255):color
   function point(w,u,v){
     if(size){
       const t=w*area/2
       const [k,l,m,q]=t<y*z?[0,1,2,t]:t<y*z+z*x?[1,2,0,t-y*z]:[2,0,1,t-(y*z+z*x)]
       const sign=q<size[l]*size[m]/2?-1:1,normal=axes[k].map(x=>sign*x)
       const p=position.map((x,i)=>x+box[k]*normal[i]+(u-.5)*size[l]*axes[l][i]+(v-.5)*size[m]*axes[m][i])
       return [p,normal]
     }
     const h=length/2-radius,wall=w*length<2*h,axial=wall?0:2*u-1
     const t=wall?(2*u-1)*h:axial<0?-h:h,r=Math.sqrt(1-axial*axial),phi=2*Math.PI*v
     const normal=A.map((x,i)=>x*axial+B[i]*(r*Math.cos(phi))+C[i]*(r*Math.sin(phi)))
     return [position.map((x,i)=>x+t*A[i]+radius*normal[i]),normal]
   }
   return {id:body.firstPart,count:0,point,rgb,end:total+=area}
 })
 const out=new Float32Array(12*n)
 for(let i=0;i<n;i++){
   const t=((i*.618033988749895)%1)*total
   const b=list[i]??list.find(b=>b.end>t)??list.at(-1),k=++b.count,p=b.id
   const [position,normal]=b.point((k*.8191725133961645+p*.41421356)%1,
     (k*.6710436067037893+p*.73205081)%1,(k*.5497004779019702+p*.23606798)%1)
   out.set([...position,1,...normal,.35,...b.rgb,p],12*i)
 }
 return out
}
const bytes=a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
let checked=0
function verify(spec,n){
 const actual=rigidCloud(spec,n),expected=reference(spec,n)
 assert(actual instanceof Float32Array)
 assert.deepEqual(bytes(actual),bytes(expected))
 assert.deepEqual(bytes(rigidCloud(spec,100)),bytes(actual.subarray(0,1200)))
 checked+=actual.byteLength
 return actual
}
const bodies=[
 {firstPart:0xffffff,position:[1,-2,.25],rotation:[-1,.25,.5,2],size:[.5,2,1.25],color:'#2378F1'},
 {firstPart:0,position:[-0,0,0],radius:.8,color:[.01,.5,1]},
 {firstPart:11,position:[2,0,-1],axis:[.5,1,-1],rotation:[1,-1,2,3],length:3,radius:.35},
 {firstPart:94751,position:[0,-0,1],size:[.0001,.001,.02]},
 {firstPart:257,position:[0,0,0],axis:[1,0,0],length:2,radius:1}
]
for(const b of bodies)verify({rigidBodies:[b]},151)
const spec=rigidSource(bodies,{units:7.25,origin:[-10,15,-9]})
assert.deepEqual(spec.rigidBodies[0].position,[-2.75,.5,-7.1875])
assert.equal(spec.rigidBodies[2].length,21.75)
const mixed=verify(spec,513)
bodies.forEach((b,i)=>assert.equal(mixed[12*i+11],b.firstPart))

// For radius 1 and length 6 the wall and each cap cover 4:1:1.
// Equal axial widths have equal surface area, including at the seams.
const rows=verify({rigidBodies:[{firstPart:0,position:[0,0,0],radius:1,length:6}]},1024)
const regions=[0,0,0],bands=Array(12).fill(0),sectors=Array(8).fill(0)
for(let j=0;j<rows.length;j+=12){
 const [x,y,z,,nx,ny,nz]=rows.subarray(j,j+7)
 const spine=Math.max(-2,Math.min(2,y))
 assert(Math.hypot(x-nx,y-spine-ny,z-nz)<2e-7)
 assert(Math.abs(Math.hypot(nx,ny,nz)-1)<1e-7)
 regions[1+Math.sign(ny)]++
 bands[Math.min(11,Math.floor((y+3)*2))]++
 sectors[Math.floor((Math.atan2(z,x)/(2*Math.PI)+.5)*8)%8]++
}
assert(regions.every((n,i)=>Math.abs(n-1024*(i===1?4:1)/6)<4))
assert(bands.every(n=>Math.abs(n-1024/12)<6))
assert(sectors.every(n=>Math.abs(n-128)<5))
console.log('✓ Rigid surface parity, prefixes, units and capsule area',{checked,regions,bands,sectors})
