import assert from 'node:assert/strict'
import {pixelDifference} from '../../engine/solids/difference.js'

function image(width,height,c=0) {
  const data=new Uint8ClampedArray(4*width*height).fill(c)
  for (let p=3;p<data.length;p+=4) data[p]=255
  return Object.freeze({width,height,data})
}

const zero={mae:0,rmse:0,max:0,changedPixels:0,changedFraction:0,bounds:null,peakRegion:null}
const a=image(7,5),b=image(7,5)
assert.deepEqual(pixelDifference(a,b),zero)
b.data.set([3,4,0],4*(7*2+2))
b.data[4*34+2]=12
const copy=b.data.slice()
const delta=pixelDifference(a,b)
assert.deepEqual(delta,{
  mae:19/105,rmse:Math.sqrt(169/105),max:12,changedPixels:2,changedFraction:2/35,
  bounds:{x:2,y:2,width:5,height:3},
  peakRegion:{x:5,y:3,width:2,height:2,mae:1}
})
assert.deepEqual(delta,pixelDifference(b,a))
assert.deepEqual(b.data,copy)
assert.deepEqual(a.data,image(7,5).data)
assert.deepEqual(JSON.parse(JSON.stringify(delta)),delta)
assert.deepEqual(pixelDifference(b,b),zero)

// Weight by actual population, not by brightness sum, when cells differ.
b.data[4*34+2]=8
assert.deepEqual(pixelDifference(a,b).peakRegion,{x:2,y:2,width:3,height:1,mae:7/9})
const one=image(1,1),changed=image(1,1)
changed.data[0]=1
assert.deepEqual(pixelDifference(one,changed),{
  mae:1/3,rmse:Math.sqrt(1/3),max:1,changedPixels:1,changedFraction:1,
  bounds:{x:0,y:0,width:1,height:1},peakRegion:{x:0,y:0,width:1,height:1,mae:1/3}
})
for (const [width,height] of [[384,384],[1,384],[384,1],[2,2],[5,7]]) {
  const result=pixelDifference(image(width,height),image(width,height,255))
  assert.deepEqual(result,{
    mae:255,rmse:255,max:255,changedPixels:width*height,changedFraction:1,
    bounds:{x:0,y:0,width,height},
    peakRegion:{x:0,y:0,width:Math.max(1,Math.round(width/3)),height:Math.max(1,Math.round(height/3)),mae:255}
  })
}
for (const width of [0,-1,1.1,385,NaN,Infinity,'1',null])
  assert.throws(()=>pixelDifference({...one,width},one),/width and height/)
assert.throws(()=>pixelDifference(image(1,2),image(2,1)),/dimensions/)
assert.throws(()=>pixelDifference(a,{...a,data:new Uint8Array(a.data)}),/RGBA8/)
assert.throws(()=>pixelDifference(a,{...a,data:a.data.subarray(4)}),/RGBA8/)
const transparent=image(7,5)
transparent.data[transparent.data.length-1]=254
assert.throws(()=>pixelDifference(a,transparent),/opaque/)
assert.throws(()=>pixelDifference(transparent,a),/opaque/)
console.log('Solids difference: exact RGB8, bounds, uneven grids, ties and invalid inputs passed')
