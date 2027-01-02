// Exercise the published recipes with the standalone, CPU-only MCP profile.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {registerShapeTools} from '../../mcp/shape-tools.js'

const guide=readFileSync(new URL('../../guides/design-3d.md',import.meta.url),'utf8')
const examples=Array.from(guide.matchAll(/\x60{3}json\s*([^\x60]+)\x60{3}/g),m=>JSON.parse(m[1]))
assert.equal(examples.length,16)
const lifted=structuredClone(examples[12])
lifted.bom.contacts={p:1}
examples.push(lifted)
const away=structuredClone(examples[7])
away.design.params.scarto=20
examples.push(away)
for(const dx of [200,300]){
 const moved=structuredClone(examples[5])
 moved.design.params.dx=dx
 examples.push(moved)
}
examples.push({...examples[2],section:{axis:'y',at:'h/2'},detail:'summary'})
examples.push({...examples[1],joints:[{part:'perno',pivot:'perno.leva',rotate:[0,60,0],drive:'smooth(0,1,p)'}]})
// Exercise the registered handler directly. Pass only JSON data between calls
// so no in-process object identity is needed to validate a page.
let handler
registerShapeTools((name,title,description,props,required,run)=>{
 if(name==='design_3d')handler=run
},{txt:value=>({type:'text',text:JSON.stringify(value)})})
const call=args=>JSON.parse(handler(JSON.parse(JSON.stringify(args)))[0].text)
const request=examples[9]
const first=call({...request,bom:{limit:1}})
assert.equal(first.bom.nextOffset,1)
assert.equal(first.bom.groups[0].shape,'sphere')
assert.equal(first.bom.groups[0].quantity,6)
assert.equal(typeof first.bom.revision,'string')
const secondRequest={...request,bom:{limit:1,offset:first.bom.nextOffset,revision:first.bom.revision}}
const second=call(secondRequest)
assert.equal(second.bom.revision,first.bom.revision)
assert.equal(second.bom.nextOffset,null)
assert.equal(second.bom.groups[0].cuts[0].length,90)
assert.deepEqual(first.bom.totals,second.bom.totals)
const stale=structuredClone(secondRequest)
stale.design.parts[1].at[0]=110
assert.throws(()=>call(stale),/bom.revision is stale or invalid/)
const restart=call({...stale,bom:{offset:0,limit:1}})
assert.notEqual(restart.bom.revision,first.bom.revision)
const next=call({...stale,bom:{limit:1,offset:restart.bom.nextOffset,revision:restart.bom.revision}})
assert.equal(next.bom.groups[0].cuts[0].length,100)
assert.equal(next.bom.totals.memberLength,300)
assert.equal(next.bom.nextOffset,null)
assert.deepEqual(call({...request,bom:{limit:1,offset:1}}),second)
const input=[...examples,secondRequest,stale].map((args,id)=>JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',
 params:{name:'design_3d',arguments:args}})).join('\n')+'\n'
const raw=execFileSync(process.execPath,[fileURLToPath(new URL('../../mcp/shapes.js',import.meta.url))],
 {encoding:'utf8',input,timeout:20000})
