// Short-lived worker. Keep the model decoders and particle sampler out of the
// MCP process, and release their working sets before the next stage.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {readGlb,pose} from './glb.js'
import {readStl} from './stl.js'
import {bakeParticles,readPackInto,writeParticleRows} from './particle-pack.js'

const cfg=JSON.parse(fs.readFileSync('recipe.json','utf8'))
const save=(name,data)=>fs.writeFileSync(name,JSON.stringify(data),{flag:'wx'})
const fail=m=>{throw Error('scene_set: '+m)}
const triangleLimit=200000
function header(buf){
  if(buf.length<28||buf.toString('latin1',0,4)!=='glTF'||buf.readUInt32LE(4)!==2||
     buf.readUInt32LE(8)!==buf.length||buf.toString('latin1',16,20)!=='JSON')fail('expected GLB 2.0')
  const end=20+buf.readUInt32LE(12)
  if(end>8e6||end+8>buf.length)fail('invalid or oversized GLB header')
  return JSON.parse(buf.toString('utf8',20,end))
}

// Decode only static triangle positions. No imported scripts, image decoders,
// path resolution, Blender append, custom properties, cameras or drivers.
async function geometry(buf){
  const g=header(buf)
  if(g.buffers?.length!==1||g.buffers[0].uri!==undefined||g.images?.some(x=>x.uri!==undefined))
    fail('use a self-contained GLB')
  if(!g.meshes?.length||!g.nodes?.length||g.nodes.length>4096||g.animations?.length||g.skins?.length)
    fail('use a static GLB with up to 4096 nodes')
  let indices=0,vertices=0
  for(const mesh of g.meshes)for(const p of mesh.primitives){
    const ref=p.attributes?.POSITION,a=g.accessors?.[ref],i=g.accessors?.[p.indices]
    if((p.mode??4)!==4||p.targets||p.extensions?.KHR_draco_mesh_compression||a?.type!=='VEC3'||
       p.indices!==undefined&&(i?.type!=='SCALAR'||![5121,5123,5125].includes(i.componentType)))
      fail('use uncompressed static triangles')
    indices+=i?.count??a.count
    vertices+=a.count
    if(!Number.isSafeInteger(indices)||indices>3*triangleLimit||!Number.isSafeInteger(vertices)||vertices>3*triangleLimit)
      fail('asset too dense')
    p.attributes={POSITION:ref}
    delete p.material
  }
  for(const key of ['images','textures','materials','samplers'])delete g[key]
  const end=20+buf.readUInt32LE(12),json=Buffer.from(JSON.stringify(g))
  if(json.length>end-20)fail('invalid GLB metadata')
  buf.fill(32,20,end)
  json.copy(buf,20)
  return readGlb(buf)
}

async function assets(){
  const files=[...new Set(cfg.objects.map(x=>x.file).filter(Boolean))]
  const sources=[]
  let total=0
  for(const [index,file] of files.entries()){
    const ext=path.extname(file).toLowerCase(),tmp='source-'+index+ext
    const bytes=fs.readFileSync(tmp),sha256=createHash('sha256').update(bytes).digest('hex')
    const m=ext==='.stl'?readStl(tmp):await geometry(bytes),world=pose(m)
    let triangles=0
    for(const n of m.nodes)for(const p of m.meshes[n.mesh]?.prims??[])triangles+=p.tri.length/3
    const copies=cfg.objects.filter(x=>x.file===file).reduce((n,x)=>n+(x.repeat?.count??1),0)
    total+=triangles*copies
    if(!Number.isInteger(triangles)||triangles<1||total>triangleLimit)fail('expected 1..200000 expanded triangles')
    const data=new Float32Array(triangles*9)
    let at=0
    for(const [j,n] of m.nodes.entries()){
      const w=world[j]
      for(const p of m.meshes[n.mesh]?.prims??[])for(const v of p.tri){
        const x=p.pos[v*3],y=p.pos[v*3+1],z=p.pos[v*3+2]
        for(let k=0;k<3;k++){
          const value=w[k]*x+w[k+4]*y+w[k+8]*z+w[k+12]
          if(!(Math.abs(value)<=1e6))fail('invalid asset vertex')
          data[at++]=value
        }
      }
    }
    fs.writeFileSync('mesh-'+index+'.bin',Buffer.from(data.buffer),{flag:'wx'})
    sources.push({file,triangles,sha256})
  }
  save('sources.json',sources)
}

async function particles(){
  const report=JSON.parse(fs.readFileSync('report.json','utf8'))
  const {nodes}=header(fs.readFileSync('model.glb'))
  // cloud.fromMesh assigns consecutive part IDs in node order, skipping
  // non-mesh nodes. Reconcile names instead of assuming exporter ordering.
  const part=new Map(nodes.filter(n=>n.mesh!==undefined).map((n,i)=>[n.name,i]))
  if(part.size!==report.objects.length)fail('unexpected generated GLB node count')
  const base=process.cwd(),file='model.rvp',count=cfg.count
  const focus=fs.existsSync('focus.bin')?fs.readFileSync('focus.bin'):Buffer.alloc(0)
  const extra=new Float32Array(focus.buffer,focus.byteOffset,focus.byteLength/4)
  const focused=extra.length/12
  const all=count-focused
  const storage=cfg.storage??'raw'
  let pack=await bakeParticles('model.glb',{base,file:focused?'rest.rvp':file,count:all,storage:focused?'raw':storage})
  if(focused){
    const points=new Float32Array(count*12)
    readPackInto('rest.rvp',all,points.subarray(0,all*12))
    for(let i=11;i<extra.length;i+=12)extra[i]=part.get(report.objects[extra[i]].name)
    points.set(extra,all*12)
    // Both populations and every observation angle must span the smaller LODs.
    let seed=119
    for(let i=count-1;i>0;i--){
      seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
      const j=Math.floor((seed>>>0)/4294967296*(i+1))
      for(let k=0;k<12;k++){
        const x=points[i*12+k]
        points[i*12+k]=points[j*12+k]
        points[j*12+k]=x
      }
    }
    pack=writeParticleRows(base,file,points,{storage})
  }
  const counts=new Uint32Array(part.size)
  readPackInto(file,count,block=>{
    for(let i=11;i<block.length;i+=12)counts[block[i]]++
  })
  for(const o of report.objects){
    if(!part.has(o.name))fail('lost object '+o.name)
    o.part=part.get(o.name)
    o.points=counts[o.part]
  }
  save('objects.json',report.objects)
  save('pack.json',{count,focused,parts:pack.parts,bytes:pack.bytes,bounds:pack.bounds,format:pack.format,storage})
}

try{
  if(process.argv[2]==='assets')await assets()
  else if(process.argv[2]==='particles')await particles()
  else fail('invalid mode')
}catch(e){
  console.error(e.message)
  process.exitCode=1
}
