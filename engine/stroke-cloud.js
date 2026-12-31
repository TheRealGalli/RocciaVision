// Coordinates are already in Vision rest space. Never refit a limb or a
// background independently: shared joints must remain in the same frame.
const fail=m=>{throw Error('strokes: '+m)}
function fields(v,keys,label){
 if(!v||typeof v!=='object'||Array.isArray(v))fail(label+' must be an object')
 for(const k of Object.keys(v))if(!keys.includes(k))fail(label+' unknown field '+k)
}
function xyz(p,label){
 if(!Array.isArray(p)||![2,3].includes(p.length)||!p.every(x=>Number.isFinite(x)&&Math.abs(x)<=1800))fail(label+' needs [x,y] or [x,y,z]')
 return [p[0],p[1],p.length===3?p[2]:0]
}
function path(s,label){
 if(s.ellipse!==undefined){
   if(s.points!==undefined||s.cubic!==undefined||s.closed!==undefined)fail(label+' use ellipse or points')
   const e=s.ellipse
   fields(e,['center','radii','plane'],label+'.ellipse')
   const c=xyz(e.center,label),plane=e.plane??'xy'
   if(!['xy','xz','yz'].includes(plane)||!Array.isArray(e.radii)||e.radii.length!==2||!e.radii.every(r=>Number.isFinite(r)&&r>0&&r<=900))
     fail(label+' ellipse needs positive radii and an xy, xz or yz plane')
   return Array.from({length:97},(_,i)=>{
     const p=c.slice(),t=(i%96)*Math.PI/48
     p['xyz'.indexOf(plane[0])]+=e.radii[0]*Math.cos(t)
     p['xyz'.indexOf(plane[1])]+=e.radii[1]*Math.sin(t)
     return p
   })
 }
 if(!Array.isArray(s.points)||s.points.length<2||s.points.length>512)fail(label+' needs 2..512 points')
 for(const k of ['closed','cubic'])if(s[k]!==undefined&&typeof s[k]!=='boolean')fail(label+' '+k+' must be boolean')
 const p=s.points.map(v=>xyz(v,label))
 let line=p
 if(s.cubic){
   if((p.length-1)%3)fail(label+' needs a start then two handles and an end per cubic')
   line=[p[0]]
   for(let j=1;j<p.length;j+=3)for(let k=1;k<=32;k++){
     const t=k/32,u=1-t
     line.push(p[j-1].map((x,d)=>u*u*u*x+3*u*u*t*p[j][d]+3*u*t*t*p[j+1][d]+t*t*t*p[j+2][d]))
   }
 }
 if(s.closed)line.push(line[0])
 return line
}
// The base edges are already indexed by distance. Use their exact endpoints
// for corners and interpolate on those same edges for regularly spaced ribs.
function ribAnchors(s,line,edges,length,ribs){
 const closed=line[0].every((v,k)=>v===line.at(-1)[k])
 if(ribs===undefined&&!s.ellipse){
   const stride=s.cubic?32:1
   const anchors=[]
   for(let j=0;j<line.length-(closed?1:0);j+=stride){
     const p=line[j],last=anchors.at(-1)
     if(!last||p.some((v,i)=>v!==last[i]))anchors.push(p)
   }
   if(closed&&anchors.length>1&&anchors[0].every((v,k)=>v===anchors.at(-1)[k]))anchors.pop()
   return anchors
 }
 ribs??=8
 return Array.from({length:ribs},(_,i)=>{
   const u=closed?i/ribs:ribs===1 ? .5 : i/(ribs-1)
   const distance=u*length,e=pick(edges,distance),t=(distance-e.start)/e.size
   return [e.a[0]+t*e.dx,e.a[1]+t*e.dy,e.a[2]+t*e.dz]
 })
}

