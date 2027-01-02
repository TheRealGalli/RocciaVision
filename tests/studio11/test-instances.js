import assert from 'node:assert/strict'
import {fromSolids,run,example} from '../../engine/studio11/instances.js'
import {normalizeScene} from '../../engine/solids/schema.js'
import {sceneAt} from '../../engine/solids/motion.js'
import {prepare} from '../../engine/solids/geometry.js'
import {poses} from '../../engine/studio11/transforms.js'
import {makeMesh} from '../../engine/studio11/geometry.js'
import {raster} from '../../engine/studio11/raster.js'
import {createShader} from '../../engine/studio11/shade.js'

const near=(x,y)=>assert(Math.abs(x-y)<1e-10,x+' != '+y)
const scene={
  schema:'roccia.solids/1',duration:2,fps:24,background:'#Aa1710',
  lights:[{position:[3,2,4],power:40,radius:.4}],camera:{aperture:.1},
  materials:{_red:{color:'#eD1020',emission:1},material_1:{color:'#11dd66',metalness:.8}},
  objects:[
    {id:'1A',shape:'box',rotation:[32,-11,78],size:[1,2,3],material:'_red'},
    {id:'object_1',shape:'box',size:[2,3,4],round:.15},
    {id:'oval',shape:'sphere',material:'material_1',size:[2,1,3]},
    {id:'rod',shape:'cylinder',size:[1,3,2]},
    {id:'ring',shape:'torus',size:[2,.2,2]},
    {id:'tube',shape:'capsule',size:[1,4,1]},
    {id:'ball',shape:'capsule',size:[2,2,2]},
    {id:'pill',shape:'box',round:.5,size:[1,1,3]},
    {id:'plate',shape:'box',round:.5,size:[1,2,3]},
    {id:'round',shape:'box',round:.5,size:[1,1,1]},
    {id:'ring2',shape:'torus',size:[4,.4,4]}
  ],
  tracks:[
    {path:'objects.1A.center',keys:[[0,[0,0,0]],[2,[1,0,0]]]},
    {path:'objects.oval.rotation',ease:'smooth',keys:[[0,[35,0,0]],[2,[60,-20,90]]]},
    {path:'objects.rod.size',keys:[[0,[1,2,3]],[2,[2,4,6]]]},
    {path:'materials._red.color',keys:[[0,'#000000'],[2,'#ffffff']]},
    {path:'camera.eye',keys:[[0,[3,2,4]],[2,[3,2,6]]]},
    {path:'lights.0.power',keys:[[0,0],[2,50]]},
    {path:'exposure',keys:[[0,-1],[2,2]]}
  ]
}
const before=JSON.stringify(scene)
for(const t of [0,.5,1,2]){
  const expected=sceneAt(normalizeScene(scene),t), result=fromSolids(scene,t)
  const {instances,meshes,materials}=result
  assert.equal(result.background,'#aa1710')
  assert.equal(result.duration,2)
  assert.equal(result.fps,24)
  assert.equal(result.exposure,expected.exposure)
  assert.equal(result.lights[0].power,expected.lights[0].power)
  assert.deepEqual(result.camera.eye,expected.camera.eye)
  assert.equal(instances[0].id,'object_2')
  assert.equal(instances[1].id,'object_1')
  assert.equal(instances[0].material,'material_2')
  assert.equal(instances[2].mesh,instances[6].mesh)
  assert.equal(instances[4].mesh,instances[10].mesh)
  assert.equal(Object.keys(meshes).length,9)
  const transforms=poses(instances,t)
  for(const [i,obj] of instances.entries()){
    const src=expected.objects[i]
    assert.deepEqual(materials[obj.material],expected.materials[src.material])
    const {matrix}=transforms[i], {m}=prepare(src,i)
    assert.deepEqual(matrix.slice(12,15),src.center)
    m.forEach((v,j)=>near(matrix[j+Math.floor(j/3)]/obj.scale[Math.floor(j/3)],v))
    if(t!==1)continue
    const desc=meshes[obj.mesh], {positions:p,normals:n,indices:f}=makeMesh(desc)
    obj.scale.forEach((s,k)=>{
      const coords=p.filter((_,index)=>index%3===k)
      near(Math.max(...coords)*s,src.size[k]/2)
      near(Math.min(...coords)*s,-src.size[k]/2)
    })
    if(desc.type!=='mesh')continue
    const edges=new Set()
    for(let j=0;j<f.length;j+=3){
      const a=f[j], b=f[j+1], c=f[j+2]
      const side=i=>[0,1,2].map(k=>p[3*i+k]-p[3*a+k])
      const [x,y,z]=side(b),[u,v,w]=side(c)
      assert((y*w-z*v)*n[3*a]+(z*u-x*w)*n[3*a+1]+(x*v-y*u)*n[3*a+2]>0)
      for(const [s,e] of [[a,b],[b,c],[c,a]]){
        assert(!edges.has(s+','+e))
        edges.add(s+','+e)
      }
    }
    for(const key of edges)assert(edges.has(key.split(',').reverse().join(',')))
  }
}
assert.equal(JSON.stringify(scene),before)
assert.equal(run({scene}).renamed.length,2)
assert.equal(run(example).meshes,2)
const demo=fromSolids(example.scene,example.time)
assert.equal(demo.instances[0].rotation[0],45)
const draws=poses(demo.instances,0).map(({mesh,id,matrix,material})=>({
  mesh:makeMesh(demo.meshes[mesh]),id,matrix,material:demo.materials[material]
}))
const {rgb,depth}=raster({width:96,height:64,draws,camera:demo.camera,background:demo.background,
  shade:createShader({camera:demo.camera,lights:demo.lights})})
assert(rgb.every(Number.isFinite) && depth.some(Number.isFinite))
const copies=Array.from({length:512},()=>({shape:'torus'}))
assert.equal(run({scene:{objects:copies}}).meshes,1)
assert.throws(()=>fromSolids({objects:[...copies,{}]}),/512/)
assert.throws(()=>fromSolids({objects:Array.from({length:25},(_,i)=>({shape:'torus',size:[3+i,1,3+i]}))}),/24/)
assert.throws(()=>fromSolids({objects:[{}],materials:{default:{transmission:.5}}}),/transmission/)
assert.throws(()=>fromSolids({schema:'other',objects:[{}]}),/schema/)
for(const time of [-1,3,null,NaN,Infinity,'1'])assert.throws(()=>fromSolids(scene,time),/time/)
assert.throws(()=>run({scene,wat:true}),/JSON/)
assert.throws(()=>run({get scene(){throw Error('getter executed')}}),/JSON/)
assert.throws(()=>run({scene:{objects:[{get shape(){throw Error('getter executed')}}]}}),/JSON/)
console.log('studio11 instances OK')
