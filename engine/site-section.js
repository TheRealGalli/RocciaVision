// Orthogonal concept study in metres. Only the final stroke adapter scales
// coordinates to Vision space. Rectangles start at the minimum X and Z.
const eps=1e-8
const fail=m=>{throw Error('site_section: '+m)}
const right=r=>r[0]+r[2], front=r=>r[1]+r[3], mid=r=>r[0]+r[2]/2
const inside=(r,x)=>r && r[0]<=x+eps && x<=right(r)+eps
const span=(a,b,c,d)=>Math.min(b,d)-Math.max(a,c)
const overflow=(r,b)=>Math.max(0,b[0]-r[0],b[1]-r[1],right(r)-right(b),front(r)-front(b))
const pad=(r,d)=>[r[0]-d,r[1]-d,r[2]+2*d,r[3]+2*d]
const corners=r=>[[r[0],r[1]],[right(r),r[1]],[right(r),front(r)],[r[0],front(r)]]
function number(n,key,lo,hi){
 if(!Number.isFinite(n)||n<lo||n>hi)fail(key+' must be '+lo+'..'+hi)
 return n
}
function tuple(v,k,n){
 if(!Array.isArray(v)||v.length!==n)fail(k+' needs '+n+' coordinates')
 return Array.from(v,(x,i)=>number(x,k,i<n-2?-1000:.05,1000))
}

// Both surfaces are linear along Z. Their signed difference has at most
// one interior zero. Inspect the whole feature even if the cut misses it.
function terrainSpan(r,offsets,sign){
 const a=sign*offsets[0],b=sign*offsets[1]
 if(Math.max(a,b)<=eps)return null
 const start=r[1],end=front(r)
 const zero=()=>start+r[3]*a/(a-b)
 return {fromZ:a < -eps?zero():start,toZ:b < -eps?zero():end,
   maxGap:Math.max(a,b),atZ:a>=b?start:end}
}

