import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {endianness} from 'node:os'
import {parametricCloud} from '../../engine/parametric-cloud.js'

// Little-endian Float32 rows from 0a55af6. Avoid trig in the fixtures so
// that differences between system math libraries don't change the reference.
const chart={grid:33,params:{r:1.125},referenceParams:{r:1},parametric:[
 {position:['r*u*u*u','v',0],part:0xffffff,metal:'u',color:['1-v','v',.25]},
 {position:['u','v',1],part:0,flip:true,share:.28},
 {position:['clamp(8*u-3,0,1)','clamp(8*v-5,0,1)',.5],grid:8,part:42}
]}
const last={grid:256,parametric:[{position:['clamp(256*u-255,0,1)','clamp(256*v-255,0,1)',0]}]}
function check(spec,count,expected){
 const rows=parametricCloud(spec,count)
 const bytes=Buffer.from(rows.buffer,rows.byteOffset,rows.byteLength)
 if(endianness()==='BE')bytes.swap32()
 assert.equal(createHash('sha256').update(bytes).digest('hex'),expected)
}
check(chart,4097,'21bde27f15849e274b1962003e8e010a5800fab021d70252b7ffbc28451390b1')
check({...chart,sampling:'stratified'},4097,'9f1edc0253bc717513f3953947a0f5e7f6b832c45c7a09fa23ab19d2e69247a2')
// The first eight columns are uniform. The remaining columns need weights.
const mixed={grid:16,parametric:[{position:['u+max(u-.5,0)*max(u-.5,0)','v',0]}]}
check(mixed,1024,'d88097e69a56a455658d07270b4dc11deaabe852a982d50a7a3e8891551041a1')
// Empty cells followed by cell 65535, the largest address in a chart.
check(last,257,'f6da62f444a6a53a44701a3f45fd54887ed1e60873b97ac2d8f12ebe877dc7ac')
console.log('Parametric rows OK · legacy, stratified, reference pose, zero-area cells, maximum cell index')
