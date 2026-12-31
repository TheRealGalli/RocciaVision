// glb.js: glTF 2.0 binary, written, read back and checked here. Metres, y up, the front looks towards +z.
// A model in memory: {nodes:[{name,parent,t,r,s,mesh,move:{times,t,r,s}}], meshes:[{name,prims:[{pos,nor,col,uv,tan,tri,material}]}],
//  materials:[{name,color:[r,g,b,a] linear,metal,rough,map,orm,bump,emit,coat,sheen,glass,ior}], images:[Buffer], seconds}
import {deformation,bindRig,readMotion,key,sampleInstance} from './glb-skin.js'
import fs from'node:fs';import{loadImage,createCanvas}from'@napi-rs/canvas';import{openEdges}from'./mesh.js'
const {min,max,abs,hypot}=Math,ID=[0,0,0],ONE=[0,0,0,1],r6=v=>+v.toFixed(6)
export function writeGlb(M){const views=[],acc=[],bin=[];let off=0
  const put=(a,target)=>{const b=Buffer.isBuffer(a)?a:Buffer.from(a.buffer,a.byteOffset,a.byteLength),pad=(4-b.length%4)%4;views.push({buffer:0,byteOffset:off,byteLength:b.length,...(target?{target}:{})});bin.push(b);if(pad)bin.push(Buffer.alloc(pad));off+=b.length+pad;return views.length-1}
  const TY={1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4'},A=(a,n,target,x={})=>{const ct=a instanceof Float32Array?5126:a instanceof Uint32Array?5125:a instanceof Uint16Array?5123:5121;acc.push({bufferView:put(a,target),componentType:ct,count:a.length/n,type:TY[n],...x});return acc.length-1},range=(a,n)=>{const lo=Array(n).fill(Infinity),hi=Array(n).fill(-Infinity);for(let i=0;i<a.length;i++){lo[i%n]=min(lo[i%n],a[i]);hi[i%n]=max(hi[i%n],a[i])}return{min:lo,max:hi}}
  const used=new Set(),ext=(o,k,v)=>{used.add(k);(o.extensions??={})[k]=v;return o},images=(M.images||[]).map((b,i)=>({name:'texture'+(i||''),mimeType:b[0]===0x89?'image/png':'image/jpeg',bufferView:put(b)})),tex=i=>({index:i})
  const materials=M.materials.map(m=>{const c=(m.color||[1,1,1,1]).map(r6),o={name:m.name,pbrMetallicRoughness:{baseColorFactor:c,metallicFactor:r6(m.metal??0),roughnessFactor:r6(m.rough??1),...(m.map!==undefined?{baseColorTexture:tex(m.map)}:{}),...(m.orm!==undefined?{metallicRoughnessTexture:tex(m.orm)}:{})}};if(m.orm!==undefined)o.occlusionTexture=tex(m.orm);if(m.bump!==undefined)o.normalTexture=tex(m.bump);if(c[3]<1)o.alphaMode='BLEND';if(m.twoSided)o.doubleSided=true
    if(m.emit){const k=max(...m.emit);o.emissiveFactor=m.emit.map(v=>r6(k>1?v/k:v));if(k>1)ext(o,'KHR_materials_emissive_strength',{emissiveStrength:r6(k)})}if(m.coat)ext(o,'KHR_materials_clearcoat',{clearcoatFactor:r6(m.coat),clearcoatRoughnessFactor:.05});if(m.sheen)ext(o,'KHR_materials_sheen',{sheenColorFactor:m.sheen.map(r6),sheenRoughnessFactor:.5});if(m.ior)ext(o,'KHR_materials_ior',{ior:m.ior});return o})
  const meshes=M.meshes.map(m=>({name:m.name,primitives:m.prims.map(p=>{const n=p.pos.length/3,a={POSITION:A(p.pos,3,34962,range(p.pos,3)),NORMAL:A(p.nor,3,34962)};if(p.tan)a.TANGENT=A(p.tan,4,34962);if(p.uv)a.TEXCOORD_0=A(p.uv,2,34962);if(p.col){const c=new Uint16Array(n*4);for(let i=0;i<n;i++){for(let j=0;j<3;j++)c[i*4+j]=Math.round(min(1,max(0,p.col[i*3+j]))*65535);c[i*4+3]=65535}a.COLOR_0=A(c,4,34962,{normalized:true})}return{attributes:a,indices:A(n<65535?Uint16Array.from(p.tri):Uint32Array.from(p.tri),1,34963),material:p.material}})}))
  const nodes=M.nodes.map(d=>({name:d.name,...(d.mesh!==undefined?{mesh:d.mesh}:{})})),roots=[];M.nodes.forEach((d,i)=>{const o=nodes[i],s=typeof d.s==='number'?[d.s,d.s,d.s]:d.s||[1,1,1];if((d.t||ID).some(v=>abs(v)>1e-9))o.translation=d.t.map(r6);if(abs((d.r||ONE)[3])<1-1e-12)o.rotation=d.r.map(v=>+v.toFixed(8));if(s.some(v=>abs(v-1)>1e-9))o.scale=s.map(r6);if(d.parent>=0)(nodes[d.parent].children??=[]).push(i);else roots.push(i)})
  const samplers=[],channels=[];M.nodes.forEach((d,node)=>{const m=d.move;if(!m)return;for(const [k,path,n] of [['t','translation',3],['r','rotation',4],['s','scale',3]]){if(!m[k])continue;const {times,values}=m[k],a=Float32Array.from(times);samplers.push({input:A(a,1,0,range(a,1)),output:A(Float32Array.from(values.flat()),n),interpolation:'LINEAR'});channels.push({sampler:samplers.length-1,target:{node,path}})}})
  const js={asset:{version:'2.0',generator:'Roccia Vision',...(M.extras?{extras:M.extras}:{})},scene:0,scenes:[{name:M.name||'model',nodes:roots}],nodes,meshes,materials,accessors:acc,bufferViews:views,buffers:[{byteLength:off}]};if(images.length){js.images=images;js.samplers=[{magFilter:9729,minFilter:9987,wrapS:33071,wrapT:33071}];js.textures=images.map((_,source)=>({source,sampler:0}))}if(channels.length)js.animations=[{name:M.moveName||'move',samplers,channels}];if(used.size)js.extensionsUsed=[...used]
  let J=Buffer.from(JSON.stringify(js));J=Buffer.concat([J,Buffer.alloc((4-J.length%4)%4,32)]);const h=Buffer.alloc(20),t=Buffer.alloc(8);h.write('glTF',0);h.writeUInt32LE(2,4);h.writeUInt32LE(28+J.length+off,8);h.writeUInt32LE(J.length,12);h.write('JSON',16);t.writeUInt32LE(off,0);t.write('BIN\0',4,'latin1');return Buffer.concat([h,J,t,...bin])}
// ---- reading: only the file itself, no links
const CT={5120:[Int8Array,127],5121:[Uint8Array,255],5122:[Int16Array,32767],5123:[Uint16Array,65535],5125:[Uint32Array,1],5126:[Float32Array,1]},NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16}
function open(b){if(b.length<20||b.toString('latin1',0,4)!=='glTF')throw new Error('not a .glb file');if(b.readUInt32LE(4)!==2)throw new Error('only glTF version 2');if(b.readUInt32LE(8)>b.length)throw new Error('the file is cut short');let p=12,js=null,bin=null;while(p+8<=b.length){const n=b.readUInt32LE(p),k=b.readUInt32LE(p+4),d=b.subarray(p+8,p+8+n);if(k===0x4E4F534A)js??=JSON.parse(d.toString('utf8'));else if(k===0x004E4942)bin??=d;p+=8+n+(4-n%4)%4}if(!js)throw new Error('no description inside the .glb');return{js,bin:bin||Buffer.alloc(0)}}
function reader({js,bin}){
  const view=new DataView(bin.buffer,bin.byteOffset,bin.length)
  return (i,asIs)=>{
    const a=js.accessors?.[i]
    if(!a)throw Error('missing accessor '+i)
    const n=NC[a.type],[T,unit]=CT[a.componentType]||[]
    if(!T||!n||!Number.isSafeInteger(a.count)||a.count<=0||a.count*n>64_000_000)throw Error('invalid accessor '+i)
    const out=asIs?new T(a.count*n):new Float32Array(a.count*n)
    const scale=!asIs&&a.normalized?1/unit:1,lo=!asIs&&a.normalized?-unit:-Infinity
    function source(ref,count,type,width){
      const v=js.bufferViews?.[ref.bufferView],B=type?.BYTES_PER_ELEMENT
      if(!v||!B||(v.buffer??0)!==0||js.buffers?.[0]?.uri)throw Error('accessor '+i+' needs embedded data')
      const start=v.byteOffset??0,off=ref.byteOffset??0,step=v.byteStride??B*width
      if(![start,off,step,v.byteLength].every(x=>Number.isSafeInteger(x)&&x>=0)||step<B*width||
         off+(count-1)*step+B*width>v.byteLength||start+v.byteLength>bin.length)throw Error('accessor '+i+' goes outside its buffer view')
      const get={1:type===Int8Array?'getInt8':'getUint8',2:type===Int16Array?'getInt16':'getUint16',4:type===Float32Array?'getFloat32':'getUint32'}[B]
      return (row,col)=>view[get](start+off+step*row+B*col,true)
    }
    if(a.bufferView!==undefined){
      const read=source(a,a.count,T,n)
      for(let j=0;j<a.count;j++)for(let k=0;k<n;k++)out[j*n+k]=max(lo,read(j,k))*scale
    }
    const S=a.sparse
    if(S){
      if(!Number.isInteger(S.count)||S.count<1||S.count>a.count||![5121,5123,5125].includes(S.indices?.componentType))throw Error('invalid sparse accessor '+i)
      const idx=source(S.indices,S.count,CT[S.indices.componentType][0],1),val=source(S.values,S.count,T,n)
      let last=-1
      for(let j=0;j<S.count;j++){
        const row=idx(j,0)
        if(row<=last||row>=a.count)throw Error('invalid sparse index in accessor '+i)
        for(let k=0;k<n;k++)out[row*n+k]=max(lo,val(j,k))*scale
        last=row
      }
    }
    return out
  }
}
const mat4=(t,r,s)=>{const [x,y,z,w]=r;return[(1-2*(y*y+z*z))*s[0],2*(x*y+z*w)*s[0],2*(x*z-y*w)*s[0],0,2*(x*y-z*w)*s[1],(1-2*(x*x+z*z))*s[1],2*(y*z+x*w)*s[1],0,2*(x*z+y*w)*s[2],2*(y*z-x*w)*s[2],(1-2*(x*x+y*y))*s[2],0,t[0],t[1],t[2],1]}
export const mul4=(a,b)=>{const o=Array(16).fill(0);for(let c=0;c<4;c++)for(let r=0;r<4;r++)for(let k=0;k<4;k++)o[c*4+r]+=a[k*4+r]*b[c*4+k];return o}
export async function readGlb(file){const b=Buffer.isBuffer(file)?file:fs.readFileSync(file),F=open(b),{js,bin}=F,A=reader(F),need=(js.extensionsRequired||[]).filter(e=>!['KHR_materials_unlit','KHR_mesh_quantization','KHR_texture_transform','KHR_materials_transmission','KHR_materials_ior','KHR_materials_volume','KHR_materials_clearcoat','KHR_materials_sheen','KHR_materials_emissive_strength','KHR_materials_specular'].includes(e));if(need.length)throw new Error(`this .glb is packed with ${need.join(', ')}: export it again without compression`)
  const images=[];for(const m of js.images||[]){let d=null;if(m.bufferView!==undefined){const v=js.bufferViews[m.bufferView];d=bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)}else if(/^data:/.test(m.uri||''))d=Buffer.from(m.uri.split(',')[1],'base64');images.push(d)}
  const used=new Map(),picture=async t=>{const s=js.textures?.[t?.index]?.source;if(s===undefined||!images[s])return undefined;if(!used.has(s)){let im;try{im=await loadImage(Buffer.from(images[s]))}catch{return undefined}const c=createCanvas(im.width,im.height),g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,c.width,c.height).data;used.set(s,{w:c.width,h:c.height,data:new Uint8Array(d.buffer,d.byteOffset,d.length)})}const X=t.extensions?.KHR_texture_transform;return{...used.get(s),move:X?{offset:X.offset||[0,0],scale:X.scale||[1,1],turn:X.rotation||0}:null}}
  const materials=[];for(const m of js.materials||[]){const p=m.pbrMetallicRoughness||{},x=m.extensions||{},es=x.KHR_materials_emissive_strength?.emissiveStrength??1;materials.push({name:m.name||'',color:p.baseColorFactor||[1,1,1,1],metal:p.metallicFactor??1,rough:p.roughnessFactor??1,map:await picture(p.baseColorTexture),orm:await picture(p.metallicRoughnessTexture),bump:await picture(m.normalTexture),emit:(m.emissiveFactor||ID).map(v=>v*es),coat:x.KHR_materials_clearcoat?.clearcoatFactor||0,alpha:m.alphaMode||'OPAQUE',cut:m.alphaCutoff??.5,twoSided:!!m.doubleSided})}materials.push({name:'',color:[1,1,1,1],metal:0,rough:.6,emit:ID,coat:0,alpha:'OPAQUE'})
  const meshes=(js.meshes||[]).map(m=>({name:m.name||'',prims:m.primitives.filter(p=>(p.mode??4)>=4&&p.attributes?.POSITION!==undefined).map(p=>{const a=p.attributes,pos=A(a.POSITION),n=pos.length/3;let tri=p.indices!==undefined?Uint32Array.from(A(p.indices,true)):Uint32Array.from({length:n},(_,i)=>i);if((p.mode??4)>4){const q=[];for(let i=0;i+2<tri.length;i++)p.mode===5?q.push(tri[i],tri[i+1+(i&1)],tri[i+2-(i&1)]):q.push(tri[0],tri[i+1],tri[i+2]);tri=Uint32Array.from(q)}for(const v of tri)if(v>=n)throw new Error('a triangle uses a point that does not exist')
    let nor=a.NORMAL!==undefined?A(a.NORMAL):null;if(!nor)({nor}=flatNormals(pos,tri));let col=null;if(a.COLOR_0!==undefined){const c=A(a.COLOR_0),k=c.length/n;col=new Float32Array(n*3);for(let i=0;i<n;i++)for(let j=0;j<3;j++)col[i*3+j]=c[i*k+j]}return{...deformation(js,A,p,n),pos,nor,col,uv:a.TEXCOORD_0!==undefined?A(a.TEXCOORD_0):null,tan:a.TANGENT!==undefined?A(a.TANGENT):null,tri,material:p.material??materials.length-1}})}))
  const nodes=(js.nodes||[]).map(d=>({name:d.name||'',parent:-1,mesh:d.mesh,matrix:d.matrix||null,t:d.translation||ID,r:d.rotation||ONE,s:d.scale||[1,1,1]}))
  for(const [i,d] of (js.nodes||[]).entries())for(const c of d.children||[]){
    if(!Number.isInteger(c)||!nodes[c]||nodes[c].parent>=0)throw Error('GLB: invalid child or duplicate parent')
    nodes[c].parent=i
  }
  const roots=nodes.flatMap((d,i)=>d.parent<0?[i]:[])
  const visit=initial=>{
    const seen=new Set(),pending=[...initial]
    while(pending.length){
      const i=pending.pop()
      if(!Number.isInteger(i)||!nodes[i])throw Error('GLB: invalid scene root')
      if(seen.has(i))continue
      seen.add(i)
      for(const c of js.nodes[i].children||[])pending.push(c)
    }
    return seen
  }
  if(visit(roots).size!==nodes.length)throw Error('GLB: cycle in node hierarchy')
  const skins=bindRig(js,A,nodes,meshes),seconds=readMotion(js,A,nodes)
  const inScene=visit(js.scenes?.[js.scene??0]?.nodes??roots)
  nodes.forEach((d,i)=>{if(!inScene.has(i))d.mesh=undefined})
  return{nodes,meshes,skins,materials,images,seconds,extras:js.asset?.extras||null}}
