import assert from 'node:assert/strict'
import {run,example} from '../../engine/studio11/strands.js'

const near=(x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<tol,`${x} vs ${y}`)
const distance=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]))
function verify({points}) {
  assert.ok(points.length<=40000)
  for(const p of points) {
    assert.equal(p.position.length,3)
    assert.ok(p.position.every(Number.isFinite))
    assert.match(p.color,/^#[a-f0-9]{6}$/)
    assert.ok(Number.isFinite(p.radius) && p.radius>0)
    assert.ok(Number.isFinite(p.intensity) && p.intensity>=0)
  }
}

const snapshot=structuredClone(example)
const frame=run(example)
assert.deepEqual(example,snapshot)
assert.deepEqual(frame,run(JSON.parse(JSON.stringify(example))))
verify(frame)
assert.equal(frame.points.length,3615)
for(let i=0;i<frame.points.length;i+=example.samples) {
  const head=frame.points[i], tail=frame.points[i+example.samples-1]
  assert.deepEqual(head.position,example.points[0])
  assert.deepEqual(tail.position,example.points.at(-1))
  assert.equal(head.color,example.color)
  assert.equal(tail.color,example.endColor)
}
assert.ok(distance(frame.points[120].position,frame.points[361].position)>.001)
assert.ok(distance(frame.points[120].position,frame.points[1325].position)>.1)

const base={points:[[0,0,0],[0,2,0]],bundles:1,strands:1,samples:9,
  spread:.2,twist:0,speed:0,pulse:0,intensity:2,color:'#000000',endColor:'#FFFFFF'}
const line=run(base).points
for (const [i,p] of line.entries()) {
  near(p.position[1],i/4)
  near(Math.hypot(p.position[0],p.position[2]),.2*Math.sin(Math.PI*i/8))
  near(p.intensity,2)
}
assert.equal(line[4].color,'#bcbcbc')
const middle=params=>run({...base,...params}).points[4]
near(distance(middle({twist:1}).position,line[4].position),.4)
near(distance(middle({time:.5,speed:1}).position,line[4].position),.4)
near(distance(middle({time:1,speed:-1}).position,line[4].position),0)
near(middle({pulse:1,time:0}).intensity,0)
near(middle({pulse:1,time:.5}).intensity,2)
assert.ok(run({...base,intensity:0}).points.every(p=>p.intensity===0))

assert.deepEqual(run({...base,growth:0}),{points:[]})
assert.deepEqual(run({...base,duration:1,time:0}),{points:[]})
const partial=run({...base,duration:2,time:1.125}).points
assert.deepEqual(partial.slice(0,5),line.slice(0,5))
near(partial[5].position[1],1.125)
near(partial[5].intensity,1)
assert.deepEqual(run({...base,duration:2,time:4,growth:.5}).points,line.slice(0,5))
assert.equal(run({...base,samples:101,growth:.14}).points.length,15)
const split=run({...example,growth:.5}).points
for (let lane=0;lane<15;lane++)
  assert.deepEqual(split.slice(lane*121,(lane+1)*121),frame.points.slice(lane*241,lane*241+121))

// Uniform arc length along a straight axis with highly unequal input spans.
const uneven=run({...base,points:[[0,0,0],[.001,0,0],[8,0,0]],spread:0})
uneven.points.forEach((p,i)=>near(p.position[0],i))
const bend=run({...base,points:[[0,0,0],[1,1,1],[2,0,2]],spread:0})
near(distance(bend.points[4].position,[1,1,1]),0)
assert.ok(bend.points[2].position[1]>bend.points[2].position[0])
for (const points of [
  [[0,0,0],[0,1,0],[0,0,0]],
  [[1,0,1],[0,1,1],[0,2,1],[-1,3,0]],
  [[0,0,0],[0,0,1e-8],[1e6,-1e6,0],[-1e6,1e6,1]],
  Array.from({length:256},(_,i)=>[i,Math.sin(i),Math.cos(i)])
]) verify(run({...base,points,twist:-100,speed:100,time:1e6,frequency:100,pulse:1}))

assert.equal(run({...base,samples:40000}).points.length,40000)
for (const bad of [null,[],{}, {points:[[0,0,0]]},{points:new Array(3)},
  {points:[[0,0,0],[0,0,0]]},{points:[[0,0,0],[1,2]]},{points:[[0,0,0],[0,1,Infinity]]},
  {points:Array(257).fill([1,0,0])},{points:[[0,0,0],[1e7,0,0]]}])
  assert.throws(()=>run(bad),/strands:/)
for (const params of [{samples:40001},{bundles:2,samples:20001,growth:0},{strands:0},
  {strands:1.2},{bundles:65},{samples:1},{color:'red'},{endColor:'#abc'},{speed:'1'},
  {pulse:-.1},{growth:1.1},{radius:0},{frequency:Infinity},{width:null},{time:NaN},
  {time:-1},{duration:-1},{twist:101},{intensity:-1},{spread:-1},{typo:1}])
  assert.throws(()=>run({...base,...params}),/strands:/)
const accessor={...base,get time(){throw new Error('getter executed')}}
assert.throws(()=>run(accessor),/strands:/)
console.log('strands OK · fasci, curve 3D, tempo, crescita, colore, 40000 punti e limiti')
