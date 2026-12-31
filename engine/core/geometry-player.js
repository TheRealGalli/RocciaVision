// Browser-safe, no solver dependencies. Absolute time makes every shot seekable.
const clip=x=>Math.max(0,Math.min(1,x))
const list=(a,n)=>Array.isArray(a)&&a.length>0&&a.length<=n
const row=(p,n)=>list(p,n)&&p.length===n&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1e7)
function check(ok){if(!ok)throw Error('Invalid vision-geometry-1 data or controls')}
export function validateGeometry(doc,s={}){
 check(doc?.format==='vision-geometry-1'&&doc.data)
 for(const [key,low,high] of [['speed',-360,360],['yaw',-360,360],['wind',0,1],['grow',0,3600],['start',0,86400],['zoom',.1,4],['width',.1,80]]){
  if(s[key]!==undefined)check(Number.isFinite(s[key])&&s[key]>=low&&s[key]<=high)
 }
 for(const k of ['color','accent','fill'])if(s[k]!==undefined)check(typeof s[k]==='string'&&/^#[a-f0-9]{6}$/i.test(s[k]))
 const {rings,aspect,n,v,t,segments,frames,root,lengths}=doc.data
 switch(doc.kind){
  case 'trace_outline':
   check(list(rings,512)&&Number.isFinite(aspect)&&aspect>0&&rings.every(r=>list(r,25000)&&r.length>=4&&r.every(p=>row(p,2))))
   break
  case 'terrain_mesh':
   check([33,65,129,257].includes(n)&&list(v,n*n)&&v.every(p=>row(p,3)&&p[0]>=0&&p[0]<n&&p[1]>=0&&p[1]<n&&p[2]>=0&&p[2]<=1))
   check(list(t,6*(n-1)**2)&&t.length%3===0&&t.every(k=>Number.isInteger(k)&&k>=0&&k<v.length))
   break
  case 'branch_growth':
   check(list(segments,6000)&&segments.every((p,i)=>row(p,5)&&Number.isInteger(p[0])&&p[0]>=-1&&p[0]<i&&p[2]>0&&p[3]>=0&&p[4]===(p[0]<0?0:segments[p[0]][4]+1)))
   break
  case 'solve_chain':
   check(row(root,2)&&list(lengths,12)&&lengths.length>=2&&lengths.every(x=>Number.isFinite(x)&&x>=1&&x<=5000))
   check(list(frames,8192)&&frames.every((p,i)=>row(p,lengths.length+1)&&(i?p[0]>frames[i-1][0]:p[0]===0)))
   break
  default:check(false)
 }
}
export function poseAt({root,lengths,frames},time){
 let lo=0,hi=frames.length-1
 while(hi-lo>1){const mid=(lo+hi)>>1;if(frames[mid][0]<=time)lo=mid;else hi=mid}
 const a=frames[lo],b=frames[hi],u=clip((time-a[0])/(b[0]-a[0]||1))
 let [x,y]=root,angle=0
 const points=[[x,y]]
 for(let j=1;j<=lengths.length;j++){
  angle+=a[j]+(b[j]-a[j])*u
  x+=lengths[j-1]*Math.cos(angle);y+=lengths[j-1]*Math.sin(angle)
  points.push([x,y])
 }
 return points
}
export function branchesAt(segments,time,grow,wind){
 const levels=1+Math.max(...segments.map(s=>s[4])),front=grow?clip(time/grow)*levels:levels,lines=[]
 for(const [parent,angle,len,order,depth] of segments){
  const [,,x,y]=lines[parent]||[0,0,0,0]
  const a=angle+wind*(depth+1)/levels*Math.sin(1.63*time-depth*.07+order*.35),r=len*clip(front-depth)
  lines.push([x,y,x+r*Math.cos(a),y+r*Math.sin(a),order,1-depth/levels])
 }
 return lines
}
function fit(g,W,H,points,zoom){
 let l=Infinity,r=-Infinity,b=-Infinity,t=Infinity
 for(const [x,y] of points){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
 const k=zoom*.84*Math.min(W/Math.max(.001,r-l),H/Math.max(.001,b-t))
 g.translate(W/2,H/2);g.scale(k,k);g.translate(-(l+r)/2,-(t+b)/2)
 return k
}
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16))
// Orthographic projection with per-pixel depth. Topology is fixed throughout playback.
function surface({v,t,n},s,W,H,low,high){
 const z=new Float32Array(W*H),pixels=new Uint8ClampedArray(W*H*4)
 const p=new Float32Array(v.length*3),scale=Math.min(W*.67,H*.94)*(s.zoom??1)
 const cos=Math.cos(.43),sin=Math.sin(.43)
 return time=>{
  pixels.fill(0);z.fill(-Infinity)
  const a=((s.yaw??20)+time*(s.speed??8))*Math.PI/180,C=Math.cos(a),S=Math.sin(a)
  for(let i=0;i<v.length;i++){
   const [u,w,h]=v[i],x=u/(n-1)-.5,y=w/(n-1)-.5,d=x*S+y*C
   p[i*3]=W*.5+scale*(x*C-y*S)
   p[i*3+1]=H*.59+scale*(d*sin-h*cos)
   p[i*3+2]=d*cos+h*sin
  }
  for(let i=0;i<t.length;i+=3){
   const A=t[i]*3,B=t[i+1]*3,D=t[i+2]*3
   const x=p[A],y=p[A+1],q=p[A+2],dx=p[B]-x,dy=p[B+1]-y,dz=p[B+2]-q
   const ex=p[D]-x,ey=p[D+1]-y,ez=p[D+2]-q,det=dx*ey-dy*ex
   if(Math.abs(det)<1e-8)continue
   const nx=(dy*ez-dz*ey)*scale,ny=(dz*ex-dx*ez)*scale
   const light=clip((-.48*nx-.82*ny+.31*det)*Math.sign(det)/Math.hypot(nx,ny,det))
   const xmax=Math.min(W-1,Math.floor(Math.max(x,p[B],p[D]))),ymax=Math.min(H-1,Math.floor(Math.max(y,p[B+1],p[D+1])))
   const xmin=Math.max(0,Math.ceil(Math.min(x,p[B],p[D])))
   for(let j=Math.max(0,Math.ceil(Math.min(y,p[B+1],p[D+1])));j<=ymax;j++){
    for(let k=xmin;k<=xmax;k++){
     const u=((k-x)*ey-(j-y)*ex)/det,w=((j-y)*dx-(k-x)*dy)/det
     if(u< -1e-7||w< -1e-7||u+w>1.0000001)continue
     const id=j*W+k,depth=q+u*dz+w*ez
     if(z[id]>=depth)continue
     z[id]=depth
     const h=depth*sin-(j-H*.59)/scale*cos,f=clip(.06+.7*light+.65*h)
     for(let c=0;c<3;c++)pixels[id*4+c]=low[c]+(high[c]-low[c])*f
     pixels[id*4+3]=255
    }
   }
  }
  return new Uint8Array(pixels)
 }
}
export function geometryPlayer(doc,s,canvas){
 validateGeometry(doc,s)
 const {width:W,height:H}=canvas,g=canvas.getContext('2d'),d=doc.data
 const color=s.color??'#dae9fa',accent=s.accent??'#52acff',zoom=s.zoom??1,unit=Math.min(W,H)/540
 const start=s.start??0
 if(doc.kind==='terrain_mesh'){
  const draw=surface(d,s,W,H,rgb(s.color??'#041126'),rgb(s.accent??'#e1f4ff'))
  return t=>draw(Math.max(0,t-start))
 }
 let bounds
 if(d.segments)bounds=[[0,0],...branchesAt(d.segments,0,0,0).map(p=>p.slice(2,4))]
 if(d.frames)bounds=d.frames.flatMap(p=>poseAt(d,p[0]))
 return t=>{
  const time=Math.max(0,t-start)
  g.resetTransform();g.clearRect(0,0,W,H);g.lineCap='round';g.lineJoin='round'
  g.strokeStyle=color
  if(d.rings){
   const k=fit(g,W,H,[[0,0],[1,d.aspect]],zoom)
   g.beginPath()
   for(const ring of d.rings){
    g.moveTo(...ring[0]);for(const p of ring)g.lineTo(...p);g.closePath()
   }
   if(s.fill){g.fillStyle=s.fill;g.fill('evenodd')}
   g.lineWidth=(s.width??1.8)*unit/k;g.stroke()
  }else if(d.segments){
   const k=fit(g,W,H,bounds,zoom)
   for(const [x,y,X,Y,order,life] of branchesAt(d.segments,time,s.grow??3,s.wind??.085)){
    if(x===X&&y===Y)continue
    g.strokeStyle=life<.14?accent:color
    g.lineWidth=unit*(.85+(s.width??6)*life/(1+order))/k
    g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke()
   }
  }else{
   const k=fit(g,W,H,bounds,zoom),points=poseAt(d,time),width=(s.width??12)*unit/k
   g.lineWidth=width;g.beginPath();g.moveTo(...points[0]);for(const p of points)g.lineTo(...p);g.stroke()
   for(const [x,y] of points){
    g.fillStyle=accent;g.beginPath();g.arc(x,y,width*.91,0,Math.PI*2);g.fill()
    g.fillStyle='#061322';g.beginPath();g.arc(x,y,width*.46,0,Math.PI*2);g.fill()
   }
  }
  return new Uint8Array(g.getImageData(0,0,W,H).data)
 }
}