function flatNormals(pos,tri){const nor=new Float32Array(pos.length);for(let t=0;t<tri.length;t+=3){const [a,b,c]=[tri[t]*3,tri[t+1]*3,tri[t+2]*3],u=[0,1,2].map(k=>pos[b+k]-pos[a+k]),v=[0,1,2].map(k=>pos[c+k]-pos[a+k]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];for(const i of [a,b,c])for(let k=0;k<3;k++)nor[i+k]+=n[k]}for(let i=0;i<nor.length;i+=3){const l=hypot(nor[i],nor[i+1],nor[i+2])||1;nor[i]/=l;nor[i+1]/=l;nor[i+2]/=l}return{nor}}
const loopTime=(M,t)=>M.seconds?((t%M.seconds)+M.seconds)%M.seconds:0
// Resolve world matrices before evaluating any skin, irrespective of node order.
export function pose(M,t=0){
  const q=loopTime(M,t),W=[]
  M.nodes.forEach((_,i)=>{
    const stack=[]
    for(let j=i;j>=0&&!W[j];j=M.nodes[j].parent){
      if(stack.length>=M.nodes.length)throw Error('GLB: cycle in node hierarchy')
      stack.push(j)
    }
    while(stack.length){
      const j=stack.pop(),d=M.nodes[j],m=d.move
      const L=d.matrix||mat4(m?.t?key(m.t,q):d.t,m?.r?key(m.r,q,true):d.r,m?.s?key(m.s,q):typeof d.s==='number'?[d.s,d.s,d.s]:d.s)
      W[j]=d.parent>=0?mul4(W[d.parent],L):L
    }
  })
  return W
}
// Read-only geometry + its placement matrix for a single instance at t seconds.
export function posedMesh(M,index,t=0,W=pose(M,t),shapes){
  return sampleInstance(M,index,loopTime(M,t),W,mul4,flatNormals,shapes)
}
// ---- the check: the file is opened again as a stranger would, and measured
export async function checkGlb(b){const problems=[],say=m=>{if(problems.length<20)problems.push(m)};let F;try{F=open(b)}catch(e){return{ok:false,problems:[e.message]}}const {js,bin}=F,A=reader(F);if(b.readUInt32LE(8)!==b.length)say('the length in the header is wrong');if(js.asset?.version!=='2.0')say('version is missing');if((js.buffers?.[0]?.byteLength||0)>bin.length)say('the data is shorter than declared')
  for(const [i,v] of (js.bufferViews||[]).entries())if((v.byteOffset||0)+v.byteLength>bin.length)say(`bufferView ${i} goes outside the file`);let tris=0,verts=0,parts=0;const open_=[];const NAMES={POSITION:3,NORMAL:3,TANGENT:4,TEXCOORD_0:2}
  for(const [i,a] of (js.accessors||[]).entries()){const v=js.bufferViews?.[a.bufferView];if(!v&&!a.sparse){say(`accessor ${i} has no data`);continue}if(v&&((v.byteOffset||0)+(a.byteOffset||0))%CT[a.componentType][0].BYTES_PER_ELEMENT)say(`accessor ${i} is not aligned`);let d;try{d=A(i,true)}catch(e){say(e.message);continue}if(d instanceof Float32Array)for(const x of d)if(!Number.isFinite(x)){say(`accessor ${i} contains a value that is not a number`);break}if(a.min){const n=NC[a.type];for(let c=0;c<n;c++){let lo=Infinity,hi=-Infinity;for(let q=c;q<d.length;q+=n){lo=min(lo,d[q]);hi=max(hi,d[q])}if(Math.fround(a.min[c])!==Math.fround(lo)||Math.fround(a.max[c])!==Math.fround(hi)){say(`accessor ${i}: min/max do not match`);break}}}}
  for(const [i,m] of (js.meshes||[]).entries()){const P=[],T=[];let base=0;for(const p of m.primitives){parts++;const at=p.attributes||{};if(at.POSITION===undefined){say(`mesh ${m.name||i} has no positions`);continue}let pos,tri,nor;try{pos=A(at.POSITION);tri=p.indices!==undefined?A(p.indices,true):Uint32Array.from({length:pos.length/3},(_,i)=>i);nor=at.NORMAL!==undefined?A(at.NORMAL):null}catch(e){say(e.message);continue}const n=pos.length/3;verts+=n;tris+=tri.length/3;if(!js.accessors[at.POSITION].min)say(`mesh ${m.name}: positions need min and max`);for(const [k,c] of Object.entries(at)){const a=js.accessors[c];if(a.count!==n)say(`mesh ${m.name}: ${k} has ${a.count} values for ${n} points`);if(NAMES[k]&&NC[a.type]!==NAMES[k])say(`mesh ${m.name}: ${k} has the wrong type`)}if(p.material!==undefined&&!js.materials?.[p.material])say(`mesh ${m.name}: its material does not exist`)
      let bad=0,far=0,deg=0;if(nor){for(let k=0;k<nor.length;k+=3)if(abs(hypot(nor[k],nor[k+1],nor[k+2])-1)>.005)bad++}else say(`mesh ${m.name} has no normals`);for(const v of tri)if(v>=n)far++;for(let t=0;t<tri.length&&!far;t+=3){const [a,b,c]=[tri[t]*3,tri[t+1]*3,tri[t+2]*3],u=[0,1,2].map(k=>pos[b+k]-pos[a+k]),w=[0,1,2].map(k=>pos[c+k]-pos[a+k]),x=hypot(u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]),e=max(hypot(...u),hypot(...w));if(!(x>e*e*1e-7))deg++}if(bad)say(`mesh ${m.name}: ${bad} normals are not 1 long`);if(far)say(`mesh ${m.name}: triangles use points that do not exist`);if(deg)say(`mesh ${m.name}: ${deg} triangles have no area`);if(at.TANGENT!==undefined){const g=A(at.TANGENT);for(let k=0;k<g.length;k+=4)if(abs(hypot(g[k],g[k+1],g[k+2])-1)>.005||abs(g[k+3])!==1){say(`mesh ${m.name}: wrong tangents`);break}}for(const v of pos)P.push(v);for(const v of tri)T.push(v+base);base+=n}
    const o=openEdges(P,T);if(o)open_.push(`${m.name||i} (${o} open edges)`)}
  const nodes=js.nodes||[],kid=new Set();for(const [i,d] of nodes.entries()){for(const c of d.children||[]){if(!nodes[c]||kid.has(c)||c===i)say(`node ${i}: wrong children`);kid.add(c)}if(d.rotation&&abs(hypot(...d.rotation)-1)>1e-3)say(`node ${d.name||i}: its rotation is not 1 long`);if(d.mesh!==undefined&&!js.meshes?.[d.mesh])say(`node ${d.name||i}: its mesh does not exist`)}for(const r of js.scenes?.[js.scene||0]?.nodes||[])if(!nodes[r]||kid.has(r))say('the scene starts from a wrong node')
  let seconds=0;const moving=new Set();for(const a of js.animations||[])for(const c of a.channels){const s=a.samplers[c.sampler];if(!s||!nodes[c.target.node]){say('a movement has no target');continue}moving.add(c.target.node);const t=A(s.input),v=js.accessors[s.output];for(let i=1;i<t.length;i++)if(!(t[i]>t[i-1])){say('the times of a movement do not grow');break}const width=c.target.path==='weights'?(js.meshes?.[nodes[c.target.node].mesh]?.primitives[0]?.targets?.length??0):1;if(v.count!==width*t.length*(s.interpolation==='CUBICSPLINE'?3:1))say('a movement has the wrong number of values');if(c.target.path==='rotation'){const r=A(s.output);for(let i=s.interpolation==='CUBICSPLINE'?4:0;i<r.length;i+=s.interpolation==='CUBICSPLINE'?12:4)if(abs(hypot(r[i],r[i+1],r[i+2],r[i+3])-1)>1e-3){say('a rotation in a movement is not 1 long');break}}seconds=max(seconds,t[t.length-1])}
  const pictures=[];for(const [i,m] of (js.images||[]).entries()){const v=js.bufferViews?.[m.bufferView];if(!v){say(`picture ${i} is outside the file`);continue}try{const im=await loadImage(Buffer.from(bin.subarray(v.byteOffset||0,(v.byteOffset||0)+v.byteLength)));pictures.push([im.width,im.height])}catch{say(`picture ${i} cannot be read`)}}
  return{ok:!problems.length,problems,closed:!open_.length,...(open_.length?{open:open_}:{}),triangles:tris,points:verts,drawCalls:parts,materials:(js.materials||[]).length,textures:pictures,...(moving.size?{moving:moving.size,seconds:+seconds.toFixed(3)}:{}),kb:Math.round(b.length/1024)}}
// 3D printing: millimetres, z up, everything in the place it has at the start
export function writeStl(M){const W=pose(M),out=[];M.nodes.forEach((d,i)=>{if(d.mesh===undefined)return;const m=W[i],X=p=>[m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12],-(m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]),m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13]].map(v=>v*1000);for(const p of M.meshes[d.mesh].prims)for(let t=0;t<p.tri.length;t+=3)out.push([0,1,2].map(k=>X(p.pos.subarray(p.tri[t+k]*3,p.tri[t+k]*3+3))))});const b=Buffer.alloc(84+out.length*50);b.write('Roccia Vision, millimetres, z up',0);b.writeUInt32LE(out.length,80);let o=84;for(const [p,q,r] of out){const u=q.map((v,k)=>v-p[k]),w=r.map((v,k)=>v-p[k]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],l=hypot(...n)||1;for(const v of [...n.map(v=>v/l),...p,...q,...r]){b.writeFloatLE(v,o);o+=4}o+=2}return b}
