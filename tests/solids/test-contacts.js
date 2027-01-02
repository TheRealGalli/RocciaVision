import assert from 'node:assert/strict'
import {normalizeScene} from '../../engine/solids/schema.js'
import {inspectScene} from '../../engine/solids/contacts.js'

const base={size:[200,100],camera:{eye:[0,0,5],fov:90}}
const scene=(objects,extra={})=>normalizeScene({...base,objects,...extra})
const first=(objects,extra)=>inspectScene(scene(objects,extra),{steps:1}).frames[0]
const ball={id:'ball',shape:'sphere',size:[2,2,2]}
const box={id:'box',shape:'box',size:[4,2,2]}
const around=[{...ball,center:[0,0,5]}]

// The tangent to a unit sphere at depth 5 is 1/sqrt(24) from the centre
// in normalized film units. The silhouette is wider than its centre slice.
const sphere=first([ball])
assert.deepEqual(sphere.marginPx,{left:89.8,right:89.8,top:39.8,bottom:39.8})
assert.equal(sphere.frustum.full,1)
assert.equal(sphere.camera.inside,0)
assert.deepEqual(first([box]).marginPx,{left:75,right:75,top:37.5,bottom:37.5})
assert.deepEqual(first([{...box,rotation:[0,0,90]}]).marginPx,{left:87.5,right:87.5,top:25,bottom:25})
assert.deepEqual(first([{...box,center:[0,1,0]}]).marginPx,{left:75,right:75,top:25,bottom:50})
assert.deepEqual(first([{...box,center:[0,1,0]}],{camera:{...base.camera,up:[1,0,0]}}).marginPx,
  {left:75,right:100,top:25,bottom:25})

const crossing=first([{...ball,center:[10,0,0]}])
assert.equal(crossing.frustum.partial,1)
assert.ok(crossing.marginPx.right<0)
assert.deepEqual(crossing.examples,[{id:'ball',status:'partial',side:'right'}])
const empty=first([{...ball,center:[-13,0,0]},{...box,center:[0,0,7]}])
assert.equal(empty.frustum.outside,1)
assert.equal(empty.frustum.behind,1)
assert.equal(empty.marginPx,null)
assert.equal(first([{...ball,center:[0,0,4]}]).frustum.eyePlane,1)

// Camera inclusion tests the actual primitive, even when the pinhole is
// inside its bounding box. Rotation into local coordinates matters.
const inside=(shape,size,offset,other={})=>first([{id:'part',shape,size,
  center:[-offset[0],-offset[1],5-offset[2]],...other}]).camera.inside
assert.equal(inside('sphere',[2,4,2],[0,1.5,0]),1)
assert.equal(inside('sphere',[2,4,2],[0,1.5,0],{rotation:[0,0,90]}),0)
assert.equal(inside('box',[2,2,2],[.95,.95,.95]),1)
assert.equal(inside('box',[2,2,2],[.95,.95,.95],{round:.4}),0)
assert.equal(inside('torus',[6,1,6],[0,0,0]),0)
assert.equal(inside('torus',[6,1,6],[2.5,0,0]),1)
assert.equal(inside('cylinder',[4,2,2],[1,0,.9]),0)
assert.equal(inside('cylinder',[4,2,2],[1,0,0]),1)
assert.equal(inside('capsule',[2,4,2],[.95,1.9,0]),0)
assert.equal(inside('capsule',[2,4,2],[0,1.9,0]),1)
const enclosed=first(around)
assert.deepEqual(enclosed.camera.ids,['ball'])
assert.equal(enclosed.marginPx,null)

const candidate=(center)=>first([ball,{...ball,id:'other',center}]).possibleContacts
assert.equal(candidate([2.1,0,0]).count,0)
assert.equal(candidate([1.5,1.5,0]).count,0)
assert.deepEqual(candidate([2,0,0]),{count:1,pairs:[['ball','other']]})
assert.equal(candidate([0,0,0]).count,1)
// A ball entirely in the hole is a deliberate conservative false positive.
const nested=inspectScene(scene([ball,{id:'ring',shape:'torus',size:[6,1,6]}]),{steps:1})
assert.match(nested.contacts,/conservative/)
assert.equal(nested.frames[0].possibleContacts.count,1)
const rods=[{...box,size:[6,1,1]},{...ball,center:[0,3,0]}]
assert.equal(first(rods).possibleContacts.count,0)
rods[0].rotation=[0,0,90]
assert.equal(first(rods).possibleContacts.count,1)

