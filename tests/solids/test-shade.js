import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {buildWorld} from '../../engine/solids/geometry.js'
import {linearRGB,makeShader} from '../../engine/solids/shade.js'

function near(a,b,tol=1e-10) {
  assert.ok(Math.abs(a-b) <= tol*Math.max(1,Math.abs(b)), `${a} != ${b}`)
}
function compare(a,b) { assert.equal(a.length,3); a.forEach((v,i)=>near(v,b[i])) }
function freeze(x) {
  if (x && typeof x==='object') { Object.values(x).forEach(freeze); Object.freeze(x) }
  return x
}
const light = {position:[0,0,2], power:4.01, radius:0, color:'#ffffff'}
const white = {color:'#ffffff', roughness:0, metalness:0, emission:0}
const camera = [0,0,1], forward = [0,0,-1]
const surface = freeze({point:[0,0,0],normal:[0,0,1],index:0,t:1})
const plane = {
  hit:(o,d)=>d[2]<0 ? surface : null,
  occluded:()=>false
}
const empty = {hit:()=>null}
function setup(mat={},opts={},world=plane) {
  return makeShader(freeze({
    ambient:0, background:'#000000', lights:[],
    materials:{base:{...white,...mat}},objects:[{material:'base'}],...opts
  }),world)
}
const none = ()=>assert.fail('Unexpected random sample')
const pixel = (shade,rng=none)=>shade(camera,forward,rng)

// Numeric comparison in linear units. Neither the camera exposure nor the
// output transform belongs in the shader. Returned colours cannot alias.
compare(linearRGB('#000aff'),[0,10/255/12.92,1])
compare(linearRGB('#808080'),[.21586050011389926,.21586050011389926,.21586050011389926])
const sky = setup({}, {background:'#123abc',exposure:14},empty)
pixel(sky)[0]=100
compare(pixel(sky),linearRGB('#123abc'))
compare(pixel(setup({color:'#ff0080',emission:3},{ambient:.5})),[3.5,0,.21586050011389926*3.5])
compare(pixel(setup({color:'#ff0000',metalness:1},{background:'#ffff00'})),[1,0,0])
compare(pixel(setup({}, {background:'#ffffff'})),[.04,.04,.04])

// Incidence along the normal. For alpha=1, GGX D=1/pi, Smith V=1/4,
// F=.04. The emitter has power equal to distance squared plus 0.01.
const rough = {roughness:1}
const lit = pixel(setup(rough,{lights:[light]}),()=>0)
compare(lit,[.97/Math.PI,.97/Math.PI,.97/Math.PI])
const distant = pixel(setup(rough,{lights:[{...light,position:[0,0,4]}]}),()=>0)
near(lit[0]/distant[0],16.01/4.01)
compare(pixel(setup(rough,{lights:[light]},{...plane,occluded:()=>true}),()=>0),[0,0,0])
compare(pixel(setup({}, {lights:[{...light,power:0},{...light,position:[0,0,0]},
  {...light,position:[0,0,-1]}]})),[0,0,0])

// Shadow ray endpoints stay on the emitter disk and stop before its centre
// plane. A half-disk blocker casts a partial, reproducible shadow.
let count=0
const disk = {...light,radius:1}
const slit = {...plane,occluded:(o,d,lo,hi)=>{
  assert.ok(o[2]>0 && lo>0 && hi>lo)
  near(Math.hypot(...d),1)
  const t=(2-o[2])/d[2]
  assert.ok(t>hi)
  near(Math.hypot(t*d[0],t*d[1]),.5)
  count++
  return d[0]<0
}}
const open = pixel(setup({metalness:1},{lights:[disk]}),()=>.25)
const mirror = pixel(setup({metalness:1},{lights:[light]}))
assert.ok(mirror[0]>open[0] && open[0]>1)
const half = setup({metalness:1},{lights:[disk]},slit)
for(const [azimuth,k] of [[0,1],[.5,0]]) {
  const values=[.25,azimuth]
  compare(pixel(half,()=>values.shift()),open.map(v=>v*k))
}
assert.equal(count,2)

// Only the reflected ray sees this emitter. Its second intersection must
// terminate even if the second surface is also perfectly reflective.
let depth=0
const relay = {hit:(o,d)=>{
  if(++depth===1) return surface
  assert.ok(depth===2 && o[2]>0)
  compare(d,[0,0,1])
  return {point:[0,0,4],normal:[0,0,-1],index:1,t:4}
}}
const mirrorAndLamp = setup({},{
  objects:[{material:'base'},{material:'lamp'}],
  materials:{base:{...white,metalness:1},lamp:{...white,metalness:1,emission:6,color:'#00ff00'}}
},relay)
compare(pixel(mirrorAndLamp),[0,6,0])
assert.equal(depth,2)

// Both sides, nearly grazing rays, polished/rough endpoints and both poles
// of the disk basis. Exercise exact RNG endpoints as well as common values.
for(const sign of [-1,1]) for(const roughness of [0,.001,.38,1]) {
  const checker = {
    hit(o,d) {
      near(Math.hypot(...d),1)
      if (o===camera) return {...surface,normal:[0,0,sign]}
      assert.ok(d[2]*sign>0)
      return null
    },
    occluded(o,d){near(Math.hypot(...d),1);return false}
  }
  const shade=setup({roughness,metalness:.71},{background:'#ffffff',lights:[
    {...disk,position:[.5,0,sign],power:1e8}
  ]},checker)
  for(const z of [1,.2,1e-8]) for(const u of [0,.135,.5,.75,.99999,1]) {
    const ray=[Math.sqrt(1-z*z),0,-sign*z]
    const rgb=shade(camera,ray,()=>u)
    assert.ok(rgb.every(c=>Number.isFinite(c)&&c>=0))
    compare(shade(camera,ray,()=>u),rgb)
  }
}
// The same tests on actual solids. A blocker lies between the light and
// the floor or behind the lamp. The near blocker covers only part of a disk.
const point={position:[2,0,2],radius:0,power:8.01,color:'#ffffff'}
const wall={shape:'box',size:[6,6,.2],center:[0,0,-.1]}
const blocker=z=>({shape:'sphere',size:[.5,.5,.5],center:[z,0,z]})
function solids(objects,light,materials={default:{roughness:0}}) {
  const scene=normalizeScene({ambient:0,materials,background:'#000000',objects,lights:light?[light]:[]})
  return makeShader(scene,buildWorld(scene.objects))
}
const direct=pixel(solids([wall],point))
assert.ok(direct[0]>0)
compare(pixel(solids([wall,blocker(1)],point)),[0,0,0])
compare(pixel(solids([wall,blocker(3)],point)),direct)
const area=solids([wall,blocker(1)],{...point,radius:.9})
let visible=0
for(let i=0;i<64;i++) if(pixel(area,()=>(i+.5)/64)[0]>0)visible++
assert.ok(visible>0&&visible<64)
const gold=solids([{...wall,material:'gold'},{...blocker(0),center:[0,0,3],material:'lamp'}],null,{
  gold:{metalness:1,color:'#ffca10',roughness:0},lamp:{color:'#ffffff',emission:4}
})
compare(pixel(gold),linearRGB('#ffca10').map(x=>4*x))

console.log('Solid shading: linear HDR, GGX, shadows, bounce and grazing angles OK')
