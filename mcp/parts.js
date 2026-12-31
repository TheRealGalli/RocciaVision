import fs from 'node:fs'
import path from 'node:path'
import {loadImage} from '@napi-rs/canvas'
import {compileMotion} from '../engine/core/part-motion.js'
import {rasterParts} from '../engine/core/parts.js'

const stat=file=>fs.lstatSync(file,{throwIfNoEntry:false})
function loadMap(file,label){
  if(!stat(file)?.isFile()) throw new Error('parts: no local map at '+label+'; supply map to create it')
  try {return JSON.parse(fs.readFileSync(file,'utf8'))}
  catch {throw new Error('parts: cannot read JSON in '+label)}
}
async function dimensions(assets,map){
  if(typeof map?.source!=='string'||!/^assets\/[^/\\:\0]+\.(?:png|jpe?g|webp|svg|avif|gif)$/i.test(map.source))
    throw new Error('parts: map.source must be a local image in assets/, e.g. assets/photo.png')
  const file=path.join(assets,map.source.slice(7))
  if(!stat(file)?.isFile()) throw new Error('parts: no local image at '+map.source+'; import it with asset first')
  let image
  try {image=await loadImage(fs.readFileSync(file))}
  catch {throw new Error('parts: cannot decode image '+map.source)}
  const {width:w,height:h}=image
  if(!Array.isArray(map.size)||map.size.length!==2||map.size[0]!==w||map.size[1]!==h)
    throw new Error(`parts: map.size must match ${map.source} exactly ([${w},${h}])`)
  return [w,h]
}

async function parts({project,name,map,x,y},dir){
  if(typeof name!=='string'||!/^[A-Za-z0-9][\w-]{0,60}$/.test(name))
    throw new Error('parts: use a short name with letters, digits, - or _, without a file extension')
  const root=dir(project),assets=path.join(root,'assets')
  if(!stat(root)?.isDirectory()||!stat(assets)?.isDirectory())
    throw new Error('parts: expected an existing project with a local assets folder')
  const file='assets/'+name+'.parts.json',target=path.join(root,file),saved=map!==undefined
  if(!saved) map=loadMap(target,file)
  const [w,h]=await dimensions(assets,map)
  const query=x!==undefined||y!==undefined
  if(query&&!(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&x<w&&y>=0&&y<h))
    throw new Error(`parts: provide both pixel coordinates, integer x 0..${w-1} and y 0..${h-1}`)
  const ids=rasterParts(map,w,h),counts=new Uint32Array(64)
  for(const m of map.materials){
    if(m.physics!==undefined && (!m.physics||typeof m.physics!=='object'||Array.isArray(m.physics)))
      throw new Error('parts: physics must be an object for '+m.name)
  }
  compileMotion(map,w,h) // reject broken guides before saving a version
  for(const id of ids) counts[id]++
  const materials=map.materials.map(({id,name,tags,motion,physics})=>({
    id,name,tags,motion,physics,pixels:counts[id]
  }))
  if(counts[0]&&!materials.some(m=>m.id===0)) materials.unshift({id:0,name:'background',pixels:counts[0]})
  const selected=query?{x,y,...materials.find(m=>m.id===ids[y*w+x])}:undefined
  if(saved){
    try {fs.writeFileSync(target,JSON.stringify(map),{flag:'wx'})}
    catch(error){
      if(error.code==='EEXIST') throw new Error(`parts: ${file} already exists. Omit map to inspect it or choose a new name.`)
      throw error
    }
  }
  return {project,name,file,saved,format:map.format,source:map.source,size:map.size,
    analysis:map.analysis,regions:map.regions.length,materials,selected}
}

export function registerParts(tool,{proj,s,n,txt,dir}){
  const pair={type:'array',minItems:2,maxItems:2,items:{type:'number'}}
  const id=n('Whole number 0..63',{minimum:0,maximum:63})
  const material={type:'object',properties:{
    id,name:s('Name of this material'),tags:{type:'array',items:{type:'string'}},
    motion:s('How these points should move'),physics:{type:'object',description:'Material parameters'}
  },required:['id','name'],additionalProperties:false}
  const region={type:'object',properties:{
    material:id,polygon:{type:'array',minItems:3,items:pair,description:'Outline as [x,y] pairs in source pixels'}
  },required:['material','polygon'],additionalProperties:false}
  const map={type:'object',description:'Your visual analysis of the local source, with material 0 for uncovered pixels.',
    properties:{format:s('Map version',{enum:['vision-parts-1']}),source:s('Imported image, e.g. assets/photo.png'),
      size:{...pair,description:'Exact image width and height in pixels'},analysis:s('What you observed'),
      materials:{type:'array',minItems:1,maxItems:64,items:material},regions:{type:'array',maxItems:4096,items:region}},
    required:['format','source','size','materials','regions'],additionalProperties:false}
  tool('parts','Map visible materials in a local image',
    'After inspecting an imported image, supply map once to save assets/<name>.parts.json. Omit map to inspect the saved materials and pixel counts. Supply both x and y to pick a material at a pixel from the top left. No uploads.',
    {project:proj,name:s('Short name without extension'),map,x:n('Pixel column from zero'),y:n('Pixel row from zero')},
    ['project','name'],async args=>[txt(await parts(args,dir))])
}
