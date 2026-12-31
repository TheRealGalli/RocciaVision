import assert from 'node:assert/strict'
import {seatCheck,seatCheckSchema} from '../../engine/seat-check.js'

const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
const open=[[0,2.4],[.5,2.4]],closed=[[0,2.1],[.2,2],[.5,1.4]]
const base={unit:'mm',stone:[[0,2],[.2,2],[1.2,0]],seat:{z:0,inner:1.5,outer:2.5},
 prongs:{count:3,open,closed},tolerance:.001}
const run=(options={})=>seatCheck({...base,...options})
const prongs=options=>run({prongs:{...base.prongs,...options}})
const snapshot=structuredClone(base)
const normal=run()
assert.deepEqual(normal.issues,[])
assert(normal.pass)
assert.deepEqual(normal.retention.engaged,[0,1,2])
assert.equal(normal.retention.maxGapDegrees,120)
near(normal.support.width,.5)
near(normal.support.gap,0)
near(normal.insertion.minGap,.4)
near(normal.closure.minGap,0)
for(const p of normal.prongs){
 near(p.half.gap,.2)
 near(p.closed.gap,0)
 assert(p.contact&&p.blocks&&!p.penetrates)
 assert.equal(p.insertion.firstLimitLift,null)
 near(p.extraction.firstLimitLift,.0005)
 near(p.extraction.lastLimitLift,.5)
 near(p.extraction.gap,-.6)
}
assert.deepEqual(base,snapshot)
assert.deepEqual(normal,run())
assert.deepEqual(normal,JSON.parse(JSON.stringify(normal)))
assert.deepEqual(seatCheckSchema.required,['unit','stone','seat','prongs','tolerance'])
assert.equal(run({prongs:{rim:true,open,closed}}).retention.maxGapDegrees,0)
assert.equal(run({tolerance:0}).pass,true)
assert.equal(run({clearance:.4}).insertion.pass,true)
assert.equal(run({clearance:.41}).insertion.pass,false)

// Static clearance alone misses an obstruction encountered on the way down.
const lip=prongs({open:[[0,2.4],[.4,2.4],[.42,1.9],[.5,2.4]]})
assert(!lip.pass&&lip.closure.pass&&!lip.insertion.pass)
assert(lip.prongs[0].open.gap>.3)
near(lip.insertion.minGap,-.1)
near(lip.prongs[0].insertion.lastLimitLift,.43616)
assert(lip.issues.includes('insertion-blocked'))

// A narrowing at a stone knot lies between both ends of a straight metal edge.
const buried=prongs({closed:[[0,2.1],[.5,1.6]]})
near(buried.prongs[0].closed.gap,-.1)
near(buried.prongs[0].closed.z,.2)
assert.deepEqual(buried.closure.penetrations,[0,1,2])
assert(!buried.retention.pass)
const loose=prongs({closed:[[0,2.1],[.2,2.1],[.5,1.5]]})
assert.deepEqual(loose.closure.missing,[0,1,2])
assert(loose.prongs[0].blocks&&!loose.prongs[0].contact&&!loose.retention.pass)
const flush=prongs({closed:[[0,2],[.5,2]]})
assert(flush.closure.pass&&!flush.retention.pass)
assert.equal(flush.prongs[0].extraction.firstLimitLift,null)
const remote=prongs({open:[[2,3],[3,3]],closed:[[2,1.9],[3,1.9]]})
assert.equal(remote.prongs[0].closed,null)
near(remote.prongs[0].extraction.firstLimitLift,1.7505)
assert.equal(remote.closure.pass,false)
const lower=prongs({open:[[-2,3],[-1,3]],closed:[[-2,1.9],[-1,1.9]]})
assert.equal(lower.prongs[0].extraction,null)
assert.equal(lower.pass,false)