// Clamp to actual output frames and report the instant of an invalid
// interpolated camera without aborting good samples on either side.
const fly=scene([ball],{duration:1,fps:4,tracks:[
  {path:'camera.eye',keys:[[0,[0,0,5]],[1,[0,0,-5]]]}
]})
const path=inspectScene(fly)
assert.equal(path.steps,4)
assert.deepEqual(path.frames.map(f=>f.frame),[0,1,2,3])
assert.deepEqual(path.frames.map(f=>f.seconds),[0,.25,.5,.75])
assert.equal(path.frames[2].camera.degenerate,true)
assert.match(path.frames[2].camera.reason,/target/)
assert.equal(path.frames[2].frustum,null)
assert.equal(path.frames[2].possibleContacts,null)
assert.equal(path.frames[3].frustum.full,1)
const up=first([ball],{camera:{...base.camera,up:[0,0,1],eye:[0,2,5]}})
assert.equal(up.frustum.full,1)
const tilt=scene([ball],{duration:1,fps:2,tracks:[
  {path:'camera.eye',keys:[[0,[0,3,5]],[1,[0,3,-5]]]}
]})
assert.match(inspectScene(tilt).frames[1].camera.reason,/parallel/)
const shift=scene([ball,{...ball,id:'second'}],{fps:5,duration:1,tracks:[
  {path:'objects.second.center',keys:[[0,[0,0,0]],[.8,[0,10,0]]]}
]})
const before=JSON.stringify(shift)
const report=inspectScene(shift,{steps:3})
assert.deepEqual(report.frames.map(f=>f.frame),[0,2,4])
assert.deepEqual(report.frames.map(f=>f.possibleContacts.count),[1,0,0])
assert.deepEqual(report.frames.map(f=>f.frustum.outside),[0,0,1])
assert.deepEqual(inspectScene(shift,{steps:3}),report)
assert.deepEqual(JSON.parse(JSON.stringify(report)),report)
assert.equal(JSON.stringify(shift),before)
assert.equal(inspectScene(scene([ball],{fps:1,duration:.01})).steps,1)
for (const steps of [0,33,1.5,Infinity,NaN,null,'2']) assert.throws(()=>inspectScene(shift,{steps}),/steps/)

// Saturate the pair count without retaining a quadratic result.
const dense=scene(Array.from({length:512},(_,i)=>({...around[0],id:String(i).padStart(64,'x')})))
const limited=inspectScene(dense,{steps:1}).frames[0]
assert.equal(limited.possibleContacts.count,512*511/2)
assert.equal(limited.possibleContacts.pairs.length,2)
assert.equal(limited.camera.inside,512)
assert.equal(limited.camera.ids.length,2)
assert.equal(limited.examples.length,2)
assert.ok(JSON.stringify(limited).length<1100)

// A small unobstructed object between grid rays must not be reported as
// blocked. The rear object has positive evidence of an intervening solid.
const screen={id:'screen',shape:'box',size:[2,2,1],center:[0,0,1]}
const rear={id:'rear',shape:'sphere',size:[.3,.3,.3],center:[0,0,-1]}
const tiny={id:'tiny',shape:'sphere',size:[.02,.02,.02],center:[2.2,0,0]}
const geometry=scene([screen,rear,tiny,{...box,center:[0,0,9]}])
const sample=s=>inspectScene(s,{steps:1,occlusion:true}).frames[0].occlusion
assert.equal('occlusion' in sphere,false)
assert.deepEqual(inspectScene(geometry,{occlusion:false}),inspectScene(geometry))
assert.throws(()=>inspectScene(geometry,{occlusion:'true'}),/occlusion/)
const oc=sample(geometry)
assert.deepEqual(oc,sample(geometry))
assert.equal(oc.gridRays,99)
assert.ok(oc.rays<=225)
assert.equal(oc.objects.length,3)
const [front,back,speck]=oc.objects
assert.ok(oc.coverage>0 && oc.coverage<1)
assert.equal(oc.coverage,front.coverage)
assert.equal(front.status,'visible')
assert.equal(back.status,'blocked-samples')
assert.equal(back.by,screen.id)
assert.equal(back.coverage,0)
assert.ok(back.probes>0 && back.blocked===back.probes)
assert.equal(speck.status,'visible')
assert.equal(speck.coverage,0)
assert.equal(sample(scene([{...screen,size:[100,100,1]}])).coverage,1)
assert.equal(sample(scene([{...screen,center:[0,0,12]}])).coverage,0)
assert.equal(sample(scene(around)),null)
assert.equal(inspectScene(fly,{occlusion:true}).frames[2].occlusion,null)
const tie=sample(scene([screen,{...screen,id:'same'}]))
assert.equal(tie.objects[1].status,'unresolved')
assert.equal(tie.objects[1].blocked,0)
const ring={id:'ring',shape:'torus',size:[4,1,4],rotation:[90,0,0]}
const hole=sample(scene([ring,rear]))
assert.equal(hole.objects[0].status,'visible')
assert.equal(hole.objects[1].blocked,0)
assert.equal(hole.objects[1].status,'visible')
const many=sample(scene(Array.from({length:12},(_,i)=>({...screen,id:'s'+i}))))
assert.equal(many.rays,225)
assert.equal(many.objects.length,9)
assert.equal(many.omitted,3)
const animation=scene([screen,rear],{duration:1,fps:2,tracks:[
  {path:'objects.screen.center',keys:[[0,[0,0,1]],[.5,[3,0,1]]]}
]})
const moving=inspectScene(animation,{occlusion:true})
assert.deepEqual(moving.frames.map(f=>f.occlusion.objects[1].status),['blocked-samples','visible'])
assert.deepEqual(moving,JSON.parse(JSON.stringify(moving)))
