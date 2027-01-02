// cloud.js: the skin of a 3D model as points, spread evenly where the eye can reach it. For the world "model" and for whoever draws with points.
// cloud({scene:"ring.json"|"x.glb"|"x.obj"|"x.stl"|"x.rvp"|"x.geo.json"|{objects:[...]}}, n) -> Float32Array, 12 numbers per point: x y z light · nx ny nz metal · r g b piece
// Longest side = 900, centred, y up, z towards the camera. light 0..1 = lamps, shadows and hollows of the scene; r g b as in a photograph (sRGB 0..1)
import fs from'node:fs';import path from'node:path';import{fileURLToPath}from'node:url';import{createHash}from'node:crypto'
import{build,extent}from'./shape.js';import{makeLight}from'./light.js';import{surface}from'./mesh.js';import{readGlb,pose,posedMesh}from'./glb.js';import{inside,sceneOf,stamp}from'./scenefile.js';import{toSrgb,toLin}from'./color.js'
const {min,max,abs,sqrt,hypot,round,floor,PI}=Math,clamp=(x,a,b)=>x<a?a:x>b?b:x,CACHE=path.join(path.dirname(fileURLToPath(import.meta.url)),'..','.cache','cloud'),VERSION=4
export async function cloud(spec,n=1<<18,{base='.',time={},cache=true}={}){
  if(typeof spec==='string'||spec?.objects||spec?.gears!==undefined||spec?.design!==undefined||spec?.rigidBodies!==undefined||spec?.street!==undefined||spec?.strokes!==undefined||spec?.parametric!==undefined||spec?.disc===true||spec?.text!==undefined)spec={scene:spec}
  if(!spec?.scene)throw Error('cloud: set scene to a project scene, .glb, .obj, .stl, .geo.json or .rvp')
  if(!Number.isFinite(n))throw Error('cloud: invalid point count')
  n=round(clamp(n,100,2e6))
  if(typeof spec.scene==='string'&&/\.geo\.json$/i.test(spec.scene)){
    const {geometryCloud}=await import('./geometry-cloud.js')
    return geometryCloud(inside(base,spec.scene,'model'),n,time.t??0)
  }
  if(typeof spec.scene==='string'&&/\.ply$/i.test(spec.scene)){
    const {plyCloud}=await import('./ply.js')
    return plyCloud(inside(base,spec.scene,'model'),n)
  }
  if(spec.scene.gears!==undefined){
    const {gearSource}=await import('./machine/gear-source.js')
    return gearSource(spec.scene,n)
  }
  if(spec.scene.design!==undefined){
    const {designCloud}=await import('./design-3d.js')
    return designCloud(spec.scene,n)
  }
  if(spec.scene.rigidBodies!==undefined){
    const {rigidCloud}=await import('./rigid-source.js')
    return rigidCloud(spec.scene,n)
  }
  if(spec.scene.street!==undefined){
    if(Object.keys(spec.scene).some(k=>k!=='street'))throw Error('street: use layers for separate subjects')
    const {lineStreet}=await import('./line-street.js')
    const {strokeCloud}=await import('./stroke-cloud.js')
    return strokeCloud({strokes:lineStreet(spec.scene.street).strokes},n,{coverParts:true})
  }
  if(spec.scene.strokes!==undefined){
    const {strokeCloud}=await import('./stroke-cloud.js')
    return strokeCloud(spec.scene,n)
  }
  if(spec.scene.parametric!==undefined){
    const {parametricCloud}=await import('./parametric-cloud.js')
    return parametricCloud(spec.scene,n)
  }
  if(spec.scene.disc===true){
    const {discCloud}=await import('./particle-disc.js')
    return discCloud(spec.scene,n)
  }
  if(spec.scene.text!==undefined&&!spec.scene.objects){
    const {textCloud}=await import('./particle-text.js')
    return textCloud(spec.scene,n)
  }
  const d=sceneOf(spec.scene,base,'model',{particles:true})
  if(/\.rvp$/i.test(d.file)){
    const {readParticles}=await import('./particle-pack.js')
    return readParticles(d.file,n)
  }
  const obj=/\.obj$/i.test(d.file)?await import('./obj.js'):null
  let f
  if(cache){
    const deps=obj?obj.objDependencies(d.file,base).map(file=>fs.existsSync(file)?stamp({file}):file):[]
    f=path.join(CACHE,createHash('sha1').update([d.file&&/\.glb$/i.test(d.file)?'glb-rig-1':VERSION,stamp(d,base),...deps,n,JSON.stringify(time)].join()).digest('hex').slice(0,20)+'.bin')
    if(fs.existsSync(f)&&fs.statSync(f).size===48*n){
      fs.utimesSync(f,new Date(),new Date())
      const b=fs.readFileSync(f)
      return new Float32Array(b.buffer,b.byteOffset,b.byteLength/4)
    }
  }
  const model=!d.file?null:obj?await obj.readObj(d.file,base):
    /\.stl$/i.test(d.file)?(await import('./stl.js')).readStl(d.file,base):await readGlb(d.file)
  const o=spread(model?await fromMesh(model,d.file,time):await fromScene(d.scene,base,time),n)
  if(cache){
    fs.mkdirSync(CACHE,{recursive:true})
    const t=`${f}.${process.pid}`
    fs.writeFileSync(t,Buffer.from(o.buffer))
    fs.renameSync(t,f)
    for(const [q] of fs.readdirSync(CACHE).filter(q=>q.endsWith('.bin')).map(q=>[q,fs.statSync(path.join(CACHE,q)).mtimeMs]).sort((a,b)=>b[1]-a[1]).slice(8))
      fs.rmSync(path.join(CACHE,q),{force:true})
  }
  return o
}
// ---- both sources become: triangles T (9 numbers each), look(t,u,v,o) = what is on that spot, lamps
async function fromScene(scene,base,time){const S={...scene,sky:undefined,fog:undefined},B=await build(S,{base});B.set(time);const L=makeLight(S,B);L.frame();const T=[],who=[],boxes=[];for(let q=0;q<B.count;q++){const b=B.bounds.slice(q*4,q*4+4);if(b[3]<1e6)boxes.push([q,extent(B.objs[q],b)])}if(!boxes.length)throw new Error('cloud: only closed objects have a skin (a plane has no end)');const side=b=>max(b[3]-b[0],b[4]-b[1],b[5]-b[2]),big=max(...boxes.map(b=>side(b[1])));for(const [q,b] of boxes){const s=surface(B.objs[q],b,clamp(round(104*sqrt(side(b)/big)),36,104));for(let i=0;i<s.tri.length;i++)T.push(s.pos[s.tri[i]*3],s.pos[s.tri[i]*3+1],s.pos[s.tri[i]*3+2]);for(let i=0;i<s.tri.length;i+=3)who.push(q)}
  const c=[0,0,0],A=B.args(),e=big*4e-4,near=big*.0025,one=boxes.length===1,num=(v,o)=>typeof v==='number'?v:v(o[0],o[1],o[2],o[3],o[4],o[5],...A)
  return{T:Float32Array.from(T),lamps:L.now(),look(t,u,v,o,foot){const q=who[t],f=B.objs[q];for(let k=0;k<3;k++)o[k]=T[t*9+k]*(1-u-v)+T[t*9+3+k]*u+T[t*9+6+k]*v;let x=0,y=0,z=0;for(let k=0;k<3;k++){const a=f(o[0]+e,o[1]-e,o[2]-e),b=f(o[0]-e,o[1]-e,o[2]+e),c=f(o[0]-e,o[1]+e,o[2]-e),d=f(o[0]+e,o[1]+e,o[2]+e);x=a-b-c+d;y=-a-b+c+d;z=-a+b-c+d;const l=hypot(x,y,z)||1;x/=l;y/=l;z/=l;const s=(a+b+c+d)/4;if(k===2||abs(s)<big*2e-5)break;const m=clamp(s,-big*.01,big*.01);o[0]-=x*m;o[1]-=y*m;o[2]-=z*m}o[3]=x;o[4]=y;o[5]=z;
    // covered by another object: nobody sees it
    if(B.map(o[0]+x*near,o[1]+y*near,o[2]+z*near)<near*.3)return false;const m=B.whos[q](o[0],o[1],o[2]),M=L.mats[m];M.print?.size(foot);M.color(c,o[0],o[1],o[2],x,y,z,...A);for(let k=0;k<3;k++)o[6+k]=c[k];o[9]=num(M.metal,o);o[10]=num(M.emit,o);o[11]=one?m:q;return true}}}
