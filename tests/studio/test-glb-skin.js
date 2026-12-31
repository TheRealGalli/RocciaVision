import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {readGlb,pose,posedMesh} from '../../engine/glb.js'
import {rigPair} from '../../engine/rig-pair.js'
import {importParticles} from '../../engine/particle-import.js'
import {readParticles} from '../../engine/particle-pack.js'
import {key} from '../../engine/glb-skin.js'

function fixture(change=()=>{}){
  const accessors=[],bufferViews=[],blocks=[]
  let bytes=0
  function buffer(a){
    const data=Buffer.from(a.buffer),pad=(4-data.length%4)%4
    bufferViews.push({buffer:0,byteOffset:bytes,byteLength:data.length})
    bytes+=data.length+pad
    blocks.push(data,Buffer.alloc(pad))
    return bufferViews.length-1
  }
  function put(values,type='VEC3',byte=false,normalized=false){
    const n={VEC3:3,VEC4:4,SCALAR:1,MAT4:16}[type]
    return accessors.push({bufferView:buffer(byte?Uint8Array.from(values):Float32Array.from(values)),type,
      componentType:byte?5121:5126,count:values.length/n,normalized})-1
  }
  const attributes={
    POSITION:put([1,0,0, 2,0,0, 1,1,0]),
    NORMAL:put([0,0,1, 0,0,1, 0,0,1]),
    JOINTS_0:put([0,0,0,0, 1,0,0,0, 0,0,0,0],'VEC4',true),
    WEIGHTS_0:put([191,0,0,0, 255,0,0,0, 255,0,0,0],'VEC4',true,true),
    JOINTS_1:put([1,0,0,0, 0,0,0,0, 0,0,0,0],'VEC4',true),
    WEIGHTS_1:put([64,0,0,0, 0,0,0,0, 0,0,0,0],'VEC4',true,true)
  }
  const sparse=accessors.push({componentType:5126,type:'VEC3',count:3,sparse:{
    count:1,indices:{bufferView:buffer(new Uint8Array([2])),componentType:5121},
    values:{bufferView:buffer(new Float32Array([0,1,0]))}
  }})-1
  const targets=[
    {POSITION:put([1,0,0, 1,0,0, 0,0,0]),NORMAL:put([0,0,0, 2,0,0, 0,0,0])},
    {POSITION:sparse}
  ]
  const bind=put([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1, 1,0,0,0,0,1,0,0,0,0,1,0,-1,0,0,1],'MAT4')
  const input=put([0,2],'SCALAR'),output=put([0,0,1,1],'SCALAR')
  const js={
    asset:{version:'2.0'},scene:0,scenes:[{nodes:[2]}],
    nodes:[{mesh:0,skin:0,translation:[102,0,0]},{scale:[2,1,1],translation:[1,0,0]},
      {translation:[4,0,0],children:[0,3]},{children:[1]}],
    meshes:[{weights:[0,1],primitives:[{attributes,targets}]}],
    skins:[{joints:[3,1],inverseBindMatrices:bind}],
    animations:[{samplers:[{input,output}],channels:[{sampler:0,target:{node:0,path:'weights'}}]}],
    buffers:[{byteLength:bytes}],bufferViews,accessors
  }
  change(js)
  const data=Buffer.from(JSON.stringify(js)),padding=Buffer.alloc((4-data.length%4)%4,32)
  const json=Buffer.concat([data,padding]),head=Buffer.alloc(20),bin=Buffer.alloc(8)
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+json.length+bytes,8)
  head.writeUInt32LE(json.length,12);head.write('JSON',16)
  bin.writeUInt32LE(bytes);bin.write('BIN',4)
  return Buffer.concat([head,json,bin,...blocks])
}

