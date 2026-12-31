// Distances in the drawing are centimetres. The material displacement
// is reported in mm, while the point buffer uses the model frame.
import assert from 'node:assert/strict'
import {design3d,designCloud} from '../../engine/design-3d.js'
const stop={name:'stop',part:7,at:[45,-2.2,0],size:[14,1,6]}
const design={unit:'cm',params:{width:3},frame:{center:[3,-1,2],span:140},parts:[
 {name:'rail',part:41,size:[100,2,'width'],at:[0,0,0],density:2700},stop],
 checks:[{kind:'clearance',a:'rail',b:'stop',min:.25}]}
const bending={part:'rail',axis:'x',loadAxis:'y',support:'cantilever',forceN:25,
 youngGPa:200,selfWeight:true,deform:true}
const compare={param:'width',values:[3,1,2],check:0,minLoadedGap:.25,apply:true}
const single=width=>design3d({design:{...design,params:{width}},bending})

function measure(result){
 const rest=designCloud(result.source,100),bent=designCloud(result.deformedSource,100)
 assert.equal(rest.length,1200)
 assert.equal(bent.length,rest.length)
 const mm=1000*result.frame.metresPerUnit
 let peak=0,gap=Infinity,rail=0,still=0
 for(let i=0;i<rest.length;i+=12){
   const part=rest[i+11]
   assert.equal(bent[i+11],part)
   if(part===stop.part){
     assert.deepEqual(rest.subarray(i,i+12),bent.subarray(i,i+12))
     still++
     continue
   }
   assert.equal(part,41)
   rail++
   const delta=stop.at.map((_,k)=>(bent[i+k]-rest[i+k])*mm)
   peak=Math.max(peak,Math.hypot(...delta))
   // Signed distance to the entire obstacle, independent of how many
   // of the 100 material samples happen to fall on its surface.
   const local=stop.at.map((c,k)=>Math.abs(result.frame.center[k]+bent[i+k]*mm/10-c)-stop.size[k]/2)
   gap=Math.min(gap,Math.hypot(...local.map(v=>Math.max(0,v)))+Math.min(0,Math.max(...local)))
 }
 assert(rail>0&&still>0&&rail+still===100)
 return {peak,gap,rail,still}
}

const original=structuredClone(design)
const result=design3d({design,bending,compare})
assert(result.pass&&result.compare.applied)
assert.equal(result.compare.lightest,2)
assert.equal(result.params.width,2)
assert.equal(result.source.design.params.width,2)
assert.equal(result.deformedSource.design.params.width,2)
assert.deepEqual(design,original)
assert.deepEqual(result.compare.rows.map(r=>r.value),compare.values)

// Float32 rounding of two model-space positions in a 1400 mm frame.
const epsMm=.0002
for(const row of result.compare.rows){
 const candidate=row.value===2?result:single(row.value)
 assert(candidate.bending.selfWeightN>0)
 const {peak,gap,rail,still}=measure(candidate)
 assert(peak>1&&gap<.7)
 assert(Math.abs(row.checkValue-.7)<1e-10)
 assert(row.displacementBoundMm>=row.maxDeflectionMm)
 assert(Math.abs(10*(row.checkValue-row.loadedGapLower)-row.displacementBoundMm)<1e-9)
 assert(peak<=row.displacementBoundMm+epsMm)
 assert(10*gap+epsMm>=10*row.loadedGapLower)
 if(row.value===1){
   assert.equal(row.status,'unresolved')
   assert(row.failed.includes('minLoadedGap'))
   assert(row.loadedGapLower<compare.minLoadedGap)
 }else{
   assert.equal(row.status,'withinLimits')
   assert(row.loadedGapLower>=compare.minLoadedGap)
 }
 console.log('✓ Loaded cloud',{widthCm:row.value,rail,still,peakMm:peak,boundMm:row.displacementBoundMm,
   gapMm:10*gap,lowerMm:10*row.loadedGapLower})
}