async function fromMesh(M,file,time,pair=false,attached=false){
  // Count instances before expanding them. Dense imports avoid boxed JS arrays
  // and do not allocate colour or UV buffers unless they are actually used.
  let count=0,hasUV=false,hasColor=false
  for(const node of M.nodes)for(const p of M.meshes[node.mesh]?.prims||[]){
    if(p.tri.length%3||!M.materials[p.material])throw Error('cloud: invalid triangle list or material')
    count+=p.tri.length/3
    if(p.uv)hasUV=true
    if(p.col)hasColor=true
  }
  if(!count)throw Error(`"${path.basename(file)}" has no triangles`)
  if(pair&&count>500_000)throw Error('rig_pair: reduce instanced geometry to 500000 triangles')
  if(count>2_000_000)throw Error('cloud: reduce instanced geometry to 2 million triangles')
  const W=pose(M,time.t||0),T=new Float64Array(count*9),N=new Float32Array(count*9)
  // Attached poses only need geometry and membership. UV, material,
  // visibility and vertex colour are fixed by the original attachment.
  const U=hasUV&&!attached?new Float32Array(count*6):null,C=hasColor&&!attached?new Float32Array(count*9):null
  const parts=new Uint32Array(count),materials=attached?null:new Uint32Array(count)
  let part=0,vertex=0,triangle=0
  M.nodes.forEach((d,i)=>{
    const {w,m}=posedMesh(M,i,time.t||0,W,time.shapes)
    if(!m)return
    // Cofactors: inverse-transpose up to a common factor. Unlike the position
    // matrix this keeps normals perpendicular under non-uniform scale.
    const cross=(a,b)=>[w[a+1]*w[b+2]-w[a+2]*w[b+1],w[a+2]*w[b]-w[a]*w[b+2],w[a]*w[b+1]-w[a+1]*w[b]]
    const x=cross(4,8),y=cross(8,0),z=cross(0,4)
    const sign=w[0]*x[0]+w[1]*x[1]+w[2]*x[2]<0?-1:1
    // In a pair preserve the original corner order even if a scale changes sign.
    const ix=sign<0&&!pair?[0,2,1]:[0,1,2]
    for(const p of m.prims){
      for(let t=0;t<p.tri.length;t+=3){
        for(const k of ix){
          const v=p.tri[t+k],a=p.pos.subarray(v*3,v*3+3),n=p.nor.subarray(v*3,v*3+3)
          for(let j=0;j<3;j++){
            T[3*vertex+j]=w[j]*a[0]+w[4+j]*a[1]+w[8+j]*a[2]+w[12+j]
            N[3*vertex+j]=sign*(x[j]*n[0]+y[j]*n[1]+z[j]*n[2])
            if(C)C[3*vertex+j]=p.col?p.col[v*3+j]:1
          }
          if(U&&p.uv){
            U[vertex*2]=p.uv[v*2]
            U[vertex*2+1]=p.uv[v*2+1]
          }
          vertex++
        }
        parts[triangle]=part
        if(materials)materials[triangle]=p.material
        triangle++
      }
    }
    part++
  })
  // The lamps are made for objects about two units big.
  if(!pair)normaliseMeshes(T)
  const lamps=attached?null:makeLight({objects:[]},await build({objects:[{shape:'sphere',r:1}]})).now()
  const px=[0,0,0,0]
  const read=(m,u,v)=>{const X=m.move;if(X){const c=Math.cos(X.turn),s=Math.sin(X.turn),a=u*X.scale[0],b=v*X.scale[1];u=c*a+s*b+X.offset[0];v=-s*a+c*b+X.offset[1]}const x=(u-floor(u))*m.w-.5,y=(v-floor(v))*m.h-.5,i=floor(x),j=floor(y),fx=x-i,fy=y-j;px.fill(0);for(const [a,b,w] of [[0,0,(1-fx)*(1-fy)],[1,0,fx*(1-fy)],[0,1,(1-fx)*fy],[1,1,fx*fy]]){const o=(((j+b+m.h)%m.h)*m.w+(i+a+m.w)%m.w)*4;for(let k=0;k<4;k++)px[k]+=m.data[o+k]*w}return px}
  return{T,lamps,flip:true,look(t,u,v,o){
    const w=1-u-v,id=parts[t]
    const mix=(A,k,s)=>A?A[t*3*s+k]*w+A[t*3*s+s+k]*u+A[t*3*s+2*s+k]*v:0
    for(let k=0;k<3;k++){o[k]=mix(T,k,3);o[3+k]=mix(N,k,3)}
    let l=hypot(o[3],o[4],o[5])
    if(!l){
      const a=t*9,b=a+3,c=a+6
      for(let k=0;k<3;k++){
        const u=(k+1)%3,v=(k+2)%3
        o[3+k]=(T[b+u]-T[a+u])*(T[c+v]-T[a+v])-(T[b+v]-T[a+v])*(T[c+u]-T[a+u])
      }
      l=hypot(o[3],o[4],o[5])
      if(!l)return false
    }
    for(let k=3;k<6;k++)o[k]/=l
    o[11]=id
    if(attached)return true
    const m=M.materials[materials[t]]
    for(let k=0;k<3;k++)o[6+k]=(C?mix(C,k,3):1)*m.color[k]
    if(m.map){
      const q=read(m.map,mix(U,0,2),mix(U,1,2))
      if(m.alpha==='MASK'&&q[3]/255*m.color[3]<m.cut)return false
      for(let k=0;k<3;k++)o[6+k]*=toLin(q[k]/255)
    }
    o[9]=m.metal*(m.orm?read(m.orm,mix(U,0,2),mix(U,1,2))[2]/255:1)
    const em=max(...m.emit)
    if(em>max(o[6],o[7],o[8]))for(let k=0;k<3;k++)o[6+k]=m.emit[k]/em
    o[10]=min(1,em)
    return true
  }}
}
// One coordinate frame for all poses. A translating joint must move through
// the shot rather than being re-centered by an independent fit per pose.
function normaliseMeshes(...surfaces){
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity]
  for(const T of surfaces)for(let i=0;i<T.length;i++){
    lo[i%3]=min(lo[i%3],T[i]);hi[i%3]=max(hi[i%3],T[i])
  }
  const z=2/max(1e-9,...hi.map((v,k)=>v-lo[k]))
  for(const T of surfaces)for(let i=0;i<T.length;i++)T[i]=(T[i]-(lo[i%3]+hi[i%3])/2)*z
}

