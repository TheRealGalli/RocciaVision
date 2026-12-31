// Synthetic open schemas only. Echo the prepared fracture, without a solver,
// project, RVP or filesystem. Count UTF-8 bytes of JSON-RPC messages plus LF.
import assert from 'node:assert/strict'
import {aiProfile} from '../../mcp/ai-profile.js'
import {valid} from '../../mcp/stdio.js'
import {bytes} from '../../mcp/ai-view.js'
import {boxCuts} from '../../engine/core/rigid-cuts.js'

const txt=value=>({type:'text',text:JSON.stringify(value)})
const tool='particle_catalog',path='/rigid/fracture'
const names=[tool,'particle_video','particles']
let echoes=0
const tools=names.map(name=>({
 name,inputSchema:{type:'object',additionalProperties:false,properties:{
  [name==='particles'?'partition':'rigid']:{type:'object'}
 }},
 run(args){
  assert.equal(name,tool)
  echoes++
  return [txt(args.rigid.fracture)]
 }
}))
const original=structuredClone(tools.map(t=>t.inputSchema))
const {published}=aiProfile(tools,txt)
const [help,run,get]=published
const read=(t,a)=>JSON.parse(t.run(a)[0].text)
const {matches,hint}=read(help,{query:'cuts'})
assert.deepEqual(matches.map(m=>m.tool),names)
assert.equal(hint.declared,false)
assert.deepEqual(hint.guide,{topic:'granular',section:'Tagli non uniformi'})
for(const term of ['grid','XYZ','strictly increasing','negative face','[[0.2,0.65],[],[0.5]]','2–32'])
 assert.ok(hint.description.includes(term))
for(const name of names){
 const parent=name==='particles'?'partition':'rigid.fracture'
 const field=parent+'.cuts'
 assert.ok(read(help,{tool:name,field:parent}).related.includes(field))
 assert.deepEqual(read(help,{tool:name,field}),{tool:name,field,...hint})
 assert.deepEqual(read(help,{query:field,tool:name}).hint,hint)
}
assert.deepEqual(tools.map(t=>t.inputSchema),original)
async function request(a){
 const args={tool,...a}
 valid(run.inputSchema,args)
 const content=await run.run(args)
 return {data:JSON.parse(content[0].text),
  in:bytes({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'vision_run',arguments:args}})+1,
  out:bytes({jsonrpc:'2.0',id:1,result:{content,isError:false}})+1}
}
const input=ref=>read(get,{ref,input:true,full:true}).value
const args={rigid:{seconds:.5,units:100,hz:120,gravity:[0,-9.81,0],
 bodies:[{id:'box',position:[0,1,0],size:[.6,.4,.3],velocity:[0,-2,0],mass:1}],
 fracture:{body:'box',grid:[3,1,2],energy:.1}}}
const draft=await request({args,validateOnly:true})
const base=draft.data.ref
assert.equal(draft.data.executed,false)
assert.equal(draft.data.engineChecked,false)
assert.equal(echoes,0)

// Both alternatives start at the identical grid. The second can also be
// obtained from the first without reconstructing the unchanged cut lists.
const revisions=[{cuts:[[.2,.65],[],[.5]],energy:.1,cells:6},{cuts:[[.25,.4,.65],[],[.55]],energy:.15,cells:8}]
const report=[]
const refs=[]
for(const {cuts,energy,cells} of revisions){
 const expected=structuredClone(args)
 expected.rigid.fracture={body:'box',cuts,energy}
 const ops=[['/grid'],['/cuts',cuts]]
 const edits=[{path:path+'/grid',remove:true},{path:path+'/cuts',value:cuts}]
 if(energy!==args.rigid.fracture.energy){
  ops.push(['/energy',energy])
  edits.push({path:path+'/energy',value:energy})
 }
 const full=await request({args:expected})
 const plain=await request({base,edits})
 const group=await request({base,edits:[{path,ops}]})
 assert.equal(boxCuts(group.data.value,assert.ok).count,cells)
 for(const {data,out} of [full,plain,group]){
  assert.deepEqual(input(data.ref),expected)
  assert.deepEqual(data.value,expected.rigid.fracture)
  assert.equal(out,group.out)
 }
 assert.ok(group.in<plain.in&&group.in<full.in)
 refs.push(group.data.ref)
 report.push({full:full.in,plain:plain.in,group:group.in,out:group.out})
}
const [a,b]=refs
const ops=[['/cuts/0/0',.25],['/cuts/0/1',.4,'insert'],['/cuts/2/0',.55],['/energy',.15]]
const step=await request({base:a,edits:[{path,ops}]})
assert.deepEqual(input(step.data.ref),input(b))
assert.deepEqual(read(get,{ref:step.data.ref,compare:b}),{same:true,changes:[]})
assert.deepEqual(input(base),args)
assert.deepEqual(input(a).rigid.fracture.cuts,revisions[0].cuts)
assert.equal(echoes,7)

