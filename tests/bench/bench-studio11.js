import assert from 'node:assert/strict'
import {raster} from '../../engine/studio11/raster.js'
import {build} from '../../engine/studio11/arc.js'
import {makeMesh} from '../../engine/studio11/geometry.js'
import {poses} from '../../engine/studio11/transforms.js'
import {cameraAt} from '../../engine/studio11/cinema.js'
import {createShader} from '../../engine/studio11/shade.js'
const s=build()
const meshes=Object.fromEntries(Object.entries(s.meshes).map(([k,d])=>[k,makeMesh(d)]))
// Alternate order and report per-round totals without exporting any media.
const lights=Number(process.argv[2]??3),rounds=Number(process.argv[3]??2)
assert(Number.isInteger(lights)&&lights>=0&&lights<=16)
assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=20)
const lamps=Array.from({length:lights},(_,i)=>s.lights[i%s.lights.length])
const totals=[[],[]]
for(let round=0;round<rounds;round++){
 const sum=[0,0]
 for(const time of [0,1.3,2.4,3.92]){
  const camera=cameraAt(s.cameraTrack,time),shade=createShader({camera,lights:lamps,time})
  const draws=poses(s.instances,time).map(p=>({...p,mesh:meshes[p.mesh],material:s.materials[p.material]}))
  const args={width:1440,height:1080,draws,shade,camera}
  const out=[],ms=[]
  for(const depthPrepass of round%2?[true,false]:[false,true]){
   const t=performance.now()
   out[+depthPrepass]=raster({...args,depthPrepass})
   ms[+depthPrepass]=Math.round(performance.now()-t)
   sum[+depthPrepass]+=ms[+depthPrepass]
  }
  const [a,b]=out
  for(const k of ['rgb','depth'])assert(Buffer.from(a[k].buffer).equals(Buffer.from(b[k].buffer)),k)
  console.log({round,time,directMs:ms[0],prepassMs:ms[1],direct:a.stats.shaded,prepass:b.stats.shaded,identical:true})
 }
 sum.forEach((v,i)=>totals[i].push(v))
}
const median=a=>{const b=[...a].sort((x,y)=>x-y);return (b[Math.floor((b.length-1)/2)]+b[Math.floor(b.length/2)])/2}
console.log({lights,rounds,totals,medianMs:totals.map(median)})
