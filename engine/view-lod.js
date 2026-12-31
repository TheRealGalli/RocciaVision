// Fixed view selection for independent particle LODs. A point is chosen once
// in object space. Its position, part and material remain unchanged on playback.
const fail=m=>{throw Error('vision_lod: '+m)}
const number=(x,lo,hi,label)=>{if(!Number.isFinite(x)||x<lo||x>hi)fail(label+' must be '+lo+'..'+hi);return x}
const vec=(x,n,min,max,key)=>{
 if(!Array.isArray(x)||x.length!==n)fail(key+' needs '+n+' components')
 return Array.from(x,t=>number(t,min,max,key))
}
function cameraOf(view,size=[1080,1350]){
 if(!view||typeof view!=='object'||Array.isArray(view))fail('camera must be an object')
 for(const k of Object.keys(view))if(!['turn','tilt','roll','distance','lens','target'].includes(k))fail('unknown view parameter '+k)
 const {turn=0,tilt=0,roll=0,distance=1750,lens=1500,target=[0,0,0]}=view
 const [w,h]=vec(size,2,256,2160,'size')
 const width=Math.round(w/8)*8,height=Math.round(h/2)*2
 if(![w,h].every(Number.isInteger)||width*height>3700000)fail('invalid reference frame size')
 const [x,y,z]=vec(target,3,-1e6,1e6,'target')
 const rad=Math.PI/180,a=number(turn,-36000,36000,'turn')*rad,b=number(tilt,-90,90,'tilt')*rad,c=number(roll,-36000,36000,'roll')*rad
 const {sin,cos}=Math
 const d=number(distance,16,1e6,'distance'),f=number(lens,1,1e6,'lens')*Math.min(width,height)/1080
 return {x,y,z,d,fx:f/width,fy:f/height,
  rx:cos(a)*cos(c)-sin(a)*sin(b)*sin(c),ry:cos(b)*sin(c),rz:-sin(a)*cos(c)-cos(a)*sin(b)*sin(c),
  ux:-sin(a)*sin(b)*cos(c)-cos(a)*sin(c),uy:cos(b)*cos(c),uz:-cos(a)*sin(b)*cos(c)+sin(a)*sin(c),
  dx:sin(a)*cos(b),dy:sin(b),dz:cos(a)*cos(b)}
}
function cameras(views,size){
 if(!Array.isArray(views)||!views.length||views.length>8)fail('views needs 1..8 fixed cameras')
 return Array.from(views,v=>cameraOf(v,size))
}
// A projection may round to 1 after the frustum test, so clamp both axes.
function cell(u,v,W,H){
 return Math.min(H-1,(v*H)|0)*W+Math.min(W-1,(u*W)|0)
}
function raster(rows,v,ids,xy,win,W,H){
 let n=0,hits=0
 win.fill(0,0,W*H)
 for(let k=0;k<rows.length;k+=12){
   const x=rows[k]-v.x,y=rows[k+1]-v.y,z=rows[k+2]-v.z
   const D=v.d-x*v.dx-y*v.dy-z*v.dz
   if(D<14)continue
   const u=.5+(x*v.rx+y*v.ry+z*v.rz)*v.fx/D,w=.5-(x*v.ux+y*v.uy+z*v.uz)*v.fy/D
   if(u<0||w<0||u>=1||w>=1)continue
   const a=Math.fround(u),b=Math.fround(w),j=cell(a,b,W,H)
   if(!win[j]){win[j]=1;hits++}
   ids[n]=k/12;xy[n*3]=a;xy[n*3+1]=b;xy[n*3+2]=D;n++
 }
 return {n,share:hits/(W*H)}
}
// Keep only the winning projection index plus one. Its depth already
// lives in xy, and each replacement transfers exactly one integer vote.
// Equal depths keep their first winner. No second grid or empty-cell scan.
function vote(n,ids,xy,win,W,H,w,votes){
 win.fill(0,0,W*H)
 for(let i=0;i<n;i++){
   const j=cell(xy[i*3],xy[i*3+1],W,H),previous=win[j]
   if(!previous||xy[i*3+2]<xy[previous*3-1]){
     if(previous)votes[ids[previous-1]]-=w
     votes[ids[i]]+=w
     win[j]=i+1
   }
 }
}
// Break ties deterministically without concentrating the selected rows at
// the beginning of a file. This does not depend on frame time or RNG state.
const jitter=i=>{
 let x=(i+1)|0
 x=Math.imul(x^x>>>16,0x7feb352d)
 x=Math.imul(x^x>>>15,0x846ca68b)
 return ((x^x>>>16)>>>0)/4294967296
}
// Positive finite float32 scores have the same order as their unsigned
// bit patterns. For large clouds scan two bytes at a time using the old
// projection buffers as scratch. Keep the 256-bin pass for short inputs.
// Equal scores are accepted in input order. No full sort or N JS objects.
function cut(scores,count,ids,win){
 const keys=new Uint32Array(scores.buffer,scores.byteOffset,scores.length)
 const bits=ids.length>=65536?16:8,limit=(1<<bits)-1
 const bucket=bits===16?ids:win
 let prefix=0,mask=0,left=count
 for(let shift=32-bits;shift>=0;shift-=bits){
   bucket.fill(0,0,limit+1)
   for(let i=0;i<keys.length;i++){
     if((keys[i]&mask)===prefix)bucket[(keys[i]>>>shift)&limit]++
   }
   let k=limit
   while(k>0&&bucket[k]<left)left-=bucket[k--]
   prefix|=k<<shift
   mask|=limit<<shift
 }
 return {keys,prefix,left}
}