const replies=raw.trim().split('\n').map(line=>JSON.parse(line)).sort((a,b)=>a.id-b.id)
const rejected=replies.pop().result
assert.equal(rejected.isError,true)
assert.match(rejected.content[0].text,/bom.revision is stale or invalid/)
assert.deepEqual(JSON.parse(replies.pop().result.content[0].text),second)
const outputs=replies.map((r,i)=>{
 assert(!r.error&&!r.result.isError,r.result?.content[0].text)
 const content=JSON.parse(r.result.content[0].text)
 if(i===15){
  assert.equal(content.pass,false)
  assert.equal(content.source,undefined)
  assert.equal(content.checks[0].reason,'below minimum radial clearance')
  assert(content.checks[0].fit.thermal)
  return content
 }
 assert(content.pass&&(content.source||content.section||content.motionBalance||content.bom))
 return content
})
const [base,pin,hall,frame,mass,inside,door,near,arm,bill,stages,shell,rail,bridge,insertion,,split,far,edge,outside,cut,joint]=outputs
assert.equal(base.parts[0].area,2200)
assert(Math.abs(pin.source.design.params.r-4.7)<1e-9)
assert.equal(pin.parts[1].anchors.leva.pivot[1],450)
assert.equal(hall.checks[0].value,1.1875)
assert.equal(hall.audit.touching,10)
assert(Math.abs(frame.parts[6].height-1.8)<1e-12)
assert.equal(cut.section.sumArea,.3125)
assert.equal(cut.section.parts.length,5)
assert.equal(cut.source,undefined)
assert.equal(joint.set.motion[0].firstPart,12)
assert.deepEqual(joint.set.motion[0].pivot,pin.parts[1].anchors.leva.pivot)
assert.equal(mass.massProperties.complete,true)
assert.equal(mass.massProperties.mass,4)
assert.deepEqual(mass.parts.map(p=>p.mass),[1,3])
assert(Math.abs(mass.massProperties.centerOfMass[0]-.15)<1e-12)
assert(Math.abs(mass.massProperties.centerOfMass[1]-.075)<1e-12)
for(const [i,p] of [inside,edge,outside].entries()){
 assert.equal(p.balance.status,['inside','edge','outside'][i])
 assert(Math.abs(p.balance.margin-(50-i*50))<1e-10)
 assert.equal(p.massProperties.mass,8)
}
assert.equal(door.motionCheck.status,'interference')
assert.equal(door.motionCheck.firstSampledContact.p,.5)
assert.equal(door.motionCheck.continuous,false)
assert.deepEqual(door.motionCheck.endpoints,['sampledClear','sampledClear'])
assert.equal(near.motionCheck.status,'interference')
assert(near.motionCheck.firstSampledContact.p>=.368&&near.motionCheck.firstSampledContact.p<=.372)
assert.equal(far.motionCheck.adaptive.allSeparated,true)
assert.equal(far.motionCheck.adaptive.evaluated,2)
assert.equal(arm.motionBalance.minimumObserved.margin,-100)
assert.equal(arm.motionBalance.firstSampledOutside.p,.75)
assert.deepEqual(arm.motionBalance.counts,{inside:2,edge:1,outside:2,unresolved:0})
assert.equal(arm.motionBalance.observations,undefined)
assert.equal(bill.bom.groupCount,2)
assert.equal(bill.bom.revision,first.bom.revision)
assert.deepEqual(bill.bom.groups,[...first.bom.groups,...second.bom.groups])
assert.equal(bill.bom.totals.memberLength,270)
assert.equal(bill.bom.totals.mass,null)
assert.equal(bill.bom.totals.missingDensityCount,6)
assert(Math.abs(bill.bom.totals.knownMass-.01603154731126872)<1e-14)
assert.equal(bill.parts,undefined)
assert.equal(stages.explode.path.blocked,0)
assert.equal(insertion.explode.path.blocked,1)
assert.equal(insertion.explode.path.first.intervals.length,2)
assert.equal(shell.bom.surface.status,'resolved')
assert.deepEqual(shell.bom.surface.totals,{gross:100,covered:40,exposed:60,exterior:54,cavity:6})
assert.equal(shell.bom.surface.interfaceArea,20)
assert.deepEqual(shell.bom.groups.map(g=>g.surface.cavity),[2,2,2])
assert.equal(rail.bom.contacts.componentCount,1)
assert.equal(rail.bom.contacts.reused,4)
assert.equal(rail.bom.contacts.additional,0)
assert.equal(rail.bom.contacts.motionPairs.length,2)
assert.equal(split.bom.contacts.componentCount,2)
assert.deepEqual(split.bom.contacts.isolated,['blocco[2]'])
assert.equal(split.bom.contacts.counts.touching,2)
assert.equal(split.bom.contacts.reused,0)
assert.equal(bridge.bom.groupCount,3)
assert.equal(bridge.bom.contacts.counts.touching,3)
assert.equal(bridge.balance.contactCount,2)
assert(Math.abs(bridge.balance.margin-250)<1e-10)
console.log('design_3d guide OK · sixteen MCP recipes, guarded pages, stale variant, support transitions, adaptive motion, section and joint')