export async function cloudPosePair(base,source,{from=0,to,count=32768,curves,aliases,path:route='auto'}={}){
  if(!['auto','linear','midpoint'].includes(route))throw Error('rig_pair: path must be auto, linear or midpoint')
  if(typeof source!=='string'||!/^assets\/.+\.glb$/i.test(source)||source.split('/').includes('..'))
    throw Error('rig_pair: choose assets/<name>.glb')
  if(!Number.isSafeInteger(count)||count<100||count>262144)throw Error('rig_pair: count must be 100..262144')
  if(![from,to].every(t=>Number.isFinite(t)&&t>=0)||from===to)throw Error('rig_pair: choose two different times in seconds')
  const file=inside(base,source,'rig_pair'),stat=fs.statSync(file)
  if(!stat.isFile()||stat.size>128e6)throw Error('rig_pair: expected a GLB up to 128 MB')
  const model=await readGlb(file)
  const tracks=model.nodes.flatMap(d=>Object.values(d.move??{}))
  // Avoid inventing in-betweens across a hard step or an animation loop.
  const rotating=model.nodes.some(d=>d.move?.r && d.move.r.times.length>1)
  // Two equal endpoints can hide a lift, a scale pulse or a changing
  // blend shape. Check interior keys in animation time, including playback
  // backwards or within a later repetition. A cubic can turn between keys.
  const lo=min(from,to)%model.seconds,hi=max(from,to)%model.seconds
  const auto=route==='auto'&&model.seconds>0&&!tracks.some(t=>t.step)&&
    floor(from/model.seconds)===floor(to/model.seconds)
  const curved=rotating||tracks.some(t=>t.cubic)
  // A single shared LINEAR key is an actual change of direction, possibly
  // well before or after 50%. Repeated tracks often share this timestamp.
  let knot,multiple=false
  if(auto&&!curved){
    scan:for(const track of tracks)for(const t of track.times)if(t>lo&&t<hi){
      if(knot!==undefined&&t!==knot){multiple=true;break scan}
      knot=t
    }
  }
  const probe=route==='midpoint'||auto&&(curved||knot!==undefined)
  const keyTime=knot!==undefined&&!multiple&&curves===undefined?
    floor(from/model.seconds)*model.seconds+knot:undefined
  const phase=(keyTime-from)/(to-from)
  const keyed=phase>=1e-6&&phase<=1-1e-6
  const midTime=keyed?keyTime:from*.5+to*.5
  let face,initial,final,middle
  if(curves!==undefined){
    const {shapeValues}=await import('./blender-shot.js')
    initial=shapeValues(base,{curves,aliases},from)
    final=shapeValues(base,{curves,aliases},to)
    if(probe)middle=shapeValues(base,{curves,aliases},midTime)
    const keys=new Set(model.nodes.flatMap(d=>d.mesh!==undefined&&d.targetNames||[]))
    const channels=Object.keys(initial)
    face={matched:channels.filter(k=>keys.has(k)),unmatched:channels.filter(k=>!keys.has(k))}
    if(!face.matched.length)throw Error('rig_pair: no matching facial keys in mesh.extras.targetNames. Check aliases.')
  }else if(aliases!==undefined)throw Error('rig_pair: aliases require curves')
  else if(!(model.seconds>0))throw Error('rig_pair: this GLB has no timed animation')
  const first=await fromMesh(model,file,{t:from,shapes:initial},true)
  const second=await fromMesh(model,file,{t:to,shapes:final},true,true)
  const mid=probe?await fromMesh(model,file,{t:midTime,shapes:middle},true,true):null
  if(mid)normaliseMeshes(first.T,mid.T,second.T)
  else normaliseMeshes(first.T,second.T)
  const target=new Float32Array(count*12)
  const poses=[{mesh:second,rows:target}]
  const via=mid?new Float32Array(count*12):null
  if(mid)poses.push({mesh:mid,rows:via})
  const start=spread(first,count,poses)
  let maxTravel=0,travel=0,moved=0
  let maxDeviation=0,maxNormalChange=0
  for(let k=0;k<target.length;k+=12){
    const d=hypot(start[k]-target[k],start[k+1]-target[k+1],start[k+2]-target[k+2])
    if(d>.001)moved++
    maxTravel=max(maxTravel,d);travel+=d
    if(via){
      const deviation=j=>via[j]-(keyed?start[j]*(1-phase)+target[j]*phase:(start[j]+target[j])*.5)
      maxDeviation=max(maxDeviation,hypot(deviation(k),deviation(k+1),deviation(k+2)))
      maxNormalChange=max(maxNormalChange,hypot(deviation(k+4),deviation(k+5),deviation(k+6)))
    }
  }
  const keep=via&&(route==='midpoint'||maxDeviation>.1||maxNormalChange>.01)
  return {start,target,face,seconds:model.seconds,moved,maxTravel,meanTravel:travel/count,
    ...(keep?{via,midpoint:{time:midTime,maxDeviation,maxNormalChange,...(keyed?{phase,interpolation:'linear'}:{})}}:{})}
}

