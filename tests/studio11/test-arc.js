import assert from 'node:assert/strict'
import {build} from '../../engine/studio11/arc.js'
import {makeMesh} from '../../engine/studio11/geometry.js'
import {poses} from '../../engine/studio11/transforms.js'
import {cameraAt} from '../../engine/studio11/cinema.js'
import {createShader} from '../../engine/studio11/shade.js'

const sub=(a,b)=>a.map((v,k)=>v-b[k])
const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0)
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const unit=v=>v.map(x=>x/Math.hypot(...v))
const center=m=>m.slice(12,15)

for(const bad of [null,false,[],1,{n:9},{sectors:'8'},{sectors:7},{sectors:17},
    {sectors:8.5},{sectors:Infinity},{sectors:NaN},{sectors:undefined}])
  assert.throws(()=>build(bad),/arc:/)
let accessed=false
assert.throws(()=>build({get sectors(){accessed=true;return 12}}),/arc:/)
assert.equal(accessed,false)
assert.deepEqual(build(),build({sectors:12}))

for(const sectors of [8,12,16]){
  const scene=build({sectors}), json=JSON.stringify(scene)
  assert.ok(json.length<2000000)
  assert.deepEqual(scene,JSON.parse(json))
  const {instances,meshes,materials,beam,cameraTrack,camera,lights}=scene
  assert.ok(instances.length>=1000&&instances.length<=2500)
  assert.equal(new Set(instances.map(o=>o.id)).size,instances.length)
  assert.equal(instances.filter(o=>o.mesh==='wire').length,sectors)
  const compiled={}
  for(const [name,desc] of Object.entries(meshes)){
    const mesh=makeMesh(desc)
    compiled[name]=mesh
    if(desc.type!=='mesh')continue
    for(let i=0;i<mesh.indices.length;i+=3){
      const ids=mesh.indices.slice(i,i+3)
      const [a,b,c]=Array.from(ids,j=>mesh.positions.slice(3*j,3*j+3))
      const face=cross(sub(b,a),sub(c,a))
      for(const j of ids)assert.ok(dot(face,mesh.normals.slice(3*j,3*j+3))>0,name+' winding')
    }
  }
  const shade=createShader({camera,lights})
  for(const m of Object.values(materials))assert.ok(shade([0,0,0],[0,0,1],m).every(Number.isFinite))
  const triangles=instances.reduce((n,o)=>{
    assert.ok(Object.hasOwn(materials,o.material))
    return n+compiled[o.mesh].indices.length/3
  },0)
  assert.ok(triangles<250000)
  const initial=poses(instances,0),ready=poses(instances,beam.start)
  assert.ok(instances.every(o=>!o.motion||o.motion.end<beam.start))
  assert.equal(beam.points.length,25)
  assert.ok(beam.start===2.4&&beam.end===3.7&&beam.end<scene.duration)
  for(const [id,index,sign] of [['upper-pupil',0,-1],['lower-pupil',24,1]]){
    const m=ready.find(p=>p.id===id).matrix
    const tip=center(m).map((v,k)=>v+sign*meshes.lens.height*.5*m[4+k])
    assert.ok(Math.hypot(...sub(tip,beam.points[index]))<2e-6)
  }
  for(const {id,matrix,mesh} of ready)if(mesh==='spine'){
    const start=center(initial.find(p=>p.id===id).matrix)
    assert.ok(Math.hypot(...start.slice(0,2))>Math.hypot(...center(matrix).slice(0,2))+.56)
  }
  assert.equal(scene.fps*scene.duration,96)
  for(let i=0;i<96;i++){
    const {eye,target,up,fov}=cameraAt(cameraTrack,i/scene.fps)
    const forward=unit(sub(target,eye)), right=unit(cross(forward,up))
    const h=Math.tan(fov*Math.PI/360)
    for(const point of beam.points){
      const v=sub(point,eye),height=dot(forward,v)*h
      assert.ok(height>0&&Math.abs(dot(v,right))<height&&Math.abs(dot(v,up))<height)
    }
  }
  console.log({sectors,instances:instances.length,triangles,bytes:json.length})
}