// Reuse cuts across tools with an ordinary from, then refine just one axis.
const partition=await request({tool:'particles',validateOnly:true,args:{partition:{grid:[2,1,1]}},edits:[
 {path:'/partition/grid',remove:true},{path:'/partition/cuts',from:a,at:'/cuts'},
 {path:'/partition/cuts',ops:[['/0/0'],['/1/-',.5],['/2/0',.35]]}
]})
assert.equal(partition.data.valid,true)
assert.equal(partition.data.engineChecked,false)
assert.deepEqual(input(partition.data.ref),{partition:{cuts:[[.65],[.5],[.35]]}})
assert.equal(boxCuts(input(partition.data.ref).partition,assert.ok).count,8)
assert.deepEqual(input(a).rigid.fracture.cuts,revisions[0].cuts)
const literal=[['/a~1b',{x:[1]}],['/a~1b/x/0',2],['/a~1b/~0',null]]
const escaped=await request({base:a,validateOnly:true,edits:[{path,ops:literal}]})
assert.deepEqual(input(escaped.data.ref).rigid.fracture['a/b'],{x:[2],'~':null})
assert.deepEqual(literal[0][1],{x:[1]})

const forty=Array.from({length:40},()=>['/energy',.25])
assert.equal((await request({base:a,validateOnly:true,edits:[{path,ops:forty}]})).data.valid,true)
for(const edits of [
 [{path,ops:forty},{path:path+'/grid',value:[2,2,1]}],
 [{path,ops:[['/energy',.3]],remove:true}],
 ...[[],[[]],[['bad',1]],[['/missing']],[['/energy',2,'insert']],[['/cuts/1/0',.2,'insert']],
  [['/energy',1,'replace']],[['/cuts/0/0',.12],['/cuts/2/7',.3]],[['/cuts/0/01',.3]],
  [['/missing/0',1]],[['/bad~2',1]],[['/'+'é'.repeat(320),1]]].map(ops=>[{path,ops}])
])await assert.rejects(request({base:a,edits}))
assert.equal(echoes,7)
assert.deepEqual(input(a).rigid.fracture.cuts,revisions[0].cuts)

// For short lists resending the literals can be cheaper. For a longer
// axis compare changing two positions and inserting a new internal cut.
const axis=Array.from({length:23},(_,i)=>(i+1)/25)
const long=await request({base:a,validateOnly:true,edits:[{path:path+'/cuts',value:[axis,[],[]]}]})
const revise=edit=>request({base:long.data.ref,validateOnly:true,edits:[edit]})
const prefix=path+'/cuts/0'
const local=await revise({path:prefix,ops:[['/0',.03],['/22',.95],['/12',.5,'insert']]})
const target=axis.slice()
target[0]=.03
target[22]=.95
target.splice(12,0,.5)
const whole=await revise({path:prefix,value:target})
assert.deepEqual(input(local.data.ref),input(whole.data.ref))
assert.equal(boxCuts(input(local.data.ref).rigid.fracture,assert.ok).count,25)
assert.equal(local.out,whole.out)
assert.ok(local.in<whole.in)
assert.equal(echoes,7)
console.log(JSON.stringify({report,step:{in:step.in,out:step.out},
 axis:{whole:whole.in,local:local.in,out:local.out},definitions:bytes(published)}))