// ---- small pictures of the depth from many sides: what can be seen, how hollow it is, what the lamps reach
function depth(T,c,r,d,R){const u=abs(d[1])>.95?[1,0,0]:(l=>[d[2]/l,0,-d[0]/l])(hypot(d[0],d[2])),v=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]],Z=new Float32Array(R*R).fill(-1e9),k=R/2/r*.98,h=R/2,P=new Float64Array(9);for(let t=0;t<T.length;t+=9){for(let q=0;q<3;q++){const x=T[t+q*3]-c[0],y=T[t+q*3+1]-c[1],z=T[t+q*3+2]-c[2];P[q*3]=(x*u[0]+y*u[1]+z*u[2])*k+h;P[q*3+1]=(x*v[0]+y*v[1]+z*v[2])*k+h;P[q*3+2]=x*d[0]+y*d[1]+z*d[2]}const D=(P[3]-P[0])*(P[7]-P[1])-(P[4]-P[1])*(P[6]-P[0]);const x0=max(0,floor(min(P[0],P[3],P[6]))),x1=min(R-1,floor(max(P[0],P[3],P[6]))),y0=max(0,floor(min(P[1],P[4],P[7]))),y1=min(R-1,floor(max(P[1],P[4],P[7])));if(abs(D)<1e-9)continue;for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const X=x+.5-P[0],Y=y+.5-P[1],a=(X*(P[7]-P[1])-Y*(P[6]-P[0]))/D,b=((P[3]-P[0])*Y-(P[4]-P[1])*X)/D;if(a<0||b<0||a+b>1)continue;const z=P[2]+(P[5]-P[2])*a+(P[8]-P[2])*b,i=y*R+x;if(z>Z[i])Z[i]=z}}
  const cell=2*r/R;return{d,sees(o,nd,wide){const x=o[0]-c[0],y=o[1]-c[1],z=o[2]-c[2],a=(x*u[0]+y*u[1]+z*u[2])*k+h,b=(x*v[0]+y*v[1]+z*v[2])*k+h,q=x*d[0]+y*d[1]+z*d[2]+cell*(1.5+2*min(6,sqrt(1-min(1,nd*nd))/max(.1,abs(nd))));if(!wide)return Z[clamp(floor(b),0,R-1)*R+clamp(floor(a),0,R-1)]<=q?1:0;let s=0;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++)if(Z[clamp(floor(b+j*1.6),0,R-1)*R+clamp(floor(a+i*1.6),0,R-1)]<=q)s++;return s/9}}}
