// Bake a bounded subset of a native particle file into ordinary 3D geometry.
// Only the saved scene is needed at render time. No path reaches the shader.
import fs from 'node:fs'
import {types} from 'node:util'
import {visitParticlePack} from '../particle-pack.js'
import {projectFile} from '../game/clouds.js'
import {openStore} from './storage.js'
import {record} from './bindings.js'
import {normalizeScene} from './schema.js'
import {number,value} from './schema-values.js'

function check(ok,message) {
  if (!ok) throw new RangeError('layer: '+message)
}

function settings(scene,input) {
  const options=record(input,'layer',['file','part','count','seed','radius','scale','offset',
    'drift','spread','start','end','ease','material','prefix'])
  const {file,part,seed=scene.seed,radius=.02,scale=1,spread=0,start=0,end=scene.duration,
    ease='smooth',material,prefix='dust'}=options
  check(typeof file==='string' && file.length<=512,'expected assets/name.rvp')
  if (part!==undefined) number(part,0,0xffffff,'layer.part',true)
  number(seed,0,0xffffffff,'layer.seed',true)
  number(radius,.00005,5e5,'layer.radius')
  number(scale,1e-6,1e6,'layer.scale')
  number(spread,0,1e6,'layer.spread')
  number(start,0,scene.duration,'layer.start')
  number(end,0,scene.duration,'layer.end')
  check(end>start,'end must be later than start')
  check(ease==='linear'||ease==='smooth','expected linear or smooth ease')
  value('id',prefix,'layer.prefix')
  check(prefix.length<=48,'prefix too long')
  if (material!==undefined) {
    value('id',material,'layer.material')
    check(Object.hasOwn(scene.materials,material),'unknown material')
  }
  function vector(key) {
    check(!types.isProxy(options[key]),'expected vector')
    return value('center',key in options?options[key]:[0,0,0],'layer.'+key)
  }
  const drift=vector('drift'),offset=vector('offset')
  const animated=spread>0 || drift.some(x=>x!==0)
  const remaining=512-scene.objects.length
  const keys=scene.tracks.reduce((n,track)=>n+track.keys.length,0)
  const capacity=animated?Math.min(remaining,4096-scene.tracks.length,Math.floor((65536-keys)/2)):remaining
  check(capacity>0,'no room for additional objects, tracks or keys')
  const {count=Math.min(128,capacity)}=options
  number(count,1,capacity,'layer.count',true)
  return {file,part,seed,radius,scale,spread,start,end,ease,material,prefix,drift,offset,animated,count}
}

// A bijective 32-bit mixer gives each source row a unique priority. Keep
// the smallest K priorities in a max heap, independent of codec block sizes.
// Increasing K preserves all earlier row IDs, material names and trajectories.
function mix(x) {
  x=Math.imul(x^(x>>>16),0x7feb352d)
  x=Math.imul(x^(x>>>15),0x846ca68b)
  return (x^(x>>>16))>>>0
}

function select(project,{file,part,count,seed}) {
  const path=projectFile(openStore(project,'layer').dir,file)
  const stat=()=>fs.lstatSync(path,{bigint:true})
  const before=stat()
  check(before.isFile() && before.nlink===1n,'expected a regular file without extra hard links')
  const heap=[],salt=mix(seed+0x9e3779b9)
  let eligible=0
  const meta=visitParticlePack(path,undefined,(rows,first)=>{
    for (let j=0;j<rows.length;j+=12) {
      if (part!==undefined && rows[j+11]!==part) continue
      eligible++
      const index=first+j/12,rank=mix(index^salt)
      if (heap.length===count && rank>heap[0].rank) continue
      // The decoder reuses its buffers. Copy only retained candidates.
      const item={index,rank,row:rows.slice(j,j+12)}
      if (heap.length<count) {
        let i=heap.length
        while (i>0 && heap[(i-1)>>1].rank<rank) {
          heap[i]=heap[(i-1)>>1]
          i=(i-1)>>1
        }
        heap[i]=item
      } else {
        let i=0
        while (2*i+1<count) {
          let child=2*i+1
          if (child+1<count && heap[child+1].rank>heap[child].rank) child++
          if (heap[child].rank<rank) break
          heap[i]=heap[child]
          i=child
        }
        heap[i]=item
      }
    }
  })
  const after=stat()
  check(after.isFile() && after.dev===before.dev && after.ino===before.ino &&
    after.ctimeNs===before.ctimeNs && after.size===before.size,'asset changed while reading')
  check(eligible>0,'no particles in requested part')
  return {items:heap.sort((a,b)=>a.rank-b.rank),eligible,meta}
}

// Uniform by volume inside a ball. A separate stream per row prevents
// selection, order or a change in sample count from steering its motion.
function scatter(index,seed,spread) {
  const key=mix(index+Math.imul(seed,0x9e3779b9))
  const random=salt=>mix(key^salt)/4294967296
  const y=2*random(0x356df91b)-1
  const t=2*Math.PI*random(0x13198a2e),r=spread*Math.cbrt(random(0x243f6a88))
  const side=r*Math.sqrt(1-y*y)
  return [side*Math.cos(t),r*y,side*Math.sin(t)]
}

export async function particleLayer(project,scene,layer) {
  const options=settings(scene,layer)
  const {file,part,seed,radius,scale,spread,start,end,ease,material,prefix,drift,offset,animated}=options
  const {items,eligible,meta}=select(project,options)
  const objects=scene.objects.slice(),tracks=scene.tracks.slice(),materials={...scene.materials}
  const ids=new Set(objects.map(o=>o.id)),palette=new Map(),initial=Object.keys(materials).length
  function surface(row,index) {
    if (material!==undefined) return material
    const channel=v=>Math.round(v*255).toString(16).padStart(2,'0')
    const color='#'+channel(row[8])+channel(row[9])+channel(row[10])
    const metalness=row[7],key=color+'/'+metalness
    if (!palette.has(key)) {
      const name=prefix+'-m-'+index
      check(!Object.hasOwn(materials,name),'material already exists, change prefix')
      check(initial+palette.size<512,'too many materials, choose a shared material')
      materials[name]={color,metalness}
      palette.set(key,name)
    }
    return palette.get(key)
  }
  for (const {row,index} of items) {
    const id=prefix+'-'+index
    check(!ids.has(id),'object already exists, change prefix')
    const center=offset.map((v,i)=>v+scale*row[i])
    objects.push({id,shape:'sphere',size:[2*radius,2*radius,2*radius],center,material:surface(row,index)})
    if (animated) {
      const displacement=scatter(index,seed,spread)
      const finish=center.map((v,i)=>v+drift[i]+displacement[i])
      tracks.push({path:'objects.'+id+'.center',ease,keys:[[start,center],[end,finish]]})
    }
  }
  return {scene:normalizeScene({...scene,objects,tracks,materials}),
    report:{file,format:meta.format,part:part??null,total:meta.count,eligible,added:items.length,
      animated:animated?items.length:0,prefix,seed,materialsAdded:palette.size}}
}
