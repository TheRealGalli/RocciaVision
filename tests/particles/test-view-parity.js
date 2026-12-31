import assert from 'node:assert/strict'
import {focusRows} from '../../engine/view-lod.js'

// Row indices and counters from the unoptimized selector (0a55af6).
// Compare every attribute, including the sign of zero, in input order.
function check(rows,views,projected,parts,ranked,indices){
 const expected=new Float32Array(indices.length*12)
 indices.forEach((i,j)=>expected.set(rows.subarray(12*i,12*(i+1)),12*j))
 const out=focusRows(rows,indices.length,views)
 assert.deepEqual(out.projected,projected)
 assert.equal(out.parts,parts)
 assert.equal(out.ranked,ranked)
 assert.deepEqual(out.rows,expected)
}

const points=new Float32Array(180*12)
for(let i=0;i<180;i++){
 // Each pair shares a depth and a position. Only the last point has
 // the maximum part ID, so it must survive despite losing the depth tie.
 const j=i>>1
 points.set([(j%9-4)*105,((j/9|0)-4)*85,(j%5-2)*91,i/256,-0,1,0,0,.1,.2,.3,i===179?16777215:j%5],i*12)
}
const views=[{}, {turn:45,tilt:13,roll:12},{distance:340,lens:950},{target:[0,0,-5000]}]
const selected=[8,16,18,22,28,38,46,48,60,62,78,88,96,98,118,124,128,138,168,178,179]
check(points,views,[180,180,46,0],6,15,selected)
check(points,[...views].reverse(),[0,46,180,180],6,15,selected)
check(points,Array(8).fill({}),Array(8).fill(180),6,7,[6,8,14,18,38,48,108,110,128,132,138,178,179])
check(points,[{distance:20000}],[180],6,3,[7,8,14,18,29,39,52,55,98,104,105,108,110,146,164,174,176,179])
assert.throws(()=>focusRows(points,5,[{}]),/smaller than number of parts/)
assert.throws(()=>focusRows(points,21,[views[3]]),/no points/)

// Both radix widths must cut the same tie-broken scores. With all points
// coincident only row 0 wins a depth vote.
const stack=new Float32Array(65536*12)
for(let i=0;i<65536;i++){
 stack[i*12+3]=i/65536
 stack[i*12+5]=1
 stack[i*12+11]=i%3
}
for(const n of [65535,65536]){
 check(stack.subarray(0,n*12),[{}],[n],3,0,
  [0,314,3290,9849,12530,20038,23080,24648,25559,26231,29413,38255,44402,50429,53813,54001,56683])
}
console.log('View LOD: fixed row selections and counters match')
