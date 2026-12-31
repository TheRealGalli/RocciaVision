// Camera looks down +Z, X right, Y down. Geometry is a disposable drawing guide.
import {createCanvas} from '@napi-rs/canvas'
const ok=(v,m)=>{if(!v)throw Error('prospettiva: '+m)}
const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<1e6)
const round=n=>+n.toFixed(2),r=n=>n*Math.PI/180
const length=v=>Math.hypot(...v),unit=v=>v.map(t=>t/length(v))
const sub=(a,b)=>a.map((v,i)=>v-b[i])
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
export function projection({size=[1024,1024],center=[size[0]/2,size[1]/2],angles=[0,0,0],focus=1200,distance=focus,points,edges=[],sections=[],side=512}){
 ok(vector(size,2)&&size.every(v=>v>=64&&v<=8192)&&vector(center,2)&&vector(angles,3),'size, center, angles')
 ok([distance,focus].every(n=>Number.isFinite(n)&&n>=1&&n<1e6)&&Number.isInteger(side)&&side>=128&&side<=1200,'camera or preview size')
 ok(Array.isArray(points)&&points.length>0&&points.length<=512&&points.every(v=>vector(v,3)),'1..512 xyz points')
 const [a,b,c]=angles.map(r),C=Math.cos,S=Math.sin
 function rotate([x,y,z]){
  const X=C(a)*x+S(a)*z,Z=C(a)*z-S(a)*x,Y=C(b)*y-S(b)*Z
  return [C(c)*X-S(c)*Y,S(c)*X+C(c)*Y,S(b)*y+C(b)*Z]
 }
 function view(p){
  const [x,y,z]=rotate(p),depth=z+distance
  ok(depth>=1,'point at or behind near plane')
  return [center[0]+x*focus/depth,center[1]+y*focus/depth,depth].map(round)
 }
 const xy=points.map(view)
 const vanishing=[[1,0,0],[0,1,0],[0,0,1]].map(axis=>{
  const [x,y,z]=rotate(axis)
  return Math.abs(z)<1e-6?null:[center[0]+focus*x/z,center[1]+focus*y/z].map(round)
 })
 const index=i=>Number.isInteger(i)&&i>=0&&i<points.length
 ok(Array.isArray(edges)&&edges.length<=1024&&Array.isArray(sections)&&sections.length<=256,'edge or section count')
 const k=side/Math.max(...size),canvas=createCanvas(...size.map(v=>Math.max(1,Math.round(v*k)))),g=canvas.getContext('2d')
 g.scale(k,k);g.fillStyle='#fffbef';g.fillRect(0,0,...size)
 const line=(list,color,width=1)=>{
   g.beginPath();for(const [x,y] of list)g.lineTo(x,y)
   g.strokeStyle=color;g.lineWidth=width/k;g.stroke()
 }
 const measurements=edges.map(e=>{
   ok(vector(e,2)&&e.every(index)&&e[0]!==e[1],'edge indices')
   const [i,j]=e
   line([xy[i],xy[j]],'#187e90',1.6)
   return [round(length(sub(points[i],points[j]))),round(length(sub(xy[i].slice(0,2),xy[j])))]
 })
 const rings=sections.map(e=>{
   ok(vector(e,3)&&index(e[0])&&index(e[1])&&e[2]>0,'section [centre,axis,radius]')
   const [i,j,R]=e,diff=sub(points[j],points[i])
   ok(length(diff)>0,'zero axis')
   const D=unit(diff),U=unit(cross(D,Math.abs(D[0])<.9?[1,0,0]:[0,1,0])),V=cross(D,U)
   const ring=Array.from({length:25},(_,q)=>view(points[i].map((x,n)=>x+R*(C(q*Math.PI/12)*U[n]+S(q*Math.PI/12)*V[n]))).slice(0,2))
   line(ring,'#1c8b9b99')
   return ring
 })
 g.font=(11/k)+'px sans-serif';g.fillStyle='#aa3928'
 xy.forEach(([x,y],i)=>{g.fillRect(x-2/k,y-2/k,4/k,4/k);g.fillText(String(i),x+4/k,y-4/k)})
 return {canvas,xy,vanishing,measurements,rings}
}
