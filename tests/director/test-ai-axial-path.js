// Two wall crossings in both directions. Only the read-only design handler runs.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {guideSection} from '../../mcp/guide-sections.js'
import {registerShapeTools} from '../../mcp/shape-tools.js'
import {aiProfile} from '../../mcp/ai-profile.js'
import {memory} from '../../mcp/ai-memory.js'
import {bytes,view} from '../../mcp/ai-view.js'
import {valid} from '../../mcp/stdio.js'

const tool='design_3d',tools=[],store=memory(),costs={}
const txt=v=>({type:'text',text:JSON.stringify(v)})
let calls=0
registerShapeTools((name,title,description,properties,required,handler,readOnly)=>{
 if(name!==tool)return
 assert.equal(readOnly,true)
 tools.push({name,title,description,inputSchema:{type:'object',properties,required,additionalProperties:false},
  run(args){assert.ok(++calls<=4);return handler(args)}})
},{txt})
const {published}=aiProfile(tools,txt,store)
const [help,run,get]=published
const request=(t,args)=>bytes({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:t.name,arguments:args}})+1
async function call(t,args,key){
 valid(t.inputSchema,args)
 const content=await t.run(args)
 const data=JSON.parse(content[0].text)
 assert.ok(!data.viewError,data.viewError)
 if(key){
  const i=request(t,args),o=bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1
  costs[key]=[i,o,i+o]
 }
 return data
}
const section='Scatola attraverso un tubo'
const guide=readFileSync(new URL('../../guides/ai.md',import.meta.url),'utf8')
const text=guideSection(guide,section)
assert.ok(view(text).complete)
const examples=text=>[...text.matchAll(/\x60{3}json\n([\s\S]*?)\n\x60{3}/g)].map(([,s])=>JSON.parse(s))
const [start,edit]=examples(text)
const first='/explode/path/first',intervals=first+'/intervals'
for(const query of ['scatola e cilindro','scatola-tubo','scatola attraverso un tubo','scatola e cilindro pieno',
 'box-cylinder','box through tube','box and hollow cylinder','axial-box-cylinder','first.intervals',
 'design_3d.explode.path.first.intervals',intervals,intervals+'/0/1','/explode/steps/0/path/first/intervals']){
 const found=await call(help,{query},query==='scatola e cilindro'?'lookup':undefined)
 assert.equal(found.matches[0]?.fields[0],'explode',query)
 assert.deepEqual(found.hint.guide,{topic:'ai',section})
 assert.match(found.hint.description,/solid or hollow cylinder.*parallel.*gap < -design.tolerance/)
 assert.match(found.hint.description,/motionCheck\.sweep.*rigid/)
}
for(const [query,target] of [[first+'/step','explode.steps'],[first+'/enter','explode'],
 ['gioco continuo','motionCheck.sweep'],['box-box CCD',undefined]]){
 const found=await call(help,{tool,query})
 assert.equal(found.matches[0]?.fields[0],target,query)
}
assert.equal(calls,0)
assert.equal(edit.base,'R')
assert.equal(edit.path,intervals)
assert.deepEqual(edit.edits,[{path:'/explode/assemble',value:true}])
const extraction=await call(run,start,'extraction')
const assembly=await call(run,{...edit,base:extraction.ref},'assembly')
assert.equal(calls,2)
assert.notEqual(assembly.ref,extraction.ref)
const original=store.read(extraction.ref),reversed=store.read(assembly.ref)
assert.deepEqual(original.args,start.args)
assert.deepEqual(reversed.args,{...start.args,explode:{...start.args.explode,assemble:true}})
assert.deepEqual(reversed.result.source,original.result.source)
const literal=request(run,{tool,args:reversed.args,path:edit.path})
assert.ok(literal>costs.assembly[0])

// At |x|=7 the nearest edge reaches R - tolerance = 6.
// At |x|=3 the farthest corner is at hypot(4,3) = r + tolerance = 5.
// Only the two open intervals 3 < |x| < 7 penetrate beyond tolerance.
const near=(x,y)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<1e-10,x+' != '+y)
assert.equal(extraction.values['/explode/path/status'],'interference')
for(const [entry,windows,from,travel] of [[original,extraction.values[intervals],-9,20],[reversed,assembly.value,11,-20]]){
 const {explode,pass,tolerance}=entry.result
 assert.equal(pass,true)
 assert.equal(tolerance,.25)
 assert.equal(explode.path.status,'interference')
 assert.equal(explode.path.blocked,1)
 assert.equal(explode.path.unresolved,0)
 const hit=explode.path.first
 assert.deepEqual([hit.a,hit.b].sort(),['scatola','tubo'])
 assert.equal(hit.step,0)
 assert.deepEqual(hit.intervals,windows)
 assert.deepEqual(explode.steps[0].path.first,hit)
 assert.equal(windows.length,2)
 near(hit.enter,windows[0][0])
 near(hit.exit,windows[0][1])
 const bounds=travel>0?[-7,-3,3,7]:[7,3,-3,-7]
 assert.equal(windows.flat().length,4)
 windows.flat().forEach((p,i)=>near(from+travel*p,bounds[i]))
}

// Removing the bore joins the two intervals. A missing intervals field
// alone is not a clearance verdict. A tilted tube still uses bounds.
const probe=change=>call(run,{tool,base:extraction.ref,edits:[change],
 pick:['/explode/path/status',first+'/enter',first+'/exit',intervals]})
const solid=await probe({path:'/design/parts/1/innerRadius',remove:true})
assert.equal(solid.values['/explode/path/status'],'interference')
assert.deepEqual(solid.missing,[intervals])
near(solid.values[first+'/enter'],.1)
near(solid.values[first+'/exit'],.8)
const tilted=await probe({path:'/design/parts/1/rotate',value:[0,0,15]})
assert.equal(tilted.values['/explode/path/status'],'unresolved')
assert.deepEqual(tilted.missing,[first+'/enter',first+'/exit',intervals])
for(const [data,absent] of [[solid,false],[tilted,true]]){
 const read=await call(get,{ref:data.ref,pick:['/explode/path/status',first]})
 assert.equal(read.values['/explode/path/status'],data.values['/explode/path/status'])
 assert.deepEqual(read.missing,absent?[first]:undefined)
 if(!absent)near(read.values[first].exit,.8)
}
assert.equal(calls,4)
assert.deepEqual(store.read(extraction.ref).args,start.args)
console.log(JSON.stringify({definitions:bytes(published),costs,literal,extraction:extraction.values[intervals],assembly:assembly.value,calls}))
