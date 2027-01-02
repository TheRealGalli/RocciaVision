import assert from 'node:assert/strict'
import {build} from '../../engine/studio11/press.js'
import {poses} from '../../engine/studio11/transforms.js'
import {makeMesh} from '../../engine/studio11/geometry.js'

const scene=build()
const {meshes,materials,instances,camera}=scene
assert.deepEqual(scene,JSON.parse(JSON.stringify(build())))
assert.ok(instances.length<300)
const geometry=new Map(Object.entries(meshes).map(([id,d])=>[id,makeMesh(d)]))
const descriptors=new Map(instances.map(i=>[i.id,meshes[i.mesh]]))
let triangles=0
for(const i of instances){
  assert.ok(Object.hasOwn(materials,i.material))
  triangles+=geometry.get(i.mesh).indices.length/3
}
assert.ok(triangles<50000)
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10,`${x} ≠ ${y}`)
const sub=(a,b)=>a.map((x,i)=>x-b[i])
const unit=a=>a.map(x=>x/Math.hypot(...a))
const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0)
const cross=([x,y,z],[X,Y,Z])=>[y*Z-z*Y,z*X-x*Z,x*Y-y*X]
const f=unit(sub(camera.target,camera.eye)),r=unit(cross(f,camera.up)),u=cross(r,f)
const scale=Math.tan(camera.fov*Math.PI/360)
let extent=0
function framing({mesh,matrix:M}){
  const p=geometry.get(mesh).positions
  for(let k=0;k<p.length;k+=3){
    const rel=[0,1,2].map(j=>M[j]*p[k]+M[j+4]*p[k+1]+M[j+8]*p[k+2]+M[j+12]-camera.eye[j])
    const depth=dot(rel,f)
    assert.ok(depth>.01)
    extent=Math.max(extent,Math.abs(dot(rel,r))*.75/(depth*scale),Math.abs(dot(rel,u))/(depth*scale))
  }
}

for(const t of [5.4,0,.45,.7,.8,1.15,1.5,1.6,2.1,2.6,3.1,3.6,3.7,4.05,4.4,4.5,4.75,5,0]){
  const world=poses(instances,t)
  const byId=new Map(world.map(i=>[i.id,i.matrix]))
  const pos=id=>byId.get(id).slice(12,15)
  const [x,y,z]=pos('workpiece'),[hx,,hz]=pos('hub')
  near(Math.hypot(x-hx,z-hz),.320)
  near(byId.get('workpiece')[0],1)
  near(byId.get('workpiece')[2],0)
  const angle=Math.atan2(x-hx,z-hz)*180/Math.PI
  near(angle,Math.max(-50,Math.min(50,(t-2.6)*50)))
  const bottom=pos('bottomLip')[1]-descriptors.get('bottomLip').height/2
  if(t<=1.6 || t>=3.6){
    const id=t<=1.6?'pickLand':'placeLand'
    const [sx,sy,sz]=pos(id)
    near(x,sx)
    near(z,sz)
    if(t<=.8 || t>=4.4) near(bottom,sy+descriptors.get(id).height/2)
  }
  if(t>=1.5 && t<=3.7) near(bottom,.190)
  if(t===1.15 || t===4.05) near(bottom,.145)
  for(const s of [-1,1]){
    const id='shoe'+s
    const [j,jy,jz]=pos(id)
    const gap=s*(j-x)-descriptors.get(id).size[0]/2-descriptors.get('workpiece').radius
    near(y,jy)
    near(z,jz)
    near(gap,t===.45||t===4.75?.011:t>=.7&&t<=4.5?0:.022)
    const fingerBase=pos('finger'+s)[1]-descriptors.get('finger'+s).size[1]/2
    assert.ok(fingerBase>.107)
  }
  if([0,1.6,2.6,3.6,5.4].includes(t)) world.forEach(framing)
}
assert.ok(extent<.95,'4:3 extent '+extent)
console.log('press OK', {instances:instances.length,triangles,extent})
