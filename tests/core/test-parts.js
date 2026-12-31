import assert from 'node:assert/strict'
import {rasterParts} from '../../engine/core/parts.js'

const materials=[{id:0,name:'sky',tags:['cielo'],motion:'still',extra:true},{id:1,name:'face'},{id:63,name:'glass'}]
const rect=(material,x,y,u,v)=>({material,polygon:[[x,y],[u,y],[u,v],[x,v]]})
const map={format:'vision-parts-1',source:'assets/11-Superpersona.png',analysis:'study',size:[4,4],
  materials,regions:[rect(1,0,0,3,4),rect(63,1,1,4,3),rect(0,2,2,3,3)]}
const copy=structuredClone(map)
const result=rasterParts(map,4,4)
assert.ok(result instanceof Uint8Array)
assert.deepEqual([...result],[1,1,1,0, 1,63,63,63, 1,63,0,63, 1,1,1,0])
assert.deepEqual(copy,map)
assert.deepEqual(rasterParts({...map,regions:[]},4,4),new Uint8Array(16))
// Centre-cover crop must match readPhoto even with a fractional scale.
assert.deepEqual([...rasterParts({...map,size:[8,4],regions:[rect(1,2,0,4,4)]},2,2)],[1,0,1,0])
assert.deepEqual([...rasterParts({...map,size:[4,8],regions:[rect(1,0,2,4,4)]},2,2)],[1,1,0,0])
assert.deepEqual([...rasterParts({...map,size:[4,8],regions:[rect(1,0,0,4,2)]},2,2)],[0,0,0,0])
assert.deepEqual([...rasterParts({...map,regions:[rect(63,.5,.5,2.5,2.5)]},4,4)],
  [63,63,0,0, 63,63,0,0, 0,0,0,0, 0,0,0,0])
// Independent ray crossing check, including a self-intersection and repeated vertex.
for(const polygon of [
  [[0,0],[4,4],[0,4],[4,0]],
  [[0,0],[4,0],[4,4],[3,4],[3,1],[1,1],[1,4],[0,4],[0,0]],
  [[.1,1],[3.55,.125],[2.65,3.8],[.8,3.24]]
]) {
  const regions=[{material:1,polygon}]
  const expected=[]
  for(let y=.5;y<4;y++)for(let x=.5;x<4;x++) {
    let count=0
    for(const [j,[a,b]] of polygon.entries()) {
      const [c,d]=polygon[(j+1)%polygon.length]
      if((b>y)!==(d>y)&&a+(y-b)*(c-a)/(d-b)>x)count++
    }
    expected.push(count%2)
  }
  assert.deepEqual([...rasterParts({...map,regions},4,4)],expected)
}
for(const bad of [{format:'other'},{source:''},{size:[0,1]},{size:[3.5,4]},{regions:null},
  {materials:[]},{materials:[...materials,materials[0]]},{materials:[{id:64,name:'x'}]},
  {materials:[{id:1.5,name:'x'}]},{materials:[{id:0,name:'x',tags:1}]},
  {regions:[rect(2,0,0,2,2)]},{regions:[rect(1,-1,0,3,4)]},{regions:[rect(1,0,0,5,4)]},
  ...[[[0,0],[2,2]],[[0,0],[1,1],[3,3]],[[0,0],[2,2],[3,NaN]]].map(polygon=>({regions:[{material:1,polygon}]}))
])assert.throws(()=>rasterParts({...map,...bad},4,4),/parts:/)
for(const [w,h] of [[0,4],[2.2,3],[8192,8192],[4,NaN]])assert.throws(()=>rasterParts(map,w,h),/size/)
console.log('Parts OK · overlap, erase, cover crop, centre rules, concave and crossing polygons, validation')