const model=await readGlb(fixture())
assert.equal(model.seconds,2)
assert.equal(pose(model,1)[0][12],106)
const at=t=>posedMesh(model,0,t).m.prims[0]
const rest=at(0),p=at(1)
assert.deepEqual([...rest.pos],[5,0,0,7,0,0,5,1,0])
const near=(x,y)=>assert(Math.abs(x-y)<1e-5,`${x} vs ${y}`)
near(p.pos[0],5.5+.5*64/255)
near(p.pos[3],8)
near(p.pos[7],1.5)
near(p.nor[3],1/Math.sqrt(5))
near(p.nor[5],2/Math.sqrt(5))
assert.deepEqual(at(2).pos,rest.pos)
assert.equal(model.meshes[0].prims[0].pos[0],1)
assert.equal(posedMesh(model,0,1).w[12],0)
const plain=await readGlb(fixture(j=>{delete j.nodes[0].skin;delete j.animations;j.nodes[0].weights=[.2,.3]}))
const instance=posedMesh(plain,0)
near(instance.m.prims[0].pos[0],1.2)
near(instance.m.prims[0].pos[7],1.3)
assert.equal(instance.w[12],106)
const step=await readGlb(fixture(j=>j.animations[0].samplers[0].interpolation='STEP'))
assert.deepEqual(posedMesh(step,0,1.9).m.prims[0].pos,rest.pos)
near(key({times:[0,2],values:[[0],[1]],cubic:[0,0,1,0,1,0]},1)[0],.75)
near(key({times:[0,1],values:[[0,0,0,1],[0,0,1,0]]},.25,true)[2],Math.sin(Math.PI/8))
for(const [change,why] of [
  [j=>j.skins[0].joints.pop(),/joint index/],
  [j=>j.nodes[1].children=[2],/cycle/],
  [j=>j.nodes[2].children.push(1),/duplicate parent/],
  [j=>j.accessors.at(-1).count=2,/animation output/],
  [j=>delete j.meshes[0].primitives[0].attributes.WEIGHTS_0,/WEIGHTS/],
  [j=>j.accessors.find(a=>a.sparse).sparse.values.byteOffset=20,/buffer view/],
  [j=>j.meshes[0].weights=[0],/morph weights/]
])await assert.rejects(readGlb(fixture(change)),why)

const base=fs.mkdtempSync(path.join(os.tmpdir(),'rv-glb-rig-'))
try{
  const file=path.join(base,'rig.glb')
  fs.writeFileSync(file,fixture())
  const sample=async time=>importParticles(base,file,{time,count:160})
  const a=await sample(0),b=await sample(1)
  assert.equal((await sample(1)).reused,true)
  const rows=x=>readParticles(path.join(base,x.file))
  assert.notDeepEqual(rows(a),rows(b))
  assert.equal(a.source,b.source)
  const pair=await rigPair(base,{source:a.source,name:'bend',from:0,to:1,count:160})
  const source='assets/head.glb',curves='assets/take.face-curves.json'
  fs.writeFileSync(path.join(base,source),fixture(j=>{
    delete j.animations
    j.meshes[0].extras={targetNames:['Smile','Jaw']}
    j.meshes[0].weights=[0,0]
  }))
  fs.writeFileSync(path.join(base,curves),JSON.stringify({format:'roccia-face-curves-1',
    fps:2,channels:['jawOpen','eyeBlinkLeft'],rows:[[0,0],[.5,.1],[1,.2]]}))
  const options={source,name:'smile',from:0,to:1,count:160,curves}
  await assert.rejects(rigPair(base,options),/no matching facial/)
  const posed=await rigPair(base,{...options,aliases:{jawOpen:'Jaw'}})
  assert.deepEqual(posed.face,{matched:['Jaw'],unmatched:['eyeBlinkLeft']})
  assert.equal(posed.moved,160)
  const src=rows(pair.files[0]),dst=rows(pair.files[1])
  assert.equal(pair.moved,160)
  for(let k=0;k<src.length;k+=12){
    // Shared normalisation of x 5..8 and y 0..1.5. In world coordinates
    // vertex 3 changes y 1 -> 1.5. The other two stay at y 0.
    near((dst[k+1]+225)/300,1.5*(src[k+1]+225)/300)
    assert.equal(src[k+11],dst[k+11])
  }
}finally{fs.rmSync(base,{recursive:true,force:true})}
console.log('OK GLB rig, animation, morphs, normals and particle import')