// Rings and longitudinal ribs share one part and the original stroke's
// sampling stream. Repeated copies still use only this one edge table.
function extrude(s,label,line,edges,length,budget,append){
 const spec=s.extrude
 fields(spec,['by','sections','ribs','scale','twist'],label+'.extrude')
 const {sections=2,ribs,scale=1,twist=0}=spec
 const by=xyz(spec.by,label+'.extrude.by'),depth=Math.hypot(...by)
 if(spec.by.length!==3||depth<1e-8)fail(label+' extrude.by needs a nonzero XYZ vector')
 if(!Number.isInteger(sections)||sections<2||sections>64)fail(label+' extrude.sections needs 2..64 profiles')
 if(ribs!==undefined&&(!Number.isInteger(ribs)||ribs<0||ribs>512))fail(label+' extrude.ribs needs an integer 0..512')
 if(!Number.isFinite(scale)||scale<0||scale>16)fail(label+' extrude.scale must be 0..16')
 if(!Number.isFinite(twist)||Math.abs(twist)>1440)fail(label+' extrude.twist must be within ±1440 degrees')
 const anchors=ribAnchors(s,line,edges,length,ribs)
 // Subdivide helices independently of visible rings. Every ring remains
 // exactly on a subdivision boundary, even with just two end profiles.
 const spans=sections-1,sub=Math.max(1,Math.ceil(Math.abs(twist)/(7.5*spans)))
 if((line.length-1)*sections+anchors.length*spans*sub>budget)
   fail(label+' reduce extrusion sections, curve detail or ribs')
 const low=line[0].slice(),high=low.slice()
 for(const p of line)for(let k=0;k<3;k++){
   low[k]=Math.min(low[k],p[k])
   high[k]=Math.max(high[k],p[k])
 }
 const [cx,cy,cz]=low.map((v,k)=>(v+high[k])/2)
 const [nx,ny,nz]=by.map(v=>v/depth)
 let last=anchors
 for(let j=1;j<=spans*sub;j++){
   const t=j/(spans*sub),r=1+(scale-1)*t
   const a=t*twist*Math.PI/180,c=Math.cos(a),sn=Math.sin(a)
   const ox=cx+t*by[0],oy=cy+t*by[1],oz=cz+t*by[2]
   // Rodrigues rotation about the extrusion axis through the profile centre.
   const transform=p=>{
     const x=p[0]-cx,y=p[1]-cy,z=p[2]-cz
     const d=(1-c)*(x*nx+y*ny+z*nz)
     return [ox+r*(x*c+(ny*z-nz*y)*sn+nx*d),
             oy+r*(y*c+(nz*x-nx*z)*sn+ny*d),
             oz+r*(z*c+(nx*y-ny*x)*sn+nz*d)]
   }
   if(j%sub===0){
     let prev
     for(const p of line){
       const q=transform(p)
       append(prev,q)
       prev=q
     }
   }
   const next=anchors.map(transform)
   for(let i=0;i<next.length;i++)append(last[i],next[i])
   last=next
 }
}

