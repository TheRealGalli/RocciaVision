import assert from 'node:assert/strict'
import {design3d} from '../../engine/design-3d.js'
import {designContact} from '../../engine/design-contact.js'

const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-9,x+' != '+y)
const angle=Math.atan2(3,4)*180/Math.PI
const rotation=[angle,0,angle]
const X=[.8,.6,0],Y=[-.48,.64,.6],Z=[.36,-.48,.8]
const neg=v=>v.map(t=>-t)
// Cylinder Y coincides with box X, Y or -Z. In the cylinder frame
// world X travel has two transverse components (.8,.36) and axial -.48.
const boxes=[
 {size:[2,2,1],rotate:[0,-angle,90+angle],axes:[Y,neg(X),Z]},
 {size:[2,2,1],rotate:rotation,axes:[X,Y,Z]},
 {size:[2,1,2],rotate:[angle+90,0,angle],axes:[X,Z,neg(Y)]}
]

function verify(k,innerRadius,height,offset,tolerance,brackets){
 const {size,rotate,axes}=boxes[k]
 const center=s=>[s+offset*Y[0],offset*Y[1],offset*Y[2]]
 const cylinder={radius:4,innerRadius,height}
 const box={size,axes,center:[0,0,0]}
 function distance(s){
  const result=designContact(box,{...cylinder,axes:[X,Y,Z],center:center(s)})
  assert.equal(result.method,'axial-box-cylinder')
  return result.gap+tolerance
 }
 // Each bracket contains one wall, with a known interior point.
 // Bisect the static signed distance independently of the sweep.
 function edge(out,inside){
  assert.ok(distance(out)>0&&distance(inside)<0)
  for(let i=0;i<40;i++){
   const mid=(out+inside)/2
   if(distance(mid)<0)inside=mid
   else out=mid
  }
  return (out+inside)/2
 }
 const roots=brackets.map(([a,b,c])=>[edge(a,b),edge(c,b)])
 if(!roots.length){
  // At zero offset the axial interval is symmetric. The farthest
  // corner radius grows with |s|. Even at the axial limits the box
  // cannot exceed the inner wall by more than the tolerance.
  const limit=(height/2+1-tolerance)/.48
  assert.ok(Math.hypot(.8*limit+1,.36*limit+.5)<innerRadius+tolerance)
 }
 const design={unit:'mm',tolerance,parts:[
  {name:'box',size,rotate,at:box.center},
  {name:'tube',...cylinder,rotate:rotation,at:center(-11)}
 ]}
 for(const [moving,assemble] of [['tube',false],['box',true]]){
  const steps=[{parts:[moving],axis:'x',travel:moving==='tube'?20:-20}]
  const {explode,bom}=design3d({design,explode:{steps,order:'auto',assemble},bom:{stages:true}})
  const {path}=explode
  assert.equal(path.tested,1)
  assert.equal(path.unresolved,0)
  assert.equal(path.status,roots.length?'interference':'clear')
  assert.equal(bom.stages.rows[0].status,path.status)
  assert.equal(path.blocked,Number(roots.length>0))
  const p=s=>assemble?(9-s)/20:(s+11)/20
  const windows=assemble?roots.map(([a,b])=>[p(b),p(a)]).reverse():roots.map(([a,b])=>[p(a),p(b)])
  if(windows.length){
   const hit=path.first
   near(hit.enter,windows[0][0])
   near(hit.exit,windows[0][1])
   if(windows.length===1)assert.equal(hit.intervals,undefined)
   else{
    assert.equal(hit.intervals.length,windows.length)
    windows.forEach(([a,b],i)=>{
     near(hit.intervals[i][0],a)
     near(hit.intervals[i][1],b)
    })
   }
  }else assert.equal(path.first,undefined)
  // Include samples on both sides of each reported transition.
  const probes=[0,.25,.45,.55,.65,.75,1]
  for(const t of windows.flat())probes.push(t-1e-6,t+1e-6)
  const spans=path.first?.intervals??(path.first?[[path.first.enter,path.first.exit]]:[])
  for(const t of probes){
   const s=assemble?9-20*t:20*t-11
   assert.equal(spans.some(([a,b])=>a<t&&t<b),distance(s)<0)
  }
 }
}

// Outer rounded corners, axial end caps, two walls with one clipped
// by an end cap, then only one wall and finally a clear pass in the bore.
verify(1,0,8,0,0,[[-11,0,9]])
verify(0,0,1,0,.2,[[-11,0,9]])
verify(2,3,8,3,.125,[[-11,-3.25,0],[0,3.25,9]])
verify(0,3,8,-4.5,.25,[[-11,-3.25,0]])
verify(1,3,.5,0,.2,[])