export function focusRows(rows,count,views,size=[1080,1350],{inPlace=false}={}){
 const camera=cameras(views,size),N=rows.length/12
 if(!Number.isInteger(count)||count<=0||count>=N)fail('views requires a smaller count')
 // Reuse the same projection workspace for each camera.
 // Indices plus one and the largest radix bucket both fit up to N.
 const Index=N<65536?Uint16Array:Uint32Array
 const ids=new Index(N),xy=new Float32Array(3*N),votes=new Uint8Array(N)
 const ratio=camera[0].fx/camera[0].fy,frame=[]
 const maxSlots=Math.min(3000000,Math.max(16384,10*count))
 const win=new Index(maxSlots)
 const width=budget=>Math.max(2,Math.floor(Math.sqrt(Math.min(maxSlots,budget)/ratio)))
 const height=W=>Math.max(2,Math.min(Math.floor(maxSlots/W),Math.round(W*ratio)))
 const probe=width(Math.min(8192,count))
 let visible=0
 for(const v of camera){
   const {n,share}=raster(rows,v,ids,xy,win,probe,height(probe))
   frame.push(n)
   if(!n)continue
   visible++
   // Integer votes on identical grids have identical winners. At the slot
   // limit two or three levels often coincide, especially in wide shots.
   const area=count/Math.max(share,.025)
   const levels=[width(area*.3),width(area*1.2),width(area*3)]
   for(let i=0;i<levels.length;i++){
     const W=levels[i]
     let w=4>>i
     while(levels[i+1]===W){i++;w+=4>>i}
     vote(n,ids,xy,win,W,height(W),w,votes)
   }
 }
 if(!visible)fail('no points in the supplied views')
 // Up to 8*(4+2+1) votes fit in a byte. Reuse the projection buffer
 // for float scores only when the fractional tie breaker is needed.
 const score=xy.subarray(0,N),best=new Map()
 for(let i=0;i<N;i++){
   const id=rows[i*12+11],prior=best.get(id)
   score[i]=votes[i]+jitter(i)*.95
   if(prior===undefined||score[i]>score[prior])best.set(id,i)
 }
 if(best.size>count)fail('count smaller than number of parts')
 for(const i of best.values())score[i]=1e6
 const {keys,prefix,left}=cut(score,count,ids,win)
 // Selected rows are emitted in increasing order, so j never exceeds i.
 // Only callers owning a private input buffer can opt into compaction.
 const out=inPlace?rows.subarray(0,count*12):new Float32Array(count*12)
 let ranked=0,remaining=left,j=0
 for(let i=0;i<N;i++){
   if(keys[i]<prefix)continue
   if(keys[i]===prefix){
     if(!remaining)continue
     remaining--
   }
   if(score[i]>=1&&score[i]!==1e6)ranked++
   for(let k=0;k<12;k++)out[j*12+k]=rows[12*i+k]
   j++
 }
 if(j!==count)fail('view allocation')
 return {rows:out,projected:frame,parts:best.size,ranked}
}
