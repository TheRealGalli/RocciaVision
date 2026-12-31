import fs from 'node:fs'
import {inside} from './scenefile.js'
import {checkStorage} from './rvp-codec.js'
import {repackParticles} from './particle-pack.js'

export const storageSchema={type:'object',additionalProperties:false,required:['file'],properties:{
 file:{type:'string',description:'Existing project RVP in assets/'},
 name:{type:'string',description:'New asset name. Omit for read-only size comparison.'},
 storage:{type:'string',enum:['raw','exact','compact'],description:'exact lossless default, compact quantized, raw RVP1'},
 count:{type:'integer',minimum:100,maximum:2000000,description:'Keep the original prefix, including all point IDs in it'}
}}
export function particleStorage(root,o){
 if(!o||Object.keys(o).some(k=>!Object.hasOwn(storageSchema.properties,k))||typeof o.file!=='string'||!/^assets\/[\w.-]+\.rvp$/i.test(o.file))
  throw Error('particle_pack: expected file in assets/')
 const {file,name,storage='exact',count}=o
 checkStorage(storage)
 if(name!==undefined&&(typeof name!=='string'||!/^[a-zA-Z0-9][\w-]{0,59}$/.test(name)))throw Error('particle_pack: new name required without extension')
 if(count!==undefined&&(!Number.isSafeInteger(count)||count<100))throw Error('particle_pack: invalid count')
 const input=inside(root,file)
 if(!fs.lstatSync(input).isFile())throw Error('particle_pack: source must be a regular file')
 const {source:pack,count:n,parts,result}=repackParticles(root,input,count,name&&'assets/'+name+'.rvp',storage)
 const raw=48+n*48
 const source={file,count:pack.count,storage:pack.storage,bytes:pack.bytes}
 const notes=[]
 if(pack.storage==='compact')notes.push('Source already quantized. Saving as exact preserves decoded rows only.')
 if(n<pack.count)notes.push('Prefix only. Check part coverage. Use the same prefix on all paired poses.')
 const summary={source,count:n,parts,notes,gpuPayloadBytes:n*48}
 if(!name){
  return {...summary,sizes:result,written:false,advice:'Use exact for rigs, contacts and master models. Compact retains IDs with rounded geometry and colour. GPU memory is unchanged.'}
 }
 const compact=storage==='compact'
 if(compact)notes.push('Quantized XYZ, normal direction and 8-bit attributes. Use exact for fitted parts or rigs.')
 return {...summary,...result,storage,written:true,ratio:result.bytes/raw,
  quantized:compact,positionErrorLimit:compact?.024:0,attributeErrorLimit:compact?.001961:0,
  shot:{source:result.file,count:Math.min(1e6,n),material:'original',effect:'still'}}
}
