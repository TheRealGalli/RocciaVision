import assert from 'node:assert/strict'
import model from '../../engine/core/worlds/model.js'
import {cloud} from '../../engine/cloud.js'
const plane=(part,z)=>({parametric:[{part,position:['u','v',z]}]})
const a=plane(2,0),b=plane(2,'u*v')
const data=(target,more={})=>model.data({set:{scene:a,target,count:512,paired:true,...more},build:{cloud}})
const pair=await data(b)
assert.deepEqual(pair.subarray(4,4+12*512),await cloud({scene:a},512))
assert.deepEqual(pair.subarray(4+12*512),await cloud({scene:b},512))
await assert.rejects(data(plane(1,0)),/part IDs differ/)
await assert.rejects(data('file.rvp'),/paired requires/)
await assert.rejects(data(b,{midPose:'other.rvp'}),/paired requires/)
await assert.rejects(data({text:'letters'}),/paired requires/)
console.log('Paired formulas OK')
