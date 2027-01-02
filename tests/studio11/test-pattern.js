import assert from 'node:assert/strict'
import {expand,example,run} from '../../engine/studio11/pattern.js'
import {poses} from '../../engine/studio11/transforms.js'

const near=(a,b)=>{ assert.equal(a.length,b.length); a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-10, v+' vs '+b[i])) }
const line={id:'pin',mesh:'head',material:'iron',type:'linear',count:3,step:[1,0,0]}
const ring={id:'bolt',mesh:'head',material:'brass',type:'ring',count:4,radius:2}
const check=JSON.stringify(example)
assert.deepEqual(expand([],0),[])
assert.equal(run(example).count,13)
assert.equal(run(example).assemblyEnd,1.35)
assert.equal(JSON.stringify(example),check)
assert.deepEqual(run(JSON.parse(check)),run(example))
assert.equal(run({patterns:[{...line,count:22}]}).omitted,6)
assert.throws(()=>run({patterns:[],junk:true}))

const [one,two,three]=expand([{...line,parent:'frame',position:[0,1,1],scale:[1,2,3],rotation:[30,0,0],
  motion:{start:0,end:1,offset:[0,2,0],spin:[0,90,0],stagger:.5}}],3)
assert.equal(three.id,'pin_3')
assert.deepEqual(three.motion,{start:1,end:2,offset:[0,2,0],spin:[0,90,0]})
const frame={id:'frame',mesh:'rod',material:'iron',position:[2,0,0],rotation:[0,0,90]}
const group=[one,two,three,frame]
const matrices=t=>poses(group,t).slice(0,3).map(p=>p.matrix.slice(12,15))
matrices(1).forEach((p,i)=>near(p,[[1,0,1],[0,1,1],[-1,2,1]][i]))
matrices(2).forEach((p,i)=>near(p,[1,i,1]))
one.motion.spin[1]=0
one.scale[1]=0
one.position[0]=10
assert.deepEqual(two.motion.spin,[0,90,0])
assert.deepEqual(two.scale,[1,2,3])
assert.deepEqual(two.position,[1,1,1])

const directions={x:[[0,2,0],[0,0,2]],y:[[2,0,0],[0,0,-2]],z:[[2,0,0],[0,2,0]]}
for (const [k,axis] of ['x','y','z'].entries()) {
  const arr=expand([{...ring,axis}])
  for (let i=0;i<4;i++) near(arr[i].position,directions[axis][i%2].map(n=>i<2?n:-n))
  // Check arbitrary local angles and pitch singularities against the full
  // parent-child affine product, not against another Euler decomposition.
  for (const rotation of [[0,0,0],[35,80,-25],[55,90,40],[55,-90,40]]) {
    const parts=expand([{...ring,axis,rotation,orient:true,count:8,scale:[2,3,4]}])
    for (let i=0;i<parts.length;i++) {
      const turn=[0,0,0]
      turn[k]=45*i
      const parent={...frame,position:[0,0,0],rotation:turn}
      const child={...parts[0],parent:'frame',rotation}
      near(poses([parts[i]])[0].matrix,poses([parent,child])[1].matrix)
    }
  }
}
const arc=expand([{...ring,position:[1,2,3],startAngle:90,sweep:-180,count:3}])
near(arc[0].position,[1,2,1])
near(arc[1].position,[3,2,3])
near(arc[2].position,[1,2,5])
near(expand([{...ring,count:1,sweep:90}])[0].position,[2,0,0])
assert.equal(expand([{...line,count:16384}]).length,16384)
assert.throws(()=>expand([{count:16384},{count:1}]),/budget/)
assert.throws(()=>expand([line,ring],6),/budget/)
assert.throws(()=>expand([line,line]),/duplicate/)
for (const n of [-1,NaN,16385,2.5]) assert.throws(()=>expand([],n))
for (const input of [null,{},'x',[,],new Array(16385),[null]]) assert.throws(()=>expand(input))
for (const bad of [{id:'constructor'},{id:'a'.repeat(63)},{mesh:'__proto__'},{material:'prototype'},
  {parent:'toString'},{parent:'pin_2'},{id:'bad.id'},{count:0},{count:2.5},{count:1e12},
  {step:[0,0,0]},{step:[1e9,0,0]},{scale:[1,-1,1]},{position:[1,NaN,3]},{rotation:[0,,0]},
  {step:[0,0]},{radius:1},{file:'../x'},{motion:{start:0,end:0,offset:[0,0,0]}},
  {motion:{start:0,end:1,offset:[0,0,0],stagger:1e9}},{motion:{start:0,end:1,offset:[0,0,0],stagger:-1}}])
  assert.throws(()=>expand([{...line,...bad}]))
for (const bad of [{step:[1,1,1]},{radius:0},{sweep:0},{sweep:361},{axis:'A'},{orient:1},{startAngle:Infinity}])
  assert.throws(()=>expand([{...ring,...bad}]))
let called=false
const getter=()=>{called=true;return 3}
assert.throws(()=>expand([Object.defineProperty({...line},'count',{enumerable:true,get:getter})]))
assert.throws(()=>expand([{...line,position:Object.defineProperty([0,0,0],1,{get:getter})}]))
assert.equal(called,false)
console.log('OK studio11 pattern · budget, IDs, arcs, parent poses, local spin and XYZ orientation')
