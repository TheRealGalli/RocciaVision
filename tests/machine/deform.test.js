import test from 'node:test'
import assert from 'node:assert/strict'
import {deformCloud} from '../../engine/machine/deform.js'
import {solid} from '../../engine/machine/solid.js'

const nodes=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]]
const config={nodes,cells:[[0,1,2,3]],young:1e6,poisson:.25,
 fixed:[[true,true,true],[false,true,true],[false,false,true],[false,false,false]],
 forces:[[0,0,0],[0,0,0],[0,0,0],[0,0,10]]}
const opts={scale:1,origin:[0,0,0]}
const point=(p,n=[0,0,1])=>[...p,.84,...n,.32,.6,.5,.4,43]
const single=(p,n)=>new Float32Array(point(p,n))
const close=(v,t)=>assert.ok(Math.abs(v-t)<2e-6,v+' vs '+t)

test('native FEM traction, display scale and origin, unchanged RVP attributes',()=>{
 const display={scale:12,origin:[.25,.25,.25],amplify:1000}
 const cloud=single([3,0,-1.5],[Math.SQRT1_2,0,Math.SQRT1_2])
 const r=solid(config), before=structuredClone([config,r,display,cloud])
 const y=deformCloud(cloud,config,r,display)
 // 60 Pa uniaxial stress along Z. Lateral strain is minus nu times axial strain.
 close(y[0],3-.015*6);close(y[1],-.015*3);close(y[2],-1.5+.06*1.5)
 const n=Math.hypot(1/.985,1/1.06)
 close(y[4],1/.985/n);close(y[5],0);close(y[6],1/1.06/n)
 for(const i of [3,7,8,9,10,11]) assert.equal(y[i],cloud[i])
 assert.deepEqual([config,r,display,cloud],before)
 const rest=deformCloud(cloud,config,r,{...display,amplify:0})
 assert.notEqual(rest,cloud)
 assert.deepEqual(rest,cloud)
})

test('translated shear rotates normals by inverse transpose even with reversed tetrahedron',()=>{
 const c={nodes,cells:[[3,2,0,1]]}
 const u={displacements:nodes.map(([x,y,z])=>[.5*y+1,-2,3])}
 const cloud=single([.1,.2,.3],[1,0,0])
 const y=deformCloud(cloud,c,u,opts)
 close(y[0],1.2);close(y[1],-1.8);close(y[2],3.3)
 close(y[4],2/Math.sqrt(5));close(y[5],-1/Math.sqrt(5));close(y[6],0)
 close(y[4]*.5+y[5],0)
})

test('two affine pieces, common face, corners and Float32 roundoff',()=>{
 const c={nodes:[...nodes,[0,0,-1]],cells:[[0,1,2,3],[0,1,2,4]]}
 const u={displacements:c.nodes.map(([x,y,z])=>[z>0?.25*z:-.5*z,0,0])}
 const points=[[.5,.1,-.4],[.2,.3,.5],[.4,.6,0],[0,0,-1]]
 const y=deformCloud(new Float32Array(points.flatMap(p=>point(p,[1,0,0]))),c,u,opts)
 for(const [i,x] of [.7,.325,.4,.5].entries()) close(y[12*i],x)
 close(y[2*12+6],-.25/Math.hypot(1,.25))
})

test('invalid meshes and display factors fail, even away from the sampled cell',()=>{
 const y=single([0,0,.4])
 const c={nodes:[...nodes,[0,0,-1]],cells:[[0,1,2,3],[0,1,2,4]]}
 const u={displacements:c.nodes.map(([x,y,z])=>[0,0,z<0?.5:0])}
 for(const amplify of [2,3]) assert.throws(()=>deformCloud(y,c,u,{...opts,amplify}),/inverted/)
 assert.throws(()=>deformCloud(y,{...c,cells:[[0,1,3,4]]},u,opts),/degenerate/)
 assert.throws(()=>deformCloud(y,{...c,cells:[[0,1,3,5]]},u,opts),/index/)
 for(const patch of [{scale:0},{scale:Infinity},{origin:[0,0]},{amplify:-1},{extra:1}]){
  assert.throws(()=>deformCloud(y,c,u,{...opts,...patch}))
 }
})

test('no extrapolation or invalid normals, oversized work is refused before sampling',()=>{
 const r=solid(config)
 for(const p of [[-.001,0,0],[.5,.5,.0001],[2,2,2]]) {
  assert.throws(()=>deformCloud(single(p),config,r,opts),/outside/)
 }
 assert.throws(()=>deformCloud(single([0,0,0],[0,0,0]),config,r,opts),/normal/)
 assert.throws(()=>deformCloud(single([NaN,0,0]),config,r,opts),/nonfinite/)
 assert.throws(()=>deformCloud(new Float32Array(12*32000),{nodes,cells:Array(1024).fill(config.cells[0])},r,opts),/budget/)
 assert.throws(()=>deformCloud(single([0,0,0]),config,
  {displacements:nodes.map(()=>[4e38,0,0])},opts),/Float32/)
})
