import test from 'node:test'
import assert from 'node:assert/strict'
import {gemPreview} from '../../engine/machine/gem.js'

const options={width:40,height:30,angle:.23,ior:2.41}
test('gem preview is opaque RGBA with a black border, blue absorption and high contrast',()=>{
  const {width:w,height:h}=options
  const pixels=gemPreview(options)
  assert.ok(pixels instanceof Uint8ClampedArray)
  assert.equal(pixels.length,w*h*4)
  let bright=0,dim=0,blue=0,red=0
  for(let i=0;i<pixels.length;i+=4){
    assert.equal(pixels[i+3],255)
    const x=i/4%w,y=Math.floor(i/4/w)
    if(!x||!y||x===w-1||y===h-1)assert.equal(pixels[i]+pixels[i+1]+pixels[i+2],0)
    if(pixels[i]>200)bright++
    if(pixels[i]>0&&pixels[i]<65)dim++
    blue+=pixels[i+2];red+=pixels[i]
  }
  assert.ok(blue>red&&bright>10&&dim>10)
})
test('gem optics change with orientation and index, no state survives a call',()=>{
  const first=gemPreview(options)
  assert.notDeepEqual(gemPreview({...options,angle:.52}),first)
  assert.notDeepEqual(gemPreview({...options,ior:1.3}),first)
  assert.deepEqual(gemPreview(options),first)
  first.fill(0)
  assert.notDeepEqual(gemPreview(options),first)
})
test('reject invalid dimensions, nonfinite optical settings and accessors',()=>{
  for(const p of [{width:0},{width:1.1},{height:900},{width:640,height:640},{ior:1.1},{ior:2.51},{angle:NaN},{angle:Infinity},{other:0}])
    assert.throws(()=>gemPreview({...options,...p}),/gemPreview/)
  assert.throws(()=>gemPreview({...options,get ior(){assert.fail()}}),/gemPreview/)
})