function compile(s,i,budget){
 const label='stroke '+i
 fields(s,['points','ellipse','closed','cubic','part','color','width','weight','repeat','density','extrude'],label)
 const {color='#ffffff',width=1,part=i,weight}=s
 if(typeof color!=='string'||!/^#[0-9a-f]{6}$/i.test(color))fail(label+' color needs #rrggbb')
 if(!Number.isFinite(width)||width<0||width>90)fail(label+' width must be 0..90')
 if(!Number.isInteger(part)||part<0||part>0xffffff)fail(label+' invalid part')
 if(weight!==undefined&&(!Number.isFinite(weight)||weight<=0||weight>1e6))fail(label+' invalid weight')
 const density=s.density===undefined?1:s.density
 if(!Number.isFinite(density)||density<.01||density>100)fail(label+' density must be 0.01..100')
 const rgb=[1,3,5].map(k=>parseInt(color.slice(k,k+2),16)/255)
 let count=1,step=[0,0,0]
 if(s.repeat!==undefined){
   fields(s.repeat,['count','step'],label+'.repeat')
   count=s.repeat.count;step=xyz(s.repeat.step,label)
   if(!Number.isInteger(count)||count<2||count>512||!step.some(Boolean))fail(label+' repeat needs 2..512 copies and nonzero step')
 }
 const line=path(s,label),edges=[]
 let length=0
 function append(a,p){
   if(p.some((v,d)=>Math.max(Math.abs(v),Math.abs(v+(count-1)*step[d]))+width/2>900))fail(label+' exceeds ±900 including width and copies')
   if(!a)return
   const dx=p[0]-a[0],dy=p[1]-a[1],dz=p[2]-a[2]
   const size=Math.hypot(dx,dy,dz),xy=Math.hypot(dx,dy)
   if(size<1e-8)return
   edges.push({a,dx,dy,dz,start:length,size,nx:xy?-dy/xy:1,ny:xy?dx/xy:0})
   length+=size
 }
 for(let j=0;j<line.length;j++)append(line[j-1],line[j])
 if(!edges.length)fail(label+' has zero length')
 if(s.extrude!==undefined)extrude(s,label,line,edges,length,budget,append)
 return {edges,length,count,step,rgb,width,part,weight:(weight??length*Math.max(1,width))*density}
}
function pick(list,x){
 let lo=0,hi=list.length
 while(lo+1<hi){
   const mid=(lo+hi)>>1
   if(list[mid].start<=x)lo=mid
   else hi=mid
 }
 return list[lo]
}
// Dyadic refinement covers the midpoint, quarters, eighths, ... in order.
// Prefixes of an RVP retain both the fine strokes and their original IDs.
function fraction(k){
 // Reverse the bits of the sample index. Scaling by 2^-32 yields
 // exactly the same binary fraction for every allowed particle count.
 k=((k>>>1)&0x55555555)|((k&0x55555555)<<1)
 k=((k>>>2)&0x33333333)|((k&0x33333333)<<2)
 k=((k>>>4)&0x0f0f0f0f)|((k&0x0f0f0f0f)<<4)
 k=((k>>>8)&0x00ff00ff)|((k&0x00ff00ff)<<8)
 return ((k>>>16|k<<16)>>>0)/4294967296
}
export function strokeCloud(spec,n,{coverParts=false}={}){
 fields(spec,['strokes','coverParts'],'source')
 if(spec.coverParts!==undefined&&typeof spec.coverParts!=='boolean')fail('coverParts must be boolean')
 coverParts=coverParts||spec.coverParts===true
 if(!Array.isArray(spec.strokes)||!spec.strokes.length||spec.strokes.length>512)fail('use 1..512 strokes')
 const lines=[]
 let total=0,segments=0
 for(const [i,s] of spec.strokes.entries()){
   const row=compile(s,i,65536-segments)
   segments+=row.edges.length
   if(lines.length+row.count>4096||segments>65536)fail('reduce copies or curve detail')
   for(let copy=0;copy<row.count;copy++){
     lines.push({row,copy,start:total,used:0})
     total+=row.weight
   }
 }
 // Street windows repeat hundreds of times. Interleave the first pass
 // across part IDs so a small prefix still covers both sides and all blocks.
 // Subsequent weighted picks must retain the original cumulative order.
 let initial=lines
 if(coverParts){
   const parts=new Map(),rounds=[]
   for(const line of lines){
     const key=line.row.part,round=parts.get(key)??0
     ;(rounds[round]??=[]).push(line)
     parts.set(key,round+1)
   }
   initial=rounds.flat()
 }
 const out=new Float32Array(12*n)
 for(let i=0,j=0;i<n;i++,j+=12){
   const l=i<lines.length?initial[i]:pick(lines,total*fraction(i-lines.length+1))
   const {row,copy}=l,k=++l.used
   const s=fraction(k)*row.length,e=pick(row.edges,s),t=(s-e.start)/e.size
   const phase=k*.618033988749895
   const w=k===1?0:(phase-Math.floor(phase)-.5)*row.width
   out[j]=e.a[0]+t*e.dx+copy*row.step[0]+w*e.nx
   out[j+1]=e.a[1]+t*e.dy+copy*row.step[1]+w*e.ny
   out[j+2]=e.a[2]+t*e.dz+copy*row.step[2]
   out[j+3]=1;out[j+6]=1
   out[j+8]=row.rgb[0];out[j+9]=row.rgb[1];out[j+10]=row.rgb[2];out[j+11]=row.part
 }
 return out
}
