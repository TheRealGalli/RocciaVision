import assert from 'node:assert/strict'
import {run} from '../../engine/toolkit/lighting.js'
import {patchMeter, reflectionPeak} from '../../engine/toolkit/lighting/solids.js'

function near(a,b) {
  assert.ok(Math.abs(a-b) <= 1e-10*Math.max(1,Math.abs(b)), `${a} vs ${b}`)
}
const unit = v => v.map(x=>x/Math.hypot(...v))

// Reconstruct each specular normal independently, including off-axis views.
function checkPeak({center,lights,shots,material,turntable,exposure}) {
  const meter = patchMeter(lights,center,material)
  const offset = p => p.map((v,i)=>v-center[i])
  let peak = Math.max(turntable.peak,...shots.map(s=>s.meter.peak))
  for (const {camera} of shots) {
    const eye = offset(camera.eye)
    for (const light of lights) {
      if (!light.power) continue
      const ray = offset(light.position)
      const normal = unit(eye.map((v,i)=>v*Math.hypot(...ray)+ray[i]*Math.hypot(...eye)))
      peak = Math.max(peak,...meter(normal,unit(eye)))
    }
  }
  near(exposure.peak,peak)
}

const setup = {bounds:{min:[-20,-20,-6],max:[20,20,6]},solids:{unit:'mm'},contrast:3}
const cases = [
  {material:'steel',color:'#0000ff'},
  {material:'brass',color:'#ff0000'},
  {material:'matte',color:'#066568',rim:0},
  {material:'glossy',color:'#d83125',softness:0},
  {material:{color:'#ceaa78',metal:.87,roughness:.32},softness:1,rim:.24,
    colors:{key:'#fff2dd',fill:'#d5eaff',rim:'#ffe7c0'},
    camera:{eye:[.04,.05,.1],target:[.002,.003,0],up:[0,1,0],fov:36}}
]
for (const item of cases) {
  const input = {...setup,...item}
  const ref = run(input)
  if (['brass','steel'].includes(item.material)) {
    assert.ok(ref.shots.every(s=>!s.meter.clipped) && ref.turntable.peak<1)
    assert.ok(ref.exposure.peak>1 && ref.warnings.includes('sample-clipped'))
  }
  for (const exposure of [-8,-3.25,0,.78,3,8]) {
    const plan = run({...input,exposure})
    JSON.stringify(plan,(_,v)=>{
      if (typeof v === "number") assert.ok(Number.isFinite(v))
      return v
    })
    checkPeak(plan)
    const scale = 2**exposure
    near(plan.exposure.peak,ref.exposure.peak*scale)
    near(plan.contrast.ratio,input.contrast)
    near(plan.turntable.drift,ref.turntable.drift)
    near(plan.turntable.sweep.drift,ref.turntable.sweep.drift)
    plan.lights.forEach((light,i)=>{
      const base = ref.lights[i]
      assert.deepEqual(light.position,base.position)
      assert.equal(light.color,base.color)
      near(light.radius,base.radius)
      near(light.power,base.power*scale)
    })
    for (const [i,pose] of plan.turntable.poses.entries()) {
      pose.linear.forEach((c,j)=>near(c,ref.turntable.poses[i].linear[j]*scale))
    }
    const clipped = plan.exposure.peak>1
    assert.equal(plan.warnings.includes('sample-clipped'),clipped)
    if (clipped) {
      const adjusted = run({...input,exposure:plan.exposure.suggested})
      near(adjusted.exposure.peak,.98)
      assert.ok(!adjusted.warnings.includes('sample-clipped'))
    } else assert.equal(plan.exposure.suggested,exposure)
  }
}

// A disabled source and an exactly backlit view have no specular probe.
assert.equal(reflectionPeak(()=>assert.fail('unexpected sample'),[
  {position:[0,1,0],power:0},{position:[0,0,-1],power:1}
],[0,0,0],[0,0,1]),0)
console.log('lighting exposure OK · 5 materials × 6 exposures')