const part=v=>{v=v&1023;v=(v|v<<16)&0x30000FF;v=(v|v<<8)&0x300F00F;v=(v|v<<4)&0x30C30C3;return(v|v<<2)&0x9249249}
function spread({T,look,lamps,flip},n,pair){
  // Optional barycentric attachment for each reservoir slot. Keep triangle,
  // both coordinates and the normal side through replacement and permutation.
  const anchors=pair?new Float64Array(4*n):null
  const nt=T.length/9,lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=0;i<T.length;i++){lo[i%3]=min(lo[i%3],T[i]);hi[i%3]=max(hi[i%3],T[i])}const c=lo.map((v,k)=>(v+hi[k])/2),r=hypot(...hi.map((v,k)=>v-lo[k]))/2,area=new Float64Array(nt),key=new Uint32Array(nt);let all=0;for(let t=0;t<nt;t++){const p=T.subarray(t*9,t*9+9),a=[p[3]-p[0],p[4]-p[1],p[5]-p[2]],b=[p[6]-p[0],p[7]-p[1],p[8]-p[2]];area[t]=hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])/2;all+=area[t];const q=k=>clamp(floor(((p[k]+p[3+k]+p[6+k])/3-lo[k])/(hi[k]-lo[k]+1e-9)*1024),0,1023);key[t]=part(q(0))|part(q(1))<<1|part(q(2))<<2}
  if(!(all>0&&Number.isFinite(all)))throw Error('cloud: model has no finite surface area')
  // neighbours stay neighbours in this order, so a constant step along it spreads the points evenly
  const ord=Uint32Array.from({length:nt},(_,i)=>i).sort((a,b)=>key[a]-key[b]),G=PI*(3-sqrt(5)),eyes=[];for(let i=0;i<26;i++){const y=1-2*(i+.5)/26,s=sqrt(1-y*y),d=[s*Math.cos(i*G),y,s*Math.sin(i*G)];eyes.push(depth(T,c,r,d,320))}const E=[...lamps.E.map(l=>({l,z:depth(T,c,r,(q=>q.map(v=>v/hypot(...q)))(l.p.map((v,k)=>v-c[k])),512)})),...(lamps.sun?[{sun:lamps.sun,z:depth(T,c,r,lamps.sun.D,512)}]:[])]
  const amb=(b,k)=>{const h=b*.5+.5;return(h>.5?lamps.aS[k]+(lamps.aT[k]-lamps.aS[k])*(h*2-1):lamps.aB[k]+(lamps.aS[k]-lamps.aB[k])*h*2)*lamps.a1},o=new Float64Array(12),foot=sqrt(all/n)*.6,keep=new Float32Array(13*n);let seed=7;const rnd=()=>{seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
  const pass=want=>{
    if(!Number.isFinite(want)||want>Math.max(20_000_000,100*n))throw Error('cloud: very little of the surface is visible, simplify hidden geometry')
    const step=all/want;let at=step*rnd(),sum=0,j=0,got=0;for(const t of ord){sum+=area[t];while(at<sum){at+=step;j++;let u=(j*.7548776662466927+.5)%1,v=(j*.5698402909980532+.5)%1;if(u+v>1){u=1-u;v=1-v}if(!look(t,u,v,o,foot))continue;let see=0,back=0,sky=0,full=0;for(const e of eyes){const nd=o[3]*e.d[0]+o[4]*e.d[1]+o[5]*e.d[2];if(nd>.08){full+=nd;const s=e.sees(o,nd);if(s){see++;sky+=nd}}else if(flip&&nd<-.08&&!see)back+=e.sees(o,nd)}if(!see){if(!back)continue;for(let k=3;k<6;k++)o[k]=-o[k];sky=full}const ao=min(1,sky/(full||1)*1.12);let L=0;for(let k=0;k<3;k++)L+=amb(o[4],k)*ao*[.3,.59,.11][k];for(const {l,sun,z} of E){let f,c3;if(sun){f=max(0,o[3]*sun.D[0]+o[4]*sun.D[1]+o[5]*sun.D[2]);c3=sun.C}else{const x=l.p[0]-o[0],y=l.p[1]-o[1],w=l.p[2]-o[2],d2=x*x+y*y+w*w,q=sqrt(d2),cl=-(x*l.n[0]+y*l.n[1]+w*l.n[2])/q;if(cl<=0)continue;const wr=min(.35,l.R/q*.35);f=max(0,((o[3]*x+o[4]*y+o[5]*w)/q+wr)/(1+wr))*cl*l.A/(PI*d2+l.A);c3=l.c}if(f>0){const D=z.d;L+=(c3[0]*.3+c3[1]*.59+c3[2]*.11)*f*z.sees(o,o[3]*D[0]+o[4]*D[1]+o[5]*D[2],true)}}
      // Reservoir sampling bounds working memory even when occlusion was
      // overestimated in the small visibility probe.
      const target=got<n?got:floor(rnd()*(got+1))
      got++
      if(target<n){
        if(anchors){
          const j=target*4
          anchors[j]=t;anchors[j+1]=u;anchors[j+2]=v;anchors[j+3]=see?1:-1
        }
        const q=target*13
        keep[q]=o[0];keep[q+1]=o[1];keep[q+2]=o[2];keep[q+3]=L
        keep[q+4]=o[3];keep[q+5]=o[4];keep[q+6]=o[5];keep[q+7]=clamp(o[9],0,1)
        for(let k=0;k<3;k++)keep[q+8+k]=toSrgb(clamp(o[6+k],0,1))
        keep[q+11]=o[11];keep[q+12]=o[10]
      }
    }}
    return got
  }
  // Estimate hidden area, then request one even spread over the whole model.
  const probe=min(n,20000),share=pass(probe)/probe
  if(share<.001)throw Error('cloud: nothing of this model can be seen')
  const want=n*1.03/share
  let got=pass(want)
  if(got<n&&got>0)got=pass(want*n/got*1.03)
  if(!got)throw Error('cloud: no visible points on this model')
  const m=min(got,n),idx=Uint32Array.from({length:m},(_,i)=>i)
  for(let i=0;i<m;i++){
    const j=i+floor(rnd()*(m-i)),q=idx[i]
    idx[i]=idx[j];idx[j]=q
  }
  const S=pair?450:900/max(...hi.map((v,k)=>v-lo[k])),bright=[]
  for(let i=0;i<m;i+=max(1,m>>12))bright.push(keep[idx[i]*13+3])
  bright.sort((a,b)=>a-b)
  const top=max(1e-4,bright[floor(bright.length*.98)]),out=new Float32Array(n*12)
  for(let i=0;i<n;i++){
    const slot=idx[i%m],q=slot*13,row=i*12
    for(let k=0;k<12;k++)out[row+k]=keep[q+k]
    for(let k=0;k<3;k++)out[row+k]=(keep[q+k]-(pair?0:c[k]))*S
    out[row+3]=min(1,keep[q+3]/top+keep[q+12])
    if(pair)for(const {mesh,rows:b} of pair){
      const a=slot*4
      if(!mesh.look(anchors[a],anchors[a+1],anchors[a+2],o,foot)||o[11]!==out[row+11])
        throw Error('rig_pair: pose lost a sampled triangle or material')
      // Preserve source albedo, light and part ID even when a surface becomes hidden.
      b.set(out.subarray(row,row+12),row)
      for(let k=0;k<3;k++){
        b[row+k]=Math.fround(o[k])*S
        b[row+4+k]=o[k+3]*anchors[a+3]
      }
    }
  }
  return out
}
