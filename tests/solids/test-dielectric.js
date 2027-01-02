import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {buildWorld} from '../../engine/solids/geometry.js'
import {makeShader} from '../../engine/solids/shade.js'
import {renderCPU} from '../../engine/solids/cpu.js'
import {maxInterfaces,rayLimit,reflectance,through} from '../../engine/solids/dielectric.js'

function near(v,expected,tol=1e-10) {
  assert.ok(Math.abs(v-expected)<=tol,`${v} != ${expected}`)
}
function compare(rgb,expected,tol) {
  assert.equal(rgb.length,3)
  rgb.forEach((v,c)=>near(v,expected[c],tol))
}
const origin=[0,0,3],forward=[0,0,-1]
const plate={shape:'box',size:[10,10,1],material:'glass'}
const glass={transmission:1,roughness:0}
const absorption=[0,Math.LN2,2*Math.LN2]
function setup(objects,materials,opts={}) {
  const scene=normalizeScene({objects,materials,size:[16,16],samples:1,
    lights:[],ambient:0,background:'#ffffff',...opts})
  const geom=buildWorld(scene.objects)
  let hits=0
  const shader=makeShader(scene,{...geom,hit(...args) { hits++; return geom.hit(...args) }})
  return {scene,shade:(o=origin,d=forward)=>shader(o,d,()=>.5),count:()=>hits}
}

// Normal incidence through a slab. The infinite series accounts for every
// internal round trip to both white backgrounds. The finite path budget
// loses at most 2e-7 for these indices even at maximum transmission.
for (const ior of [1,1.5,2,2.4,3]) {
  const f=((ior-1)/(ior+1))**2
  near(reflectance(1,1,ior),f)
  const {shade}=setup([plate],{glass:{...glass,ior,absorption}})
  compare(shade(),[1,.5,.25].map(a=>f+(1-f)**2*a/(1-a*f)),2e-7)
}
const clear={...glass,ior:1,absorption}
const thick={...plate,size:[10,10,2]}
compare(setup([thick],{glass:clear}).shade(),[1,.25,.0625])
compare(setup([thick],{glass:clear}).shade([0,0,0]),[1,.5,.25])
compare(setup([plate],{glass:{...clear,absorption:[1000,0,0]}}).shade(),[0,1,1])
// A nested solid temporarily replaces the medium, then restores it on exit.
const core={shape:'sphere',material:'core',size:[1,1,1]}
compare(setup([thick,core],{glass:clear,core:{...clear,absorption:[Math.LN2,0,0]}}).shade(),[.5,.5,.25])

// Locate a narrow luminous target using the analytical lateral displacement
// of the slab. The straight ray misses it. A ray refracted at both faces
// reaches it and loses energy according to the actual oblique path length.
const d=[.6,0,-.8],cost=Math.sqrt(1-.4**2)
compare(through(d,[0,0,1],.8,1,1.5),[.4,0,-cost])
const target={shape:'box',size:[.06,.06,.02],center:[2.25+.4/cost,0,-2],material:'light'}
const light={color:'#ffffff',emission:1,roughness:0}
const oblique=mat=>setup([plate,target],{glass:mat,light},{background:'#000000'}).shade([0,0,2],d)
compare(oblique(clear),[0,0,0])
const f=.5*(((.8-1.5*cost)/(.8+1.5*cost))**2+((1.5*.8-cost)/(1.5*.8+cost))**2)
compare(oblique({...glass,absorption}),absorption.map(k=>(1-f)**2*Math.exp(-k/cost)))

// A ray started inside a sphere above the critical angle will never escape.
near(reflectance(.6,1.5,1),1)
near(reflectance(0,1,1),0)
assert.equal(through([.8,0,-.6],[0,0,1],.6,1.5,1),null)
const trapped=setup([{shape:'sphere',size:[2,2,2],material:'glass'}],{glass})
compare(trapped.shade([0,.8,0],[1,0,0]),[0,0,0])
assert.equal(trapped.count(),maxInterfaces+1)
const stack=setup(Array.from({length:6},(_,i)=>({...plate,size:[2,2,.1],center:[0,0,2-i]})),
                  {glass:{...glass,ior:2.4}})
const first=stack.shade()
assert.ok(first.every(v=>Number.isFinite(v)&&v>=0&&v<=1))
assert.ok(stack.count()<=rayLimit)
assert.deepEqual(stack.shade(),first)

// A sphere between floor and lamp casts a tinted visibility shadow. The
// direct view and the single opaque reflection both miss the sphere.
const floor={shape:'box',size:[6,6,.2],center:[0,0,-.1]}
const blocker={shape:'sphere',size:[1,1,1],center:[1,0,1],material:'glass'}
const lamp={position:[2,0,2],power:8.01,color:'#ffffff',radius:0}
const direct=objects=>setup(objects,{glass:clear,default:{roughness:0}},
                             {lights:[lamp],background:'#000000'}).shade()
const lit=direct([floor])
assert.ok(lit[0]>0)
compare(direct([floor,blocker]),lit.map((v,i)=>v*Math.exp(-absorption[i])))
compare(direct([floor,{...blocker,material:'default'}]),[0,0,0])

// An explicit zero preserves the old rendering, including glossy random
// samples and the native shadow shortcut.
const render=mat=>renderCPU(setup([plate],{glass:mat},{lights:[{...lamp,radius:.4}],samples:2}).scene)
assert.deepEqual(await render({transmission:0,ior:3,absorption}),await render({}))
const frame=await render({...glass,ior:1.55,absorption})
assert.deepEqual(frame,await render({...glass,ior:1.55,absorption}))
console.log('Dielectric CPU: Fresnel, optical depth, nested media, Snell, TIR, bounds and shadows OK')