// Angular balance, independent prong positions and an inclined lower profile.
const angular=angles=>run({prongs:angles.map(angle=>({angle,open,closed}))})
assert(angular([210,90,330]).pass)
assert(!angular([0,179,180]).pass)
assert(!angular([1,4,9]).retention.pass)
const pavilion=run({stone:[[-1,0],[0,2],[.2,2],[1.2,0]],seat:{...base.seat,z:-.25}})
assert(pavilion.pass)
near(pavilion.support.width,0)
near(pavilion.support.contactRadius,1.5)
const bore=run({seat:{...base.seat,inner:2}})
assert.equal(bore.support.gap,null)
assert(!bore.pass&&bore.issues.includes('support-missing'))
assert(!run({seat:{...base.seat,z:-.01}}).support.pass)
const high=run({seat:{...base.seat,z:.01}})
assert(high.issues.includes('seat-interference')&&!high.insertion.pass)
near(high.support.gap,-.01)
assert(run({seat:{...base.seat,z:.0009}}).support.pass)

// Unit consistency over 37 synthetic instances, with varying length scales.
for(let i=0;i<37;i++){
 const k=10**(i/6-3)
 const scale=p=>p.map(([z,r])=>[k*z,k*r])
 const out=run({unit:i===0?'m':i===36?'um':'mm',tolerance:k*.001,
  stone:scale(base.stone),seat:{z:0,inner:k*1.5,outer:k*2.5},
  prongs:{count:3,open:scale(open),closed:scale(closed)}})
 assert(out.pass)
 near(out.prongs[0].extraction.firstLimitLift/k,.0005)
 near(out.prongs[0].extraction.gap/k,-.6)
}
for(const options of [
 {unit:'px'},{stone:[[0,2],[0,1]]},{stone:[[0,2],[1,-.5]]},
 {stone:[[0,0],[1,0]]},{stone:[[0,2],[Infinity,0]]},{stone:[]},
 {seat:{z:0,inner:2,outer:1}},{seat:{z:NaN,inner:1,outer:2}},
 {prongs:{count:65,open,closed}},{prongs:[]},
 {prongs:[{angle:0,open,closed},{angle:0,open,closed}]},
 {prongs:{count:3,open,closed:[[0,2],[.7,1]]}},{prongs:{count:3,rim:true,open,closed}},
 {clearance:-1},{tolerance:null},{tol:1}
])assert.throws(()=>run(options),/seat_check/)
// Independent grid oracle. All knots lie on the grid, so every extremal
// segment-pair vertex is visited. The path limits may lie between samples.
let seed=72813
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
function sampleProfile(){
 const knots=[[0,.1+3*random()]]
 const values=[knots[0][1]]
 let i=0
 while(i<32){
  const n=Math.min(32-i,1+Math.floor(random()*12))
  const a=values[i],b=.1+3*random()
  for(let j=1;j<=n;j++)values.push((a*(n-j)+b*j)/n)
  i+=n
  knots.push([i/32,b])
 }
 return {values,knots}
}
for(let n=0;n<200;n++){
 const a=sampleProfile(),b=sampleProfile(),c=sampleProfile()
 const p=run({stone:a.knots,prongs:{rim:true,open:b.knots,closed:c.knots}}).prongs[0]
 for(const [metal,pose,path,threshold] of [[b,p.open,p.insertion,.001],[c,p.closed,p.extraction,-.001]]){
  let rest=Infinity,worst=Infinity,first=Infinity,last=-Infinity
  for(let i=0;i<=32;i++)for(let j=i;j<=32;j++){
   const gap=metal.values[j]-a.values[i]
   if(i===j)rest=Math.min(rest,gap)
   worst=Math.min(worst,gap)
   if(gap<threshold){first=Math.min(first,(j-i)/32);last=Math.max(last,(j-i)/32)}
  }
  near(rest,pose.gap)
  near(worst,path.gap)
  if(first===Infinity)assert.equal(path.firstLimitLift,null)
  else{
   assert(path.firstLimitLift<=first+1e-10 && path.firstLimitLift>=first-1/32-1e-10)
   assert(path.lastLimitLift>=last-1e-10 && path.lastLimitLift<=last+1/32+1e-10)
  }
 }
}
console.log('Seat geometry OK, 37 scaled cases, 200 seeded profile sets, contact, capture and input checks')
