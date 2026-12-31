import assert from 'node:assert/strict'
import {Contacts,validateZones} from '../../engine/realtime/contacts.js'

const circle={id:'lens',shape:'circle',x:.5,y:.5,r:.1}
const rect={id:'key',shape:'rect',x:.5,y:.5,width:.2,height:.2}
const sphere={...circle,shape:'sphere',z:-.4}
const box={...rect,shape:'box',z:-.4,depth:.2}
const point=(x,y=.5,z,id='tip')=>({id,x,y,z})
const types=events=>events.map(e=>e.type)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b)

// Interpolate both boundaries for a complete pass between frames.
for(const shape of [circle,rect,sphere,box]){
 const c=new Contacts([shape])
 assert.deepEqual(c.update(0,[point(0,.5,-.4)]),[])
 const events=c.update(.1,[point(1,.5,-.4)])
 assert.deepEqual(types(events),['enter','hit','exit'])
 assert.equal(events[1].zone,shape.id)
 assert.equal(events[1].point,'tip')
 close(events[0].t,.04)
 close(events[1].t,.04)
 close(events[2].t,.061)
 assert.equal(events[1].speed,10)
 assert.equal(events[1].strength,1)
 assert.equal(events[2].strength,0)
 c.reset()
 assert.deepEqual(c.update(0,[point(0,.6,-.4)]),[])
 assert.deepEqual(c.update(.1,[point(1,.6,-.4)]),[]) // tangent or sliding on the edge
}

// A contact remains latched while the point shakes at the nominal boundary.
{
 const c=new Contacts([circle])
 assert.deepEqual(types(c.update(1,[point(.5)])),['enter'])
 assert.deepEqual(c.update(1.02,[point(.5)]),[])
 assert.deepEqual(c.update(1.03,[point(.605)]),[])
 assert.deepEqual(c.update(1.04,[point(.599)]),[])
 assert.deepEqual(types(c.update(1.05,[point(.65)])),['exit'])
 assert.deepEqual(types(c.update(1.1,[point(.5)])),['enter','hit'])
 assert.deepEqual(types(c.update(1.11,[point(.7)])),['exit'])
 assert.deepEqual(types(c.update(1.12,[point(.5)])),['enter']) // still cooling
 assert.deepEqual(types(c.update(1.13,[])),['exit'])
 assert.deepEqual(c.update(1.14,[point(.2)]),[])
 assert.deepEqual(c.update(1.5,[point(.8)]),[]) // discontinuity cannot sweep
 assert.deepEqual(types(c.update(1.8,[point(.5)])),['enter'])
 assert.deepEqual(types(c.update(2.1,[point(.5)])),['exit','enter'])
 assert.deepEqual(types(c.update(2.1,[point(.1)])),['exit'])
 assert.deepEqual(types(c.update(2.1,[point(.5)])),['enter'])
}

// No fabricated depth. Z alone can drive a volume, but not a planar trigger.
for(const zone of [sphere,box]){
 const c=new Contacts([zone,{...rect,id:'plane'}])
 assert.deepEqual(types(c.update(0,[point(.5)])),['enter'])
 assert.deepEqual(c.update(.01,[point(.5,.5,-.6)]),[])
 const events=c.update(.11,[point(.5,.5,-.2)])
 assert.deepEqual(types(events),['enter','hit','exit'])
 close(events[1].t,.035)
 close(events[1].speed,4)
 assert.deepEqual(c.update(.12,[point(.5)]),[])
 assert.deepEqual(types(c.update(.13,[point(.5,.5,-.4)])),['enter'])
 assert.deepEqual(types(c.update(.14,[point(.5)])),['exit'])
 assert.deepEqual(types(c.update(.15,[])),['exit'])
}

// The earlier stroke wins cooldown even when its point is last in the input.
{
 const c=new Contacts([rect])
 c.update(0,[point(.1,.5,0,'a'),point(.39,.5,0,'b')])
 const events=c.update(.1,[point(.5,.5,0,'a'),point(.49,.5,1,'b')])
 assert.deepEqual(types(events),['enter','hit','enter'])
 assert.equal(events[1].point,'b')
 close(events[1].t,.01)
 close(events[1].strength,.5)
}

// Mutating a reused tracker buffer must not rewrite the preceding sample.
// A failed frame is atomic. Slow zone entries remain useful to a switch.
{
 const zone={...circle},c=new Contacts([zone])
 const p=point(.395)
 c.update(0,[p])
 zone.x=.9
 p.x=.405
 assert.throws(()=>c.update(1,[p,p]),/duplicate/)
 assert.deepEqual(types(c.update(.1,[p])),['enter'])
 assert.throws(()=>c.update(.09,[]),/time/)
 assert.throws(()=>c.update(NaN,[p]),/time/)
 assert.deepEqual(types(c.update(.2,[])),['exit'])
 c.reset()
 p.x=.3
 c.update(0,[p])
 p.x=.5
 assert.deepEqual(types(c.update(.1,[p])),['enter','hit'])
}

assert.deepEqual(validateZones([rect]),[{...rect,cooldown:.08,hysteresis:.01,minSpeed:.15}])
for(const invalid of [
 null,[circle,circle],Array(65),Array(2),[null],
 ...[{shape:'disc'},{x:-1},{id:' '},{r:NaN},{y:Infinity},{r:0},{width:1},
    {cooldown:-1},{minSpeed:null},{hysteresis:3},{shape:'sphere'}].map(p=>[{...circle,...p}]),
 [{...box,depth:0}],[{...box,z:3}]
])assert.throws(()=>new Contacts(invalid),/contacts:/)
for(const invalid of [null,Array(129),Array(2),[point(.5,0,-3)],[point(.5,2)],[{...point(.5),extra:1}]])
 assert.throws(()=>new Contacts([]).update(0,invalid),/contacts:/)
console.log('Realtime contacts OK · continuous 2D and 3D strokes, gaps, hysteresis, cooldown, validation')
