import assert from 'node:assert/strict'
import {drawField} from '../../live/field.js'

// Mock only the point primitives. Any clearing, image access or background
// painting would fail. No browser, camera or rendered frames are needed.
function field(controls,t=0){
  const points=[],colors=new Set()
  let saved
  const ctx={
    globalAlpha:.8,fillStyle:'initial',
    save(){saved={globalAlpha:this.globalAlpha,fillStyle:this.fillStyle}},
    restore(){Object.assign(this,saved)},
    beginPath(){},moveTo(){},
    arc(x,y,r){
      assert.ok([x,y,r].every(Number.isFinite)&&r>0)
      points.push({x,y,r,d:Math.hypot(x-500,y-500),light:this.globalAlpha})
    },
    fill(){
      colors.add(this.fillStyle)
      assert.ok(this.globalAlpha>0&&this.globalAlpha<=.8)
    }
  }
  const n=drawField(ctx,1000,1000,t,{energy:0,size:1,...controls})
  assert.equal(points.length,n)
  assert.ok(n>=3000&&n<=5500)
  assert.ok(colors.size>4&&colors.size<=16)
  assert.equal(ctx.fillStyle,'initial')
  assert.equal(ctx.globalAlpha,.8)
  return points
}
const mean=(points,key)=>points.reduce((s,p)=>s+p[key],0)/points.length
const span=points=>Math.min(...points.map(p=>p.d))
const sphere=field({shape:0}),ring=field({shape:.5}),flower=field({shape:1})
assert.equal(sphere.length,flower.length)
assert.ok(span(sphere)<35 && span(ring)>120 && span(flower)<85)
// The most brightly lit particles are nearer and appear larger.
assert.ok(mean(sphere.filter(p=>p.light>.7),'r')>mean(sphere.filter(p=>p.light<.24),'r'))
const petals=points=>Math.hypot(...['sin','cos'].map(f=>points.reduce(
  (s,p)=>s+p.d*Math[f](5*Math.atan2(p.y-500,p.x-500)),0)/points.length))
assert.ok(petals(flower)>petals(ring)+10)
for(const shape of [.499,.501])assert.ok(Math.abs(mean(field({shape}),'d')-mean(ring,'d'))<.01)
assert.deepEqual(ring,field({shape:.5},12))
assert.ok(Math.abs(mean(field({shape:.5,size:0}),'d')/mean(ring,'d')-.17/.405)<1e-8)
assert.ok(span(field({shape:.5,turn:.75}))<span(ring)*.4)
assert.ok(span(field({shape:.5,tilt:1}))<span(ring)*.4)
assert.notDeepEqual(field({shape:.5,energy:1}),field({shape:.5,energy:1},.2))
assert.deepEqual(sphere,field({shape:-1,size:2,energy:-1}))
assert.equal(drawField(null,0,500,0),0)
console.log('Live field OK · spiral sphere, undulating torus, five petals, depth, camera and energy')
