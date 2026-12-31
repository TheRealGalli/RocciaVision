// Project only at load time. Distances follow rest material even when a joint
// or a morph later moves two remote sections through the same screen pixel.
export function waveSegments(spec){
 const fail=msg=>{throw Error('model: wavePath '+msg)}
 if(!spec||typeof spec!=='object'||Array.isArray(spec)||Object.keys(spec).some(k=>!['points','loop','origin','attenuation','reflection'].includes(k)))
   fail('expects points, optional loop, origin, attenuation and reflection')
 const {points,loop=false,origin=0,attenuation=0,reflection=0}=spec
 if(!Number.isFinite(attenuation)||attenuation<0||attenuation>12)fail('attenuation must be in 0..12')
 if(!Number.isFinite(reflection)||Math.abs(reflection)>1||loop&&reflection!==0)fail('reflection requires an open path and a coefficient in -1..1')
 if(typeof loop!=='boolean'||!Number.isFinite(origin)||origin<0||origin>1)fail('needs a boolean loop and origin in 0..1')
 if(!Array.isArray(points)||points.length<(loop?3:2)||points.length>128)fail('needs 2..128 stations, at least 3 for a loop')
 for(const v of points)if(!Array.isArray(v)||v.length!==3||!v.every(x=>Number.isFinite(x)&&Math.abs(x)<=100000))
   fail('needs finite XYZ positions within ±100000')
 const edges=[]
 let length=0
 for(let i=1;i<points.length+Number(loop);i++){
   const [x,y,z]=points[i-1],v=points[i%points.length]
   const dx=v[0]-x,dy=v[1]-y,dz=v[2]-z,sq=dx*dx+dy*dy+dz*dz
   if(sq<1e-12)fail('has a zero-length edge at station '+i)
   const size=Math.sqrt(sq)
   edges.push({x,y,z,dx,dy,dz,inv:1/sq,start:length,size})
   length+=size
 }
 return {edges,length,loop,source:origin*length,attenuation,reflection}
}

// A pose that passes along a path. Every station has an arrival time in the
// units of morph. A point starts when morph reaches the arrival at its
// nearest place on the path and completes its pose after span.
export function posePath(spec){
 const fail=msg=>{throw Error('model: posePath '+msg)}
 if(!spec||typeof spec!=='object'||Array.isArray(spec)||Object.keys(spec).some(k=>!['points','at','span','radius'].includes(k)))
   fail('expects points, span and optional at and radius')
 const {points,at,span,radius}=spec
 if(!Number.isFinite(span)||span<1e-4||span>1)fail('span must be in 0.0001..1')
 if(radius!==undefined && (!Number.isFinite(radius)||radius<=0||radius>100000))
   fail('radius must be positive, at most 100000 local units')
 let path
 try{path=waveSegments({points})}catch(e){fail(e.message.replace(/^model: wavePath /,''))}
 if(at!==undefined){
   if(!Array.isArray(at)||at.length!==points.length)fail('needs one arrival per station')
   for(let i=0;i<at.length;i++)if(!Number.isFinite(at[i])||at[i]<0||i>0&&at[i]<at[i-1])
     fail('needs nondecreasing arrivals in 0..1')
   if(at.at(-1)+span>1+1e-9)fail('last arrival plus span must stay within 1')
   path.edges.forEach((e,i)=>{e.start=at[i];e.size=at[i+1]-at[i]})
 }else{
   // Travel at constant speed along the entire polyline, leaving time
   // for the last station to finish. Unequally spaced knots are common.
   const rate=(1-span)/path.length
   for(const e of path.edges){e.start*=rate;e.size*=rate}
 }
 return {edges:path.edges,span,radius}
}

// Smooth guides have short, adjacent spans. Visit the closest box first,
// then test every block that could tie or beat that exact projection.
function bounds(edges,start,end){
 let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity
 for(let k=start;k<end;k++){
   const {x,y,z,dx,dy,dz}=edges[k]
   x0=Math.min(x0,x,x+dx);x1=Math.max(x1,x,x+dx)
   y0=Math.min(y0,y,y+dy);y1=Math.max(y1,y,y+dy)
   z0=Math.min(z0,z,z+dz);z1=Math.max(z1,z,z+dz)
 }
 return {start,end,x0,y0,z0,x1,y1,z1}
}

// Use arc length, independent of the shot's source and losses. One buffer
// survives camera changes, reversals and different boundary conditions.
export function writeArcLengths({edges,radius},cloud,out){
 const cutoff=radius===undefined?Infinity:radius*radius
 const blocks=[]
 const step=edges.length<17?edges.length:8
 for(let i=0;i<edges.length;i+=step)blocks.push(bounds(edges,i,Math.min(i+step,edges.length)))
 const limits=new Float64Array(blocks.length)
 for(let i=0,j=0;i<cloud.length;i+=12,j++){
   const x=cloud[i],y=cloud[i+1],z=cloud[i+2]
   let first=0
   if(blocks.length>1)for(let k=0;k<blocks.length;k++){
     const b=blocks[k]
     const u=Math.max(b.x0-x,0,x-b.x1),v=Math.max(b.y0-y,0,y-b.y1),w=Math.max(b.z0-z,0,z-b.z1)
     limits[k]=u*u+v*v+w*w
     if(limits[k]<limits[first])first=k
   }
   let nearest=Infinity,s=0
   for(let q=0;q<blocks.length;q++){
    const index=q===0?first:q===first?0:q
    if(limits[index]>nearest*(1+1e-12)+1e-18)continue
    const block=blocks[index]
    for(let k=block.start;k<block.end;k++){
     const e=edges[k],a=x-e.x,b=y-e.y,c=z-e.z
     const t=Math.max(0,Math.min(1,(a*e.dx+b*e.dy+c*e.dz)*e.inv))
     const u=a-t*e.dx,v=b-t*e.dy,w=c-t*e.dz,d=u*u+v*v+w*w
     if(d<nearest||d===nearest&&e.start<s){nearest=d;s=e.start+t*e.size}
    }
   }
   // An arrival beyond the end of the shot leaves this point at rest.
   // Filtering uses the same squared distance as projection, never a screen-space mask.
   out[j]=nearest>cutoff?2:s
 }
}