// Single source of geometry for the XZ plan, ZY section and line model.
export function siteSection(input={}){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('expected object')
 const keys=['unit','lot','northDeg','grade','rise','floorOffset','basementDepth',
   'height','poolDepth','sectionX','house','basement','pool','patio','path','stairs','steps','entrance']
 for(const k of Object.keys(input))if(!keys.includes(k))fail('unknown field '+k)
 const defaults={}
 function read(k,d){
   if(Object.hasOwn(input,k))return input[k]
   defaults[k]=d
   return d
 }
 const num=(k,d,lo,hi)=>number(read(k,d),k,lo,hi)
 function rect(k,d){
   const v=read(k,d)
   return v===false && k!=='house'?null:tuple(v,k,4)
 }
 if(read('unit','m')!=='m')fail('convert all dimensions to metres (m)')
 const [w,d]=tuple(read('lot',[24,24]),'lot',2)
 const lot=[0,0,w,d],northDeg=num('northDeg',0,-360,360)
 const grade=num('grade',0,-12000,12000),rise=num('rise',1.2,-100,100)
 const ground=z=>grade+rise*(z/d)
 const house=rect('house',[5,6,9,8]),cx=mid(house),fz=front(house)
 const basement=rect('basement',house.slice())
 const pool=rect('pool',[cx-3,1.5,6,3])
 const patio=rect('patio',[cx-2,fz,4,3])
 const pathStart=patio?front(patio):fz
 const path=rect('path',[cx-.8,pathStart,1.6,Math.max(.05,d-pathStart)])
 const stairs=rect('stairs',basement?[cx-.6,house[1]+1,1.2,4.5]:false)
 const steps=num('steps',16,2,100)
 if(!Number.isInteger(steps))fail('steps must be an integer')
 const entrance=read('entrance',true)
 if(typeof entrance!=='boolean')fail('entrance must be boolean')
 const sectionX=num('sectionX',cx,-1000,2000)
 const floor=ground(fz)+num('floorOffset',.15,-100,100)
 const height=num('height',3,.1,100),roof=floor+height
 const lower=floor-num('basementDepth',2.8,.1,100)
 const poolDepth=num('poolDepth',1.5,.1,100)
 const levels={grade,frontGrade:ground(d),floor,roof}
 if(basement)levels.basement=lower
 // Signed differences from unmodified terrain, not earthwork quantities.
 const terrainOffsets={}
 const warnings=[]
 const warn=(code,details={})=>warnings.push({code,...details})
 const plan={lot,house,basement,stairs,patio,path,pool}
 const doorWidth=Math.min(house[2]*.8,1.2),doorHeight=Math.min(height*.9,2.1)
 const door=entrance?[cx-doorWidth/2,fz,doorWidth,0]:null
 const opening=stairs&&basement?stairs.slice():null
 const connections={
   entrance:door&&{threshold:[cx,floor,fz],width:doorWidth,height:doorHeight},
   stairs:null,
   path:path&&{start:[mid(path),floor,path[1]],end:[mid(path),ground(front(path)),front(path)]}
 }
 if(patio)terrainOffsets.patio=[floor-ground(patio[1]),floor-ground(front(patio))]
 if(path)terrainOffsets.path=[floor-ground(path[1]),0]
 if(!door)warn('missing-entrance')
 if(!path)warn('missing-path')
 // Adjacent edges must meet along a segment. A single shared corner
 // or an overlap in plan does not establish a connection.
 function link(a,b,name){
   if(!a||!b)return
   const gap=b[1]-front(a),width=span(a[0],right(a),b[0],right(b))
   if(Math.abs(gap)>eps||width<=eps)warn('disconnected',{link:name,gapZ:gap,sharedWidth:Math.max(0,width),gapX:Math.max(0,-width)})
 }
 link(door,patio||path,patio?'entrance-patio':'entrance-path')
 if(patio)link(patio,path,'patio-path')
 if(path&&Math.abs(front(path)-d)>eps)warn('path-off-boundary',{gapZ:d-front(path)})
 if(basement&&!stairs)warn('missing-stairs')
 if(stairs&&!basement)warn('stairs-without-basement')
 if(opening){
   const riser=(floor-lower)/steps,tread=stairs[3]/steps
   connections.stairs={opening,steps,riser,tread,
     bottom:[mid(stairs),lower,stairs[1]],top:[mid(stairs),floor,front(stairs)]}
   for(const name of ['house','basement']){
     const by=overflow(opening,plan[name])
     if(by>eps)warn('stairs-outside',{level:name,by})
   }
 }
 // The level pool rim meets grade at its centre. Separate geometric
 // envelopes for the water, shell outer face and excavation.
 if(pool){
   if(Math.min(pool[2],pool[3])<=.4)fail('pool needs both dimensions greater than 0.4 m')
   const rim=ground(pool[1]+pool[3]/2)
   Object.assign(levels,{rim,water:rim-.08,shellBottom:rim-poolDepth,cutBottom:rim-poolDepth-.25})
   terrainOffsets.rim=[rim-ground(pool[1]),rim-ground(front(pool))]
   plan.excavation=pad(pool,.35)
   plan.water=pad(pool,-.15)
 }
 for(const [name,r] of Object.entries(plan)){
   if(!r)continue
   const by=overflow(r,lot)
   if(by>eps)warn('outside-lot',{name,by})
 }
 // Report the positive intersection, never just a shared face.
 function overlap(a,b,lowA,highA,lowB,highB){
   const u=plan[a],v=plan[b]
   if(!u||!v)return
   const x=span(u[0],right(u),v[0],right(v)),z=span(u[1],front(u),v[1],front(v))
   if(x<=eps||z<=eps)return
   const area=x*z
   if(lowA===undefined){warn('plan-overlap',{a,b,area});return}
   const y=span(lowA,highA,lowB,highB)
   if(y>eps)warn('volume-overlap',{a,b,area,depth:y,volume:area*y})
 }
 for(const name of ['pool','excavation']){
   const base=name==='pool'?levels.shellBottom:levels.cutBottom
   overlap(name,'basement',base,levels.rim,lower,floor)
   overlap(name,'house',base,levels.rim,floor,roof)
   for(const other of ['house','path','patio'])overlap(name,other)
 }
 overlap('house','patio')
 overlap('house','path')
 overlap('path','patio')
 const section={x:sectionX,ground:[[0,grade],[d,ground(d)]],profiles:{},floorSegments:[]}
 if(inside(house,sectionX)){
   // Subtract the stairwell from the slab in the cut. The building
   // profiles below describe outer envelopes, not filled solids.
   const breaks=inside(opening,sectionX)?[house[1],Math.max(house[1],opening[1]),Math.min(fz,front(opening)),fz]:[house[1],fz]
   for(let i=0;i<breaks.length;i+=2){
     const a=Math.max(house[1],breaks[i]),b=Math.min(fz,breaks[i+1])
     if(b-a>eps)section.floorSegments.push([[a,floor],[b,floor]])
   }
 }
 // Each profile is a Z,Y polyline at the same section X.
 const lines=[]
 function line(name,points,options={}){
   lines.push({name,points,...options})
 }
 function plane(name,r,y,depth=0){
   if(!r)return
   const at=z=>typeof y==='function'?y(z):y
   const points=corners(r).map(([x,z])=>[x,at(z),z])
   line(name,points,{closed:true,...(depth?{extrude:{by:[0,depth,0]}}:{})})
   if(inside(r,sectionX)){
     const a=r[1],b=front(r)
     const p=[[a,at(a)],[b,at(b)]]
     if(depth)p.push([b,at(b)+depth],[a,at(a)+depth],[a,at(a)])
     section.profiles[name]=p
   }
 }
 plane('garden',lot,ground)
 plane('house',house,floor,height)
 if(basement)plane('basement',basement,lower,floor-lower)
 if(door){
   const x=door[0],u=right(door)
   line('entrance',[[x,floor,fz],[x,floor+doorHeight,fz],[u,floor+doorHeight,fz],[u,floor,fz]])
   if(inside(door,sectionX))section.profiles.entrance=[[fz,floor],[fz,floor+doorHeight]]
 }
 if(opening){
   const {riser,tread}=connections.stairs
   plane('opening',opening,floor)
   const profile=[[opening[1],lower]]
   for(let j=1;j<=steps;j++){
     const y=j===steps?floor:lower+riser*j
     profile.push([opening[1]+(j-1)*tread,y],[opening[1]+j*tread,y])
   }
   line('stairs',profile.map(([z,y])=>[opening[0],y,z]),{repeat:{count:2,step:[opening[2],0,0]}})
   line('stairs',[opening[0],right(opening)].map(x=>[x,lower+riser,opening[1]]),
     {repeat:{count:steps,step:[0,riser,tread]}})
   if(inside(opening,sectionX))section.profiles.stairs=profile
 }
 plane('patio',patio,floor)
 if(path)plane('path',path,z=>floor+(ground(front(path))-floor)*(z-path[1])/path[3])
 if(pool){
   plane('excavation',plan.excavation,levels.cutBottom,levels.rim-levels.cutBottom)
   plane('pool',pool,levels.shellBottom,poolDepth)
   plane('water',plan.water,levels.water)
 }
 if(!inside(house,sectionX))warn('section-misses-house',{sectionX})
 // A flush threshold does not rule out a buried surface farther along.
 const terrainSpans={}
 for(const name of ['patio','path']){
   const r=plan[name],offsets=terrainOffsets[name]
   if(!r)continue
   const above=terrainSpan(r,offsets,1),below=terrainSpan(r,offsets,-1)
   terrainSpans[name]={above,below}
   if(below)warn('below-grade',{name,...below})
 }
 // Keep IDs stable when an optional feature disappears. Fit every line
 // together, including any geometry that falls outside the lot.
 const partsByName={garden:0,house:1,basement:2,entrance:3,stairs:4,opening:5,patio:6,path:7,excavation:8,pool:9,water:10}
 const palette=['#58c99a','#fff2da','#cda3fa','#ff965c','#ffbe65','#ffe4a8','#efc686','#b4d38f','#9a7c66','#67afdb','#70f3ff']
 const origin=[w/2,grade,d/2]
 let radius=1
 for(const l of lines)for(const p of l.points)for(let k=0;k<3;k++){
   const delta=p[k]-origin[k],end=delta+(l.extrude?.by[k]??0)+(l.repeat?(l.repeat.count-1)*l.repeat.step[k]:0)
   radius=Math.max(radius,Math.abs(delta),Math.abs(end))
 }
 const scale=600/radius
 const vector=p=>p.map(c=>c*scale)
 const strokes=lines.map(({name,points,closed,repeat,extrude})=>{
   const part=partsByName[name]
   const s={part,color:palette[part],points:points.map(p=>vector(p.map((c,i)=>c-origin[i])))}
   if(closed)s.closed=true
   if(repeat)s.repeat={count:repeat.count,step:vector(repeat.step)}
   if(extrude)s.extrude={by:vector(extrude.by)}
   return s
 })
 return {unit:'m',northDeg,plan,levels,terrainOffsets,terrainSpans,connections,section,warnings,
   assumptions:{defaults,terrain:'linear along +Z',access:'front (+Z), centre of house',
     ...(pool?{pool:{cutMargin:.35,extraDepth:.25,waterInset:.15,freeboard:.08}}:{})},
   limits:'Concept geometry only. No structural, planning, building services or regulatory validation.',
   transform:{origin,scale},partsByName,source:{strokes,coverParts:true}}
}
