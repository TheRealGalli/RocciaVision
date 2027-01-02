import assert from 'node:assert/strict'
import {test} from 'node:test'
import {run,example} from '../../engine/studio11/path.js'

const near = (x,y,tol=1e-11) => assert.ok(Math.abs(x-y) <= tol, x+' != '+y)
const vec = (x,y) => y.forEach((v,i)=>near(x[i],v))
const dot = (a,b) => a.reduce((s,n,i)=>s+n*b[i],0)
const cross = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x]
const length = v => Math.hypot(...v)
function basis({position,tangent:t,normal:n,binormal:b}) {
  for (const v of [position,t,n,b]) {
    assert.equal(v.length,3)
    assert.ok(v.every(Number.isFinite))
  }
  for (const v of [t,n,b]) near(length(v),1)
  near(dot(t,n),0)
  near(dot(n,b),0)
  near(dot(b,t),0)
  vec(cross(t,n),b)
}

// Equivalent minimal transport by reflection in the tangent bisector.
function carry(v,t,u) {
  const d = t.map((x,i)=>x+u[i])
  return v.map((x,i)=>x-d[i]*dot(v,u)/(1+dot(t,u)))
}

test('segmento verticale, asse di riserva, estremi e raggi locali', () => {
  const line = run({points:[[2,1,-1],[2,9,-1]],count:5,repeat:3,sections:[1,[3,5]]})
  assert.equal(line.length,8)
  assert.deepEqual(line.distances,[0,2,4,6,8])
  assert.deepEqual(line.sections,[[1,1],[1.5,2],[2,3],[2.5,4],[3,5]])
  assert.equal(line.diagnostics.warnings.length,1)
  for (const [i,f] of line.frames.entries()) {
    basis(f)
    vec(f.position,[2,1+2*i,-1])
    vec(f.normal,[1,0,0])
    vec(f.binormal,[0,0,-1])
  }
  assert.deepEqual(line.repetitions.frames,line.frames.filter((_,i)=>!(i%2)))
  assert.deepEqual(line.repetitions.distances,[0,4,8])
})

test('campioni in ascissa curvilinea e giunto fuori griglia su tratti 3 + 4', () => {
  const data = {points:[[0,0,0],[3,0,0],[3,4,0]],count:3,repeat:8,sections:[1,4,8],up:[0,0,1]}
  const out = run(data)
  assert.deepEqual(out.lengths,[3,4])
  assert.equal(out.spacing,3.5)
  assert.equal(out.diagnostics.unsampledJoins,1)
  const [j] = out.joins
  near(j.angleDeg,90)
  near(j.distance,3)
  vec(j.frame.tangent,[Math.SQRT1_2,Math.SQRT1_2,0])
  vec(j.frame.normal,[0,0,1])
  assert.deepEqual(j.frame,out.repetitions.frames[3])
  vec(out.frames[1].position,[3,.5,0])
  assert.deepEqual(out.sections[1],[4.5,4.5])
  for (const f of out.frames) vec(f.normal,[0,0,1])
  const single = run({...data,repeat:1}).repetitions
  assert.equal(single.spacing,0)
  assert.deepEqual(single.frames,[out.frames[0]])
})

test('giro piano senza duplicazione, tratto di ritorno e raggio interpolato', () => {
  const data = {points:[[0,0,0],[2,0,0],[2,0,2],[0,0,2]],closed:true,count:8,repeat:4,sections:[1,2,3,4]}
  const out = run(data)
  assert.equal(out.length,8)
  assert.equal(out.joins.length,4)
  assert.equal(out.diagnostics.unsampledJoins,0)
  near(out.diagnostics.closureTwistRad,0)
  assert.deepEqual(out.repetitions.frames.map(f=>f.position),data.points)
  vec(out.frames.at(-1).position,[0,0,1])
  assert.deepEqual(out.sections.at(-1),[2.5,2.5])
  assert.deepEqual(run({...data,points:[...data.points,data.points[0]],sections:[1,2,3,4,1]}),out)
  for (const f of out.frames) {
    basis(f)
    vec(f.normal,[0,1,0])
  }
})

test('anello spaziale, torsione distribuita anche sul tratto di chiusura', () => {
  const out = run(example)
  const theta = out.diagnostics.closureTwistRad
  near(theta,.2950563972417556)
  near(out.diagnostics.residualRad,0)
  const stations = [...out.joins.map(j=>({d:j.distance,f:j.frame}))]
  for (const [i,d] of out.distances.entries()) if (!stations.some(s=>Math.abs(s.d-d)<1e-10))
    stations.push({d,f:out.frames[i]})
  stations.sort((a,b)=>a.d-b.d)
  stations.push({d:out.length,f:stations[0].f})
  for (let i=1;i<stations.length;i++) {
    const {d,f} = stations[i], prev = stations[i-1]
    basis(f)
    const v = carry(prev.f.normal,prev.f.tangent,f.tangent)
    const roll = Math.atan2(dot(f.tangent,cross(v,f.normal)),dot(v,f.normal))
    near(roll,theta*(d-prev.d)/out.length)
  }
  const sparse = run({...example,count:3})
  assert.deepEqual(sparse.repetitions,out.repetitions)
  assert.deepEqual(sparse.joins,out.joins)
  assert.deepEqual(out.repetitions.frames,out.frames.filter((_,i)=>i%4===0))
})

test('input immutabile, copie indipendenti, percorso con inflessioni e limite campioni', () => {
  const saved = structuredClone(example)
  const out = run(example)
  assert.deepEqual(out,run(JSON.parse(JSON.stringify(example))))
  assert.deepEqual(saved,example)
  out.frames[0].position[0] = 4
  out.sections[0][0] = 42
  assert.deepEqual(out.joins[0].frame.position,saved.points[0])
  assert.deepEqual(out.repetitions.sections[0],saved.sections[0])
  assert.deepEqual(saved,example)
  const points = Array.from({length:1024},(_,i)=>[i*.1,Math.sin(i*.03),Math.cos(i*.02)])
  const many = run({points,count:4096,repeat:1024,radius:[.1,.4]})
  assert.equal(many.frames.length,4096)
  assert.equal(many.joins.length,1022)
  assert.equal(many.repetitions.frames.length,1024)
  for (const f of many.frames) basis(f)
  vec(many.frames.at(-1).position,points.at(-1))
  assert.ok(Buffer.byteLength(JSON.stringify(many)) < 4*1024*1024)
})

test('rifiuta degenerazioni, JSON irregolare e opzioni ambigue', () => {
  const points = [[0,0,0],[1,0,0],[1,1,0]]
  for (const bad of [null,[],{}, {points,extra:true}, {points,closed:1},{points,count:0},
    {points,count:4097},{points,repeat:0},{points,repeat:1025},{points,up:[0,0,0]},
    {points,radius:0},{points,radius:NaN},{points,sections:[1,2]},
    {points,sections:[1,2,[0,1]]},{points,sections:[1,2,3],radius:1},
    {points:[points[0],points[0]]},{points:[points[0],points[1],points[0]]},
    {points:[...points,points[0]],closed:true,sections:[1,1,1,2]},
    {points,closed:true,count:2},{points:[points[0],[1,,2]]},{points:[points[0],[Infinity,0,0]]},
    {points:Array(1025).fill([0,0,0])},{points,up:undefined},
    {get points(){assert.fail('getter eseguito')}}])
    assert.throws(()=>run(bad),/path:/)
})
